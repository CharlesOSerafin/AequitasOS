"""The weekly plan. The rules that pick the workouts are in app/plan.py."""
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from math import inf
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query # type: ignore
from sqlalchemy import or_ # type: ignore
from sqlalchemy.exc import IntegrityError # type: ignore
from sqlalchemy.orm import Session, selectinload # type: ignore

from app import lifting, plan, review
from app.db.session import get_db
from app.effort import Target, load_entries
from app.models.daily import DailyCheck, Pause, WeekReview
from app.models.plan import Event, PlannedWorkout, PlanWeek, TeamSession
from app.models.user import User
from app.models.workout import Workout
from app.schemas.common import RowId
from app.schemas.plan import (
    Advice,
    CheckRead,
    ComebackRead,
    EventInput,
    EventRead,
    LiftStep,
    OwnWorkout,
    PauseRead,
    PlannedWorkoutRead,
    PlannedWorkoutUpdate,
    PlanRead,
    PlanRequest,
    Question,
    ReviewRead,
    SessionPick,
    SessionRead,
    StepRequest,
    TeamSchedule,
    TeamSessionBase,
    TeamSessionCreate,
    TeamSessionRead,
)
from app.schemas.workout import SetRead
from app.security.dependencies import get_current_user
from app.usual import personal_targets, usual_lifts

router = APIRouter(prefix="/plan", tags=["plan"])

DAY = timedelta(days=1)

# How far back to look for the last times a lift was done.
LIFTS_BACK = 4 * plan.WEEK

# How far ahead a week can be planned.
WEEKS_AHEAD = 4


def check_today(today: date) -> date:
    # Allow a day either way, for users far from UTC.
    if abs(today - datetime.now(timezone.utc).date()) > DAY:
        raise HTTPException(400, "Your device's date looks wrong")
    return today


def check_week(week: date) -> date:
    if not 2000 <= week.year <= 2100:
        raise HTTPException(400, "That week is too far away")
    return plan.monday(week)


def get_team(db: Session, user: User, start: date, end: date) -> List[TeamSession]:
    """Practices from start up to, but not on, end."""
    return db.query(TeamSession).filter(
        TeamSession.user_id == user.id,
        TeamSession.session_date >= start,
        TeamSession.session_date < end,
    ).order_by(TeamSession.session_date, TeamSession.id).all()


def get_events(db: Session, user: User, week: date) -> List[Event]:
    """The events that shape this week, from recovery to race practice."""
    before = timedelta(days=max(plan.RECOVERY_DAYS.values()))
    after = timedelta(days=max(plan.TAPER)) + (plan.RACE_PRACTICE_WEEKS + 1) * plan.WEEK
    near = db.query(Event).filter(
        Event.user_id == user.id,
        Event.event_date >= week - before,
        Event.event_date < week + after,
    ).order_by(Event.event_date, Event.id).all()
    # A lesser one only changes the few days around it.
    return [
        e for e in near
        if e.priority == "main" or week - DAY <= e.event_date < week + plan.WEEK + 3 * DAY
    ]


def events_key(events: List[Event]) -> Optional[str]:
    if not events:
        return None
    parts = [
        (e.id, str(e.event_date), e.sport, e.distance_meters, e.target_minutes, e.priority)
        for e in events
    ]
    return sha256(repr(parts).encode()).hexdigest()


def get_targets(db: Session, user: User, day: date):
    return personal_targets(user, list(load_entries(db, user.id).values()), day)


def get_logged(db: Session, user: User, start: date, end: date) -> List[Workout]:
    return db.query(Workout).filter(
        Workout.user_id == user.id,
        Workout.workout_date >= start,
        Workout.workout_date < end,
    ).order_by(Workout.workout_date, Workout.id).all()


def get_pauses(db: Session, user: User) -> List[Pause]:
    """What's stopped right now."""
    return db.query(Pause).filter(
        Pause.user_id == user.id, Pause.ended.is_(None)
    ).order_by(Pause.started, Pause.id).all()


def paused_sports(pauses: List[Pause]) -> set[str]:
    if any(pause.sport is None for pause in pauses):
        return {*plan.FADE, "lifting"}
    return {pause.sport for pause in pauses}


def get_comebacks(db: Session, user: User, week: date) -> List[plan.Comeback]:
    """The ways back from time off that reach into a week."""
    ended = db.query(Pause).filter(
        Pause.user_id == user.id, Pause.ended > week - plan.BACK_DAYS[1] * DAY,
        Pause.ended < week + plan.WEEK,
    ).order_by(Pause.ended, Pause.id).all()
    found = [plan.comeback(p.started, p.ended, p.sport) for p in ended]
    return [back for back in found if back and back.end > week]


