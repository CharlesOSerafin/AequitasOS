"""The weekly plan. The rules that pick the workouts are in app/plan.py."""
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from math import inf
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query # type: ignore
from sqlalchemy.exc import IntegrityError # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app import plan
from app.db.session import get_db
from app.effort import load_entries, targets
from app.models.plan import Event, PlannedWorkout, PlanWeek, TeamSession
from app.models.user import User
from app.models.workout import Workout
from app.schemas.common import RowId
from app.schemas.plan import (
    EventInput,
    EventRead,
    PlannedWorkoutRead,
    PlannedWorkoutUpdate,
    PlanRead,
    PlanRequest,
    Question,
    TeamSchedule,
    TeamSessionBase,
    TeamSessionCreate,
    TeamSessionRead,
)
from app.security.dependencies import get_current_user

router = APIRouter(prefix="/plan", tags=["plan"])

DAY = timedelta(days=1)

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
    return targets(user, list(load_entries(db, user.id).values()), day)


def get_logged(db: Session, user: User, start: date, end: date) -> List[Workout]:
    return db.query(Workout).filter(
        Workout.user_id == user.id,
        Workout.workout_date >= start,
        Workout.workout_date < end,
    ).order_by(Workout.workout_date, Workout.id).all()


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


def describe(workout: PlannedWorkout, workout_id: Optional[int] = None) -> PlannedWorkoutRead:
    read = PlannedWorkoutRead.model_validate(workout)
    slot = plan.SLOTS[workout.slot]
    read.title, read.why, read.source = slot.title, slot.why, slot.source
    read.detail = workout.detail or slot.detail
    read.workout_id = workout_id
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
        workouts=[describe(w, planned_done.get(w.id)) for w in workouts],
        warnings=find_warnings(user, team, workouts, races, event_minutes),
        question=None if saved else find_question(db, user, week, today),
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

    Planning again replaces them, apart from the ones on days gone by.
    """
    user, today, week = current_user, check_today(data.today), check_week(week)
    if not user.weekly_hours or not user.plan_start:
        raise HTTPException(400, "Fill in your training week first")
    if week + plan.WEEK <= today:
        raise HTTPException(400, "That week is over")
    if week > today + WEEKS_AHEAD * plan.WEEK:
        raise HTTPException(400, "That week is too far ahead to plan")

    question = find_question(db, user, week, today) if data.answer else None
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
    if saved is None:
        saved = PlanWeek(user_id=user.id, week_start=week)
        db.add(saved)

    entries = load_entries(db, user.id)
    logged = [entry.workout for entry in entries.values()]
    recent = [w for w in logged if w.workout_date > today - timedelta(days=180)]
    # Someone who already trained today gets a plan from tomorrow.
    trained_today = any(w.workout_date == today for w in logged)
    first_day = max(week, today + DAY if trained_today else today)
    done = [w for w in logged if week <= w.workout_date < first_day]

    def is_hard(workout):
        rpe = workout.intensity_rpe or workout.estimated_rpe
        return workout.workout_type in plan.FADE and rpe is not None and rpe >= plan.HARD_RPE

    neighbors = get_team(db, user, week - DAY, week) + get_team(db, user, end, end + DAY)
    hard_nearby = {s.session_date for s in neighbors if plan.may_be_hard(s)}
    hard_nearby |= {w.workout_date for w in logged if is_hard(w) and week - DAY <= w.workout_date < first_day}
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
    target = targets(user, list(entries.values()), today)
    proposal = plan.propose(
        user, week, first_day, kind, share, sport, target,
        focus=data.focus,
        team=team,
        hard_nearby=hard_nearby,
        trained={w.workout_date for w in done},
        lifted=[w.workout_date for w in done if w.workout_type == "lifting"],
        hard_done=sum(map(is_hard, done)),
        minutes_done=sum(w.duration_minutes for w in done) + sum(
            plan.race_day_minutes(e, target) for e in events if first_day <= e.event_date < end
        ),
        phase=phase,
        run_limit=plan.longest_run(recent, today) if sport == "running" else inf,
    )
    saved.planned_from = first_day
    saved.kind, saved.share, saved.focus, saved.note = kind, share, data.focus, proposal.note
    saved.team_minutes = sum(map(plan.team_minutes, team))
    saved.team_load = sum(map(plan.team_load, team))
    saved.events_key = events_key(events)
    saved.workouts = [w for w in saved.workouts if w.planned_date < first_day] + proposal.workouts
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
    if data.workout_type and data.workout_type != workout.workout_type:
        if workout.workout_type not in plan.FADE:
            raise HTTPException(400, "A lift can't be swapped for another sport")
        if workout.slot.startswith("race"):
            # Race practice only makes sense in the sport of the race.
            workout.slot, workout.detail = "short_intervals", None
        entries = load_entries(db, current_user.id)
        minutes = workout.minutes
        if data.workout_type == "running":
            logged = [entry.workout for entry in entries.values()]
            # Down to 5 minutes, but never to nothing.
            limit = max(plan.longest_run(logged, workout.planned_date) // 5 * 5, 5)
            minutes = min(minutes, limit)
        swapped = plan.make(
            workout.slot, workout.planned_date, data.workout_type,
            targets(current_user, list(entries.values()), workout.planned_date), minutes,
        )
        for field in (
            "workout_type", "minutes", "distance_meters",
            "speed_low", "speed_high", "heart_rate_low", "heart_rate_high",
        ):
            setattr(workout, field, getattr(swapped, field))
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