def find_comeback(db: Session, user: User, today: date):
    """The way back to offer, the last day logged if only a gap in the log tells,
    and the workouts it would change with what they'd turn into."""
    nothing = None, None, []
    if get_pauses(db, user):
        return nothing
    active = [b for b in get_comebacks(db, user, today) if b.start <= today]
    since = last_logged = None
    if not active:
        last = db.query(Workout.workout_date).filter(
            Workout.user_id == user.id, Workout.workout_date <= today
        ).order_by(Workout.workout_date.desc()).first()
        if last is None or (today - last[0]).days <= plan.GAP_DAYS:
            return nothing
        last_logged = last[0]
        active = [plan.comeback(last_logged + DAY, today)]
        since = last_logged + (plan.GAP_DAYS + 1) * DAY
    # The latest one, once it's been turned down, isn't offered again.
    back = active[-1]
    if db.query(DailyCheck.day).filter(
        DailyCheck.user_id == user.id, DailyCheck.day >= (since or back.start),
        DailyCheck.day <= today, DailyCheck.settled,
    ).first():
        return nothing

    week = plan.monday(today)
    weeks = [w for w in (find_week(db, user, week), find_week(db, user, week + plan.WEEK)) if w]
    done = set()
    if weeks and weeks[0].week_start == week:
        logged = get_logged(db, user, week, week + plan.WEEK)
        _, matched = plan.match(
            logged, get_team(db, user, week, week + plan.WEEK), weeks[0].workouts,
            weeks[0].planned_from,
        )
        done = set(matched)

    def is_light(one: PlanWeek) -> bool:
        """Whether the time off was known when this week was planned."""
        if last_logged:
            return False
        if one.week_start <= today:
            return bool(one.planned_from and one.planned_from >= back.start)
        # A week ahead starts on its Monday whenever it was planned.
        return not any(w.rpe >= plan.HARD_RPE and w.planned_date < back.end for w in one.workouts)

    to_do = [
        w for one in weeks if not is_light(one)
        for w in one.workouts if w.planned_date >= today and w.id not in done
    ]
    if not any(plan.ease_back(w, back, lambda *_: Target()) for w in to_do):
        return nothing
    target = get_targets(db, user, today)
    changes = [(w, eased) for w in to_do if (eased := plan.ease_back(w, back, target))]
    return back, last_logged, changes


def look_back(db: Session, user: User, saved: PlanWeek):
    """A week for app/review.py, what's shown of it, and its sessions that weren't done."""
    week, end = saved.week_start, saved.week_start + plan.WEEK
    logged = get_logged(db, user, week, end)
    team = [s for s in get_team(db, user, week, end) if s.workout_type != "off"]
    team_done, planned_done = plan.match(logged, team, saved.workouts, saved.planned_from)
    done = {w.id: w for w in logged}

    # What the app first suggested. Making it easier is part of how it went.
    first = [
        (w, w.original["minutes"], w.original["rpe"]) if w.original else (w, w.minutes, w.rpe)
        for w in saved.workouts if w.original or w.workout_type != "off"
    ]
    # Done before the rest of the week was planned around it.
    early = [
        w for w in logged
        if saved.planned_from and w.workout_date < saved.planned_from and w.id not in team_done.values()
    ]
    planned_load = (
        sum(map(plan.team_load, team)) + sum(minutes * rpe for _, minutes, rpe in first)
        + sum(map(load_of, early))
    )
    efforts = [
        done[workout_id].intensity_rpe - session.rpe
        for sessions, matched in ((team, team_done), (saved.workouts, planned_done))
        for session in sessions if (workout_id := matched.get(session.id))
        and session.rpe and done[workout_id].intensity_rpe
    ]
    feels = Counter(feel for feel, in db.query(DailyCheck.feel).filter(
        DailyCheck.user_id == user.id, DailyCheck.day >= week, DailyCheck.day < end,
    ))

    odd = None
    if saved.kind not in ("easy", "hard", "medium") or db.query(Event.id).filter(
        Event.user_id == user.id, Event.event_date >= week, Event.event_date < end,
    ).first():
        odd = "special"
    elif get_comebacks(db, user, week) or db.query(Pause.id).filter(
        Pause.user_id == user.id, Pause.started < end, or_(Pause.ended.is_(None), Pause.ended > week),
    ).first():
        odd = "off"
    elif saved.planned_from and saved.planned_from > week + 2 * DAY:
        odd = "part"
    found = review.Week(
        saved.kind, planned_load, sum(map(load_of, logged)), feels["good"], feels["rough"],
        sum(efforts) / len(efforts) if len(efforts) >= review.RATED else None, odd,
    )
    shown = {
        "planned_minutes": sum(map(plan.team_minutes, team)) + sum(m for _, m, _ in first)
        + sum(w.duration_minutes for w in early),
        "done_minutes": sum(w.duration_minutes for w in logged),
        "share": found.share,
        "sessions": len(team) + len(first),
        "sessions_done": len(team_done) + sum(w.id in planned_done for w, _, _ in first),
        "good": feels["good"], "ok": feels["ok"], "rough": feels["rough"],
    }
    left = [s.session_date for s in team if s.id not in team_done]
    left += [
        w.planned_date for w, _, _ in first if w.workout_type != "off" and w.id not in planned_done
    ]
    return found, shown, left


def find_review(db: Session, user: User, today: date) -> Optional[ReviewRead]:
    """The week to look back at: this one once Sunday is done, and the last one
    until Wednesday."""
    week = plan.monday(today)
    is_sunday = today == week + 6 * DAY
    if not is_sunday:
        if today > week + 2 * DAY:
            return None
        week -= plan.WEEK
    saved = find_week(db, user, week)
    if not saved or not user.weekly_hours or db.get(WeekReview, (user.id, week)):
        return None
    found, shown, left = look_back(db, user, saved)
    if not found.planned_load or is_sunday and today in left:
        return None
    last = find_week(db, user, week - plan.WEEK)
    reason, hours = review.judge(
        found, look_back(db, user, last)[0] if last else None, user.weekly_hours, user.max_weekly_hours
    )
    return ReviewRead(
        week_start=week, **shown, reason=reason, hours=user.weekly_hours, new_hours=hours,
        next_planned=find_week(db, user, week + plan.WEEK) is not None,
    )


def check_not_paused(db: Session, user: User, sport: str):
    if sport in paused_sports(get_pauses(db, user)):
        raise HTTPException(400, f"You paused {sport}. End the pause first.")


def find_week(db: Session, user: User, week: date) -> Optional[PlanWeek]:
    return db.query(PlanWeek).filter(
        PlanWeek.user_id == user.id, PlanWeek.week_start == week
    ).first()


def find_question(db: Session, user: User, week: date, today: date) -> Optional[Question]:
    """What to ask before planning, because the log alone can't tell."""
    kind = plan.week_kind(user, week)
    # Only the week the user is in, or about to start, follows from the last one.
    if kind is None or kind[0] == "return" or not today - 6 * DAY <= week <= today + 7 * DAY:
        return None
    last = db.query(Workout.workout_date).filter(
        Workout.user_id == user.id, Workout.workout_date <= today
    ).order_by(Workout.workout_date.desc()).first()
    if last and today - last[0] >= plan.BREAK:
        return Question(kind="break", last_logged=last[0])

    before = find_week(db, user, week - plan.WEEK)
    if before is None or week > today:
        return None
    expected = sum(w.minutes for w in before.workouts) + sum(
        map(plan.team_minutes, get_team(db, user, week - plan.WEEK, week))
    )
    done = sum(w.duration_minutes for w in get_logged(db, user, week - plan.WEEK, week))
    if done < expected * plan.MOST_OF_A_WEEK:
        return Question(kind="missed")
    return None


def find_warnings(user: User, team, workouts, races, event_minutes) -> List[str]:
    warnings = []
    hard = {s.session_date for s in team if s.rpe and plan.may_be_hard(s)}
    hard |= {race.event_date for race in races}
    added = [w.planned_date for w in workouts if w.rpe >= plan.HARD_RPE]
    if any(day in hard or day - DAY in hard or day + DAY in hard for day in added) or any(
        abs(a - b) <= DAY for n, a in enumerate(added) for b in added[n + 1:]
    ):
        warnings.append("Two hard sessions are on the same day or back to back. Moving one would help you recover.")
    total = sum(map(plan.team_minutes, team)) + sum(w.minutes for w in workouts) + event_minutes
    if user.max_weekly_hours and total > user.max_weekly_hours * 60:
        warnings.append("This week goes past your maximum hours.")
    return warnings


def is_hard(workout: Workout) -> bool:
    rpe = workout.intensity_rpe or workout.estimated_rpe
    return workout.workout_type in plan.FADE and rpe is not None and rpe >= plan.HARD_RPE


def find_change_warnings(db: Session, user: User, week: date, team, workouts, races, event_minutes, logged):
    """What to know about each workout the user changed, by its id."""
    changed = [w for w in workouts if w.original is not None]
    if not changed:
        return {}
    end = week + plan.WEEK
    # The days around the week count too.
    around = [*get_logged(db, user, week - DAY, week), *logged]
    practices = get_team(db, user, week - DAY, week) + team + get_team(db, user, end, end + DAY)
    planned = list(workouts)
    for other in (find_week(db, user, week - plan.WEEK), find_week(db, user, end)):
        planned += other.workouts if other else []

    def is_hard_plan(workout):
        return workout.workout_type in plan.FADE and workout.rpe >= plan.HARD_RPE

    total = sum(map(plan.team_minutes, team)) + sum(w.minutes for w in workouts) + event_minutes
    found = {}
    for workout in changed:
        lines = []
        if is_hard_plan(workout):
            days = {s.session_date for s in practices if s.rpe and plan.may_be_hard(s)}
            days |= {race.event_date for race in races}
            days |= {w.planned_date for w in planned if w is not workout and is_hard_plan(w)}
            # What was logged on the day itself may be this workout.
            days |= {w.workout_date for w in around if is_hard(w) and w.workout_date != workout.planned_date}
            day = workout.planned_date
            if day in days:
                lines.append("That makes two hard sessions in one day.")
            elif day - DAY in days or day + DAY in days:
                lines.append("That makes two hard days in a row.")
        if (
            user.max_weekly_hours and total > user.max_weekly_hours * 60
            and workout.minutes > workout.original["minutes"]
        ):
            lines.append(f"Your week is now past your maximum of {user.max_weekly_hours:g} hours.")
        if lines:
            found[workout.id] = " ".join(lines)
    return found


def load_of(workout: Workout) -> float:
    rpe = workout.intensity_rpe or workout.estimated_rpe or plan.USUAL_RPE
    return workout.duration_minutes * rpe


def find_advice(
    db: Session, user: User, today: date, saved: PlanWeek, team, races, logged,
    team_done, planned_done, no_hard, paused,
) -> Optional[Advice]:
    """What yesterday means for the days ahead, in the week of today."""
    yesterday = today - DAY
    week, end = saved.week_start, saved.week_start + plan.WEEK
    trained_today = any(w.workout_date == today for w in logged)
    done = {w.id: w for w in logged}
    did = [
        w for w in (logged if yesterday >= week else get_logged(db, user, yesterday, today))
        if w.workout_date == yesterday
    ]
    to_do = [w for w in saved.workouts if w.planned_date >= today and w.id not in planned_done]

    # More than planned.
    before = saved if yesterday >= week else find_week(db, user, week - plan.WEEK)
    ease = next((
        w for w in to_do if w.planned_date == today and w.original is None
        and w.workout_type not in paused and plan.version(w, "easy", lambda *_: Target())
    ), None)
    was_planned = before and (before.planned_from or yesterday) <= yesterday
    if did and was_planned and ease and not trained_today and not db.query(Event.id).filter(
        Event.user_id == user.id, Event.event_date == yesterday
    ).first():
        # A workout from another day of the week that was done yesterday was
        # planned too.
        set_for = [
            w for w in before.workouts
            if w.planned_date == yesterday or planned_done.get(w.id) in {d.id for d in did}
        ]
        expected = sum(w.minutes * w.rpe for w in set_for) + sum(
            map(plan.team_load, get_team(db, user, yesterday, today))
        )
        extra = sum(map(load_of, did)) - expected
        if extra >= max(plan.EXTRA_LOAD, expected * plan.EXTRA_SHARE):
            return Advice(kind="more", workout_id=ease.id, day=today)

    # A hard session missed.
    missed = next((
        w for w in saved.workouts
        if w.planned_date == yesterday and w.id not in planned_done
        and w.workout_type in plan.FADE and w.workout_type not in paused
        and w.rpe >= plan.HARD_RPE
        # Another sport can have stood in for it.
        and not any(
            d.workout_type in plan.FADE and d.id not in team_done.values()
            and d.duration_minutes >= w.minutes / 2 for d in did
        )
    ), None)
    if missed is None:
        return None
    practices = team + get_team(db, user, end, end + DAY)
    hard = {s.session_date for s in practices if plan.may_be_hard(s)} | {r.event_date for r in races}
    hard |= {w.workout_date for w in done.values() if is_hard(w)}
    planned = list(saved.workouts)
    after = find_week(db, user, end)
    planned += after.workouts if after else []
    hard |= {
        w.planned_date for w in planned
        if w is not missed and w.workout_type in plan.FADE and w.rpe >= plan.HARD_RPE
        and (w.planned_date >= today or w.id in planned_done)
    }
    if db.query(Event.id).filter(Event.user_id == user.id, Event.event_date == end).first():
        hard.add(end)
    for easy in sorted(to_do, key=lambda w: w.planned_date):
        day = easy.planned_date
        if (
            easy.slot in ("easy", "long") and easy.original is None and day not in no_hard
            and not (day == today and trained_today) and not {day - DAY, day, day + DAY} & hard
        ):
            return Advice(kind="missed", workout_id=missed.id, day=day, replaces_id=easy.id)
    return None


def find_lifts(db: Session, user: User, workouts: List[PlannedWorkout], today: date):
    """What the user usually lifts, if any of the workouts needs to know."""
    if not any(lifting.is_lift(w.slot) for w in workouts):
        return {}
    logged = db.query(Workout).options(selectinload(Workout.sets)).filter(
        Workout.user_id == user.id, Workout.workout_type == "lifting"
    ).all()
    return usual_lifts(user, logged, today)


def lift_history(db: Session, user: User, today: date) -> List[lifting.Done]:
    """The app's lifts that were done lately, the newest first."""
    weeks = db.query(PlanWeek).filter(
        PlanWeek.user_id == user.id, PlanWeek.week_start <= today,
        PlanWeek.week_start > today - LIFTS_BACK,
    ).all()
    found = []
    for week in weeks:
        if not any(lifting.is_lift(w.slot) for w in week.workouts):
            continue
        end = week.week_start + plan.WEEK
        logged = {w.id: w for w in get_logged(db, user, week.week_start, end)}
        _, done = plan.match(
            list(logged.values()), get_team(db, user, week.week_start, end), week.workouts,
            week.planned_from,
        )
        found += [
            lifting.Done(logged[done[w.id]], w.slot, week.lift_stage)
            for w in week.workouts if lifting.is_lift(w.slot) and w.id in done
        ]
    found = [d for d in found if d.workout.workout_date <= today]
    return sorted(found, key=lambda d: (d.workout.workout_date, d.workout.id), reverse=True)


def find_lift_steps(db: Session, user: User, today: date):
    """The changes in weight to offer, and the lifts they come from."""
    history = lift_history(db, user, today)
    if not history or "lifting" in paused_sports(get_pauses(db, user)):
        return [], history
    logged = db.query(Workout).options(selectinload(Workout.sets)).filter(
        Workout.user_id == user.id, Workout.workout_type == "lifting"
    ).all()
    return lifting.find_steps(user, history, usual_lifts(user, logged, today), today), history


def describe(
    workout: PlannedWorkout, workout_id: Optional[int] = None, warning: Optional[str] = None,
    lifts=None, unit: str = "kg", paused: bool = False,
) -> PlannedWorkoutRead:
    read = PlannedWorkoutRead.model_validate(workout)
    slot = plan.SLOTS[workout.slot]
    read.title, read.why, read.source = workout.title or slot.title, slot.why, slot.source
    read.detail = workout.detail or slot.detail
    sets = workout.sets or ()
    if lifting.is_lift(workout.slot):
        stage = workout.week.lift_stage
        sets = lifting.sets_for(workout.slot, stage, lifts or {}, unit, workout.planned_date)
        read.detail, read.why, read.source = lifting.describe(workout.slot, stage, sets)
        if stage and not workout.slot.startswith("light"):
            read.title = f"{read.title}, {stage}"
    read.sets = [SetRead(**s) for s in sets]
    read.changed = workout.original is not None
    # The targets don't matter for whether there's a step.
    read.can_ease, read.can_harden = (
        plan.step(workout, way, lambda *_: Target()) is not None for way in ("easier", "harder")
    )
    read.has_easy, read.has_short = (
        plan.version(workout, kind, lambda *_: Target()) is not None for kind in ("easy", "short")
    )
    if workout.workout_type == "rowing":
        read.stroke_rate_low, read.stroke_rate_high = slot.stroke_rate or (workout.stroke_rate,) * 2
    read.paused = paused
    read.can_harden = read.can_harden and not paused
    read.workout_id, read.warning = workout_id, warning
    return read


def describe_event(event: Event, target, workout_id: Optional[int] = None) -> EventRead:
    read = EventRead.model_validate(event)
    read.predicted_minutes = plan.predict_minutes(target, event.sport, event.distance_meters)
    read.workout_id = workout_id
    return read


def read_week(db: Session, user: User, week: date, today: date) -> PlanRead:
    team = get_team(db, user, week, week + plan.WEEK)
    saved = find_week(db, user, week)
    workouts = saved.workouts if saved else []
    events = get_events(db, user, week)
    races = [e for e in events if week <= e.event_date < week + plan.WEEK]
    target = get_targets(db, user, today) if races else None
    event_minutes = sum(plan.race_day_minutes(race, target) for race in races)

    logged = get_logged(db, user, week, week + plan.WEEK)
    # A race takes its workout before a practice on the same day can.
    race_done, _ = plan.match(logged, [
        TeamSession(
            id=race.id, session_date=race.event_date, workout_type=race.sport,
            minutes=plan.race_minutes(race, target),
        ) for race in races
    ], [])
    team_done, planned_done = plan.match(
        [w for w in logged if w.id not in race_done.values()], team, workouts,
        saved.planned_from if saved else None,
    )
    minutes = sum(map(plan.team_minutes, team))
    sessions = []
    for session in team:
        read = TeamSessionRead.model_validate(session)
        read.workout_id = team_done.get(session.id)
        sessions.append(read)
    phase = saved or plan.week_phase(user, week, events)
    change_warnings = find_change_warnings(
        db, user, week, team, workouts, races, event_minutes, logged
    )
    lifts = find_lifts(db, user, workouts, today)
    pauses = get_pauses(db, user)
    paused = paused_sports(pauses)
    is_now = week == plan.monday(today)
    check = db.get(DailyCheck, (user.id, today)) if is_now else None
    advice = None
    if saved and is_now and not (check and check.settled):
        around = plan.week_phase(user, week, events)
        advice = find_advice(
            db, user, today, saved, team, races, logged, team_done, planned_done,
            (around.no_hard if around else set()) | {
                day for back in get_comebacks(db, user, week)
                for day in (week + n * DAY for n in range(7)) if back.start <= day < back.end
            }, paused,
        )
    back, last_logged, _ = find_comeback(db, user, today) if saved and is_now else (None, None, None)
    return PlanRead(
        week_start=week,
        kind=phase.kind if phase else None,
        share=phase.share if phase else None,
        team=sessions,
        team_minutes=minutes,
        events=[describe_event(race, target, race_done.get(race.id)) for race in races],
        event_minutes=event_minutes,
        planned=saved is not None,
        focus=saved.focus if saved else None,
        note=saved.note if saved else None,
        out_of_date=saved is not None and (
            saved.team_minutes, saved.team_load, saved.events_key
        ) != (minutes, sum(map(plan.team_load, team)), events_key(events)),
        workouts=[
            describe(
                w, planned_done.get(w.id), change_warnings.get(w.id), lifts, user.weight_unit,
                paused=w.workout_type in paused and w.planned_date >= today and w.id not in planned_done,
            ) for w in workouts
        ],
        warnings=find_warnings(user, team, workouts, races, event_minutes),
        question=None if saved else find_question(db, user, week, today),
        pauses=[PauseRead.model_validate(p) for p in pauses],
        check=CheckRead.model_validate(check) if check else None,
        advice=advice,
        comeback=ComebackRead(
            last_logged=last_logged, sport=back.sport, until=back.end - DAY,
        ) if back else None,
        lift_steps=[
            LiftStep(**step._asdict()) for step in find_lift_steps(db, user, today)[0]
        ] if is_now else [],
        review=find_review(db, user, today) if is_now else None,
    )


@router.get("/weeks", response_model=List[PlanRead])
def get_weeks(
    start: date,
    today: date,
    count: int = Query(ge=1, le=6),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Several weeks in a row, for a month of the calendar."""
    first, today = check_week(start), check_today(today)
    return [read_week(db, current_user, first + n * plan.WEEK, today) for n in range(count)]


@router.get("/weeks/{week}", response_model=PlanRead)
def get_week(
    week: date,
    today: date,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return read_week(db, current_user, check_week(week), check_today(today))


@router.put("/weeks/{week}", response_model=PlanRead)
def plan_week(
    week: date,
    data: PlanRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Propose the workouts of a week, from today if it has already started.

    Planning again replaces them, apart from the ones on days gone by. Adjusting
    also keeps today's and the ones the user changed.
    """
    user, today, week = current_user, check_today(data.today), check_week(week)
    if not user.weekly_hours or not user.plan_start:
        raise HTTPException(400, "Fill in your training week first")
    if week + plan.WEEK <= today:
        raise HTTPException(400, "That week is over")
    if week > today + WEEKS_AHEAD * plan.WEEK:
        raise HTTPException(400, "That week is too far ahead to plan")

    question = find_question(db, user, week, today) if data.answer and not data.adjust else None
    if question and question.kind == "break":
        user.plan_start = week + 2 * plan.WEEK
        user.plan_eases_in = True
    events = get_events(db, user, week)
    phase = plan.week_phase(user, week, events)
    if phase is None:
        raise HTTPException(400, "Your plan starts later than this week")
    kind, share = phase.kind, phase.share
    if question and question.kind == "missed":
        # Repeat what last week asked for, instead of climbing.
        share = min(share, find_week(db, user, week - plan.WEEK).share)

    end = week + plan.WEEK
    team = get_team(db, user, week, end)
    saved = find_week(db, user, week)
    if data.adjust:
        if saved is None:
            raise HTTPException(400, "Plan this week first")
        kind, share, data.focus = saved.kind, saved.share, saved.focus
    if saved is None:
        saved = PlanWeek(user_id=user.id, week_start=week)
        db.add(saved)

    entries = load_entries(db, user.id)
    logged = [entry.workout for entry in entries.values()]
    recent = [w for w in logged if w.workout_date > today - timedelta(days=180)]
    # Someone who already trained today gets a plan from tomorrow.
    trained_today = any(w.workout_date == today for w in logged)
    first_day = max(week, today + DAY if trained_today or data.adjust else today)
    if first_day >= end:
        raise HTTPException(400, "This week has no days left to plan")
    done = [w for w in logged if week <= w.workout_date < first_day]
    kept = [
        w for w in saved.workouts
        if w.planned_date < first_day or data.adjust and w.original is not None
    ]
    # What the user set themselves is planned around, like a practice.
    fixed = [
        TeamSession(
            session_date=w.planned_date, workout_type=w.workout_type, minutes=w.minutes, rpe=w.rpe,
        ) for w in kept if w.planned_date >= first_day
    ]
    # Still to do today, when the plan starts tomorrow.
    to_do = []
    extra_load = 0
    if data.adjust and today >= week:
        team_done, planned_done = plan.match(done, team, saved.workouts, saved.planned_from)
        to_do = [s for s in team if s.session_date == today and s.id not in team_done]
        for workout in kept:
            if workout.planned_date != today or workout.id in planned_done:
                continue
            to_do.append(TeamSession(
                session_date=today, workout_type=workout.workout_type,
                minutes=workout.minutes, rpe=workout.rpe,
            ))
            if workout.original:
                added = workout.minutes * workout.rpe - (
                    workout.original["minutes"] * workout.original["rpe"]
                )
                extra_load += max(added, 0)
        to_do = [s for s in to_do if s.workout_type != "off"]

    neighbors = get_team(db, user, week - DAY, week) + get_team(db, user, end, end + DAY)
    hard_nearby = {s.session_date for s in neighbors if plan.may_be_hard(s)}
    hard_nearby |= {w.workout_date for w in logged if is_hard(w) and week - DAY <= w.workout_date < first_day}
    hard_nearby |= {s.session_date for s in to_do if plan.may_be_hard(s)}
    nearby = [week - DAY, end]
    hard_nearby |= {
        day for day, in db.query(Event.event_date).filter(
            Event.user_id == user.id, Event.event_date.in_(nearby)
        )
    }
    for other in (find_week(db, user, week - plan.WEEK), find_week(db, user, end)):
        hard_nearby |= {
            w.planned_date for w in (other.workouts if other else ()) if w.rpe >= plan.HARD_RPE
        }

    sport = plan.main_sport(data.focus, recent, team, phase.event)
    backs = get_comebacks(db, user, week)
    for back in backs:
        phase = plan.ease_phase(phase, back, sport)
    target = personal_targets(user, list(entries.values()), today)
    proposal = plan.propose(
        user, week, first_day, kind, share, sport, target,
        focus=data.focus,
        team=team + fixed,
        hard_nearby=hard_nearby,
        trained={w.workout_date for w in done} | {s.session_date for s in to_do},
        lifted=[w.workout_date for w in done if w.workout_type == "lifting"]
        + [s.session_date for s in to_do if s.workout_type == "lifting"],
        hard_done=sum(map(is_hard, done)) + sum(map(plan.may_be_hard, to_do)),
        extra_load=extra_load,
        minutes_done=sum(w.duration_minutes for w in done) + sum(map(plan.team_minutes, to_do)) + sum(
            plan.race_day_minutes(e, target) for e in events if first_day <= e.event_date < end
        ),
        phase=phase,
        run_limit=plan.longest_run(recent, today) if sport == "running" else inf,
        paused=paused_sports(get_pauses(db, user)),
    )
    note = proposal.note
    for back in backs:
        if back.sport == "lifting":
            proposal = proposal._replace(
                workouts=[plan.ease_back(w, back, target) or w for w in proposal.workouts]
            )
        if back.end > first_day:
            last = back.end - DAY
            note = note or f"The days through {last:%a, %b} {last.day} are lighter, while you come back."
    saved.planned_from = first_day
    saved.kind, saved.share, saved.focus, saved.note = kind, share, data.focus, note
    saved.team_minutes = sum(map(plan.team_minutes, team))
    saved.team_load = sum(map(plan.team_load, team))
    saved.events_key = events_key(events)
    saved.lift_stage = lifting.stage_of(user, week, kind, phase.event is not None)
    saved.workouts = kept + proposal.workouts
    try:
        db.commit()
    except IntegrityError:
        # Another device planned the same week at the same moment.
        db.rollback()
        raise HTTPException(409, "This week was just planned on another device. Reload to see it.")
    db.expire_all()
    return read_week(db, user, week, today)


@router.delete("/weeks/{week}")
def clear_week(
    week: date,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    saved = find_week(db, current_user, check_week(week))
    if saved is None:
        raise HTTPException(404, "That week isn't planned")
    db.delete(saved)
    db.commit()
    return {"message": "Plan removed"}


def run_limit(entries, day: date) -> float:
    logged = [entry.workout for entry in entries.values()]
    # Down to 5 minutes, but never to nothing.
    return max(plan.longest_run(logged, day) // 5 * 5, 5)


def get_owned_workout(db: Session, planned_id: int, user: User) -> tuple[PlannedWorkout, PlanWeek]:
    found = db.query(PlannedWorkout, PlanWeek).join(PlanWeek).filter(
        PlannedWorkout.id == planned_id, PlanWeek.user_id == user.id
    ).first()
    if found is None:
        raise HTTPException(404, "Planned workout not found")
    return found


@router.patch("/workouts/{planned_id}", response_model=PlannedWorkoutRead)
def update_planned(
    planned_id: RowId,
    data: PlannedWorkoutUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Move a workout to another day of its week, or do it in another sport."""
    workout, week = get_owned_workout(db, planned_id, current_user)
    if data.planned_date:
        if plan.monday(data.planned_date) != week.week_start:
            raise HTTPException(400, "Pick a day in the same week")
        workout.planned_date = data.planned_date
    if "start_time" in data.model_fields_set:
        workout.start_time = data.start_time
    if data.workout_type and data.workout_type != workout.workout_type:
        if workout.slot in ("own", "rest"):
            raise HTTPException(400, "Edit the workout to change its sport")
        if workout.workout_type not in plan.FADE:
            raise HTTPException(400, "A lift can't be swapped for another sport")
        check_not_paused(db, current_user, data.workout_type)
        # Race practice only makes sense in the sport of the race.
        slot = "short_intervals" if workout.slot.startswith("race") else workout.slot
        if data.workout_type != "rowing":
            slot = plan.usual_slot(slot)
        entries = load_entries(db, current_user.id)
        minutes = workout.minutes
        if data.workout_type == "running":
            minutes = min(minutes, run_limit(entries, workout.planned_date))
        if slot != workout.slot:
            minutes = min(minutes, plan.SLOTS[slot].minutes)
        swapped = plan.make(
            slot, workout.planned_date, data.workout_type,
            personal_targets(current_user, list(entries.values()), workout.planned_date), minutes,
        )
        if slot == workout.slot:
            swapped.detail = workout.detail
        plan.change(workout, plan.content(swapped))
    db.commit()
    return describe(workout)


@router.post("/workouts/{planned_id}/step", response_model=PlannedWorkoutRead)
def step_planned(
    planned_id: RowId,
    data: StepRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Trade a workout for one a step easier or harder."""
    workout, _ = get_owned_workout(db, planned_id, current_user)
    entries = load_entries(db, current_user.id)
    target = personal_targets(current_user, list(entries.values()), workout.planned_date)
    sport = (workout.original or {}).get("workout_type") if workout.slot == "rest" else workout.workout_type
    if data.direction == "harder":
        check_not_paused(db, current_user, sport)
    found = plan.step(
        workout, data.direction, target,
        shortest=plan.shortest_row(current_user, target) if sport == "rowing" else 0,
        run_limit=run_limit(entries, workout.planned_date),
    )
    if found is None:
        raise HTTPException(400, f"There's nothing {data.direction} than this one")
    plan.change(workout, plan.content(found))
    db.commit()
    return describe(workout)


@router.put("/workouts/{planned_id}", response_model=PlannedWorkoutRead)
def write_planned(
    planned_id: RowId,
    data: OwnWorkout,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Make a workout what the user wants it to be."""
    workout, _ = get_owned_workout(db, planned_id, current_user)
    check_not_paused(db, current_user, data.workout_type)
    heart_rate = {}
    # In a hard session it isn't known which part the effort is for.
    if data.workout_type in plan.FADE and data.rpe < plan.HARD_RPE:
        aim = get_targets(db, current_user, workout.planned_date)(data.workout_type, data.rpe, data.minutes)
        heart_rate = {"heart_rate_low": aim.heart_rate_low, "heart_rate_high": aim.heart_rate_high}
    lifting = data.workout_type == "lifting"
    plan.change(workout, {
        **heart_rate,
        "slot": "own",
        "workout_type": data.workout_type,
        "title": data.title,
        "minutes": data.minutes,
        "distance_meters": None if lifting else data.distance_meters,
        "rpe": data.rpe,
        "detail": data.detail or None,
        "sets": [s.model_dump() for s in data.sets] if lifting and data.sets else None,
        "speed_low": None if lifting else data.speed,
        "speed_high": None if lifting else data.speed,
        "stroke_rate": data.stroke_rate if data.workout_type == "rowing" else None,
    })
    db.commit()
    return describe(workout)


@router.get("/sessions", response_model=List[SessionRead])
def get_sessions(current_user: User = Depends(get_current_user)):
    """The hard rows to pick from, easier ones first."""
    return [
        SessionRead(slot=name, **{
            field: getattr(plan.SLOTS[name], field) for field in ("title", "detail", "minutes", "rpe")
        }) for name in plan.SESSIONS
    ]


@router.post("/workouts/{planned_id}/session", response_model=PlannedWorkoutRead)
def pick_session(
    planned_id: RowId,
    data: SessionPick,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Trade a row for one of the hard ones."""
    workout, _ = get_owned_workout(db, planned_id, current_user)
    if data.slot not in plan.SESSIONS or workout.workout_type != "rowing":
        raise HTTPException(400, "Pick one of the sessions, for a row")
    check_not_paused(db, current_user, "rowing")
    target = get_targets(db, current_user, workout.planned_date)
    plan.change(workout, plan.content(plan.make(data.slot, workout.planned_date, "rowing", target)))
    db.commit()
    return describe(workout)


@router.post("/workouts/{planned_id}/restore", response_model=PlannedWorkoutRead)
def restore_planned(
    planned_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Go back to what the app first suggested."""
    workout, _ = get_owned_workout(db, planned_id, current_user)
    if workout.original is not None:
        plan.change(workout, workout.original)
        db.commit()
    return describe(workout)


@router.delete("/workouts/{planned_id}")
def drop_planned(
    planned_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    workout, _ = get_owned_workout(db, planned_id, current_user)
    db.delete(workout)
    db.commit()
    return {"message": "Planned workout removed"}


@router.get("/events", response_model=List[EventRead])
def get_all_events(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    events = db.query(Event).filter(
        Event.user_id == current_user.id
    ).order_by(Event.event_date, Event.id).all()
    target = get_targets(db, current_user, datetime.now(timezone.utc).date()) if events else None
    return [describe_event(event, target) for event in events]


@router.post("/events", response_model=EventRead, status_code=201)
def add_event(
    data: EventInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    event = Event(user_id=current_user.id, **data.model_dump())
    db.add(event)
    db.commit()
    return event


def get_owned_event(db: Session, event_id: int, user: User) -> Event:
    event = db.query(Event).filter(Event.id == event_id, Event.user_id == user.id).first()
    if event is None:
        raise HTTPException(404, "Event not found")
    return event


@router.put("/events/{event_id}", response_model=EventRead)
def update_event(
    event_id: RowId,
    data: EventInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    event = get_owned_event(db, event_id, current_user)
    for field, value in data.model_dump().items():
        setattr(event, field, value)
    db.commit()
    return event


@router.delete("/events/{event_id}")
def delete_event(
    event_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    db.delete(get_owned_event(db, event_id, current_user))
    db.commit()
    return {"message": "Event removed"}


@router.post("/team", response_model=List[TeamSessionRead], status_code=201)
def add_team_session(
    data: TeamSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    fields = data.model_dump(exclude={"weeks", "session_date"})
    sessions = [
        TeamSession(
            user_id=current_user.id, session_date=data.session_date + n * plan.WEEK, **fields
        )
        for n in range(data.weeks)
    ]
    db.add_all(sessions)
    db.commit()
    return sessions


@router.post("/team/schedule", response_model=List[TeamSessionRead], status_code=201)
def add_schedule(
    data: TeamSchedule,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Add many sessions at once. Ones that are already there are left out, so
    pasting a longer version of the same schedule doesn't double it."""
    days = [s.session_date for s in data.sessions]
    # Two alike on one day are two sessions, so count them.
    there = Counter(
        (s.session_date, s.workout_type, s.title)
        for s in get_team(db, current_user, min(days), max(days) + DAY)
    )
    added = []
    for session in data.sessions:
        key = (session.session_date, session.workout_type, session.title)
        if there[key]:
            there[key] -= 1
            continue
        added.append(TeamSession(user_id=current_user.id, **session.model_dump()))
    db.add_all(added)
    db.commit()
    return added


def get_owned_session(db: Session, session_id: int, user: User) -> TeamSession:
    session = db.query(TeamSession).filter(
        TeamSession.id == session_id, TeamSession.user_id == user.id
    ).first()
    if session is None:
        raise HTTPException(404, "Practice not found")
    return session


@router.put("/team/{session_id}", response_model=TeamSessionRead)
def update_team_session(
    session_id: RowId,
    data: TeamSessionBase,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    session = get_owned_session(db, session_id, current_user)
    for field, value in data.model_dump().items():
        setattr(session, field, value)
    db.commit()
    return session


@router.delete("/team/{session_id}")
def delete_team_session(
    session_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    db.delete(get_owned_session(db, session_id, current_user))
    db.commit()
    return {"message": "Practice removed"}
