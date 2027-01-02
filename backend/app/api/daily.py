"""What the user says about today, and how the plan answers."""
from datetime import timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app import lifting, plan
from app.api.plan import (
    check_today,
    describe,
    find_comeback,
    find_lift_steps,
    find_review,
    get_owned_workout,
    get_pauses,
    read_week,
)
from app.db.session import get_db
from app.effort import load_entries
from app.models.daily import DailyCheck, Pause, WeekReview
from app.models.user import User
from app.schemas.common import RowId
from app.schemas.plan import (
    CheckInput,
    LiftStepAnswer,
    PauseEnd,
    PauseInput,
    PauseRead,
    PlannedWorkoutRead,
    ReviewAnswer,
    VersionRequest,
)
from app.security.dependencies import get_current_user
from app.usual import personal_targets

router = APIRouter(prefix="/plan", tags=["plan"])


@router.put("/today")
def save_check(
    data: CheckInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Keep how the user feels today, or that they'd rather change nothing."""
    today = check_today(data.today)
    # Merge, so that tapping twice or on two devices is fine.
    check = db.get(DailyCheck, (current_user.id, today)) or DailyCheck(
        user_id=current_user.id, day=today, settled=False
    )
    if data.feel:
        check.feel = data.feel
    check.settled = check.settled or data.settled
    db.merge(check)
    db.commit()
    return {"message": "Saved"}


@router.post("/workouts/{planned_id}/version", response_model=PlannedWorkoutRead)
def pick_version(
    planned_id: RowId,
    data: VersionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Trade a workout for an easy or a short version of it, or for rest."""
    workout, _ = get_owned_workout(db, planned_id, current_user)
    target = personal_targets(
        current_user, list(load_entries(db, current_user.id).values()), workout.planned_date
    )
    found = plan.version(workout, data.kind, target)
    if found is None:
        raise HTTPException(400, "This workout has no such version")
    plan.change(workout, plan.content(found))
    db.commit()
    return describe(workout)


@router.post("/catch-up")
def catch_up(
    data: PauseEnd,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Do yesterday's missed hard session on a later day, in place of an easy one."""
    today = check_today(data.today)
    advice = read_week(db, current_user, plan.monday(today), today).advice
    if advice is None or advice.kind != "missed":
        raise HTTPException(400, "That workout doesn't fit this week anymore")
    missed, _ = get_owned_workout(db, advice.workout_id, current_user)
    easy, _ = get_owned_workout(db, advice.replaces_id, current_user)
    missed.planned_date, easy.planned_date = easy.planned_date, missed.planned_date
    db.commit()
    return {"message": "Workout moved"}


@router.post("/lift-steps")
def answer_lift_step(
    data: LiftStepAnswer,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Change the weight of one exercise as offered, or leave it."""
    today = check_today(data.today)
    steps, history = find_lift_steps(db, current_user, today)
    step = next((
        s for s in steps if s.exercise == data.exercise and s.workout_id == data.workout_id
    ), None)
    if step is None:
        raise HTTPException(400, "That change was answered already or doesn't fit anymore")
    lifting.take_step(current_user, step, history[0].stage, data.accept, today)
    db.commit()
    return {"message": "Saved"}


@router.post("/comeback")
def ease_back_in(
    data: PauseEnd,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Make the first days after time off lighter, as offered."""
    today = check_today(data.today)
    back, last_logged, changes = find_comeback(db, current_user, today)
    if back is None:
        raise HTTPException(400, "There's nothing left to make lighter")
    if last_logged:
        # Kept, so that weeks planned later know about it too.
        db.add(Pause(
            user_id=current_user.id, reason="away", started=last_logged + timedelta(days=1),
            ended=today,
        ))
    for workout, eased in changes:
        plan.change(workout, plan.content(eased))
    db.commit()
    return {"message": "Workouts changed"}


@router.post("/review")
def answer_review(
    data: ReviewAnswer,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Close the look back at a week, and change the usual week if that's a yes."""
    found = find_review(db, current_user, check_today(data.today))
    if found is None or found.week_start != data.week_start:
        raise HTTPException(400, "That week was reviewed already")
    if data.hours not in (found.hours, found.new_hours):
        raise HTTPException(400, "Something was logged since. Look at the week again.")
    db.merge(WeekReview(
        user_id=current_user.id, week_start=found.week_start, reason=found.reason,
        hours_before=found.hours, hours_after=data.hours,
    ))
    current_user.weekly_hours = data.hours
    db.commit()
    return {"message": "Saved"}


@router.post("/pauses", response_model=List[PauseRead], status_code=201)
def add_pause(
    data: PauseInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Stop one sport, or everything. Returns all that's stopped."""
    today = check_today(data.today)
    active = get_pauses(db, current_user)
    if not any(pause.sport == data.sport for pause in active):
        db.add(Pause(
            user_id=current_user.id, reason=data.reason, sport=data.sport, started=today,
        ))
        db.commit()
    return get_pauses(db, current_user)


@router.post("/pauses/{pause_id}/end")
def end_pause(
    pause_id: RowId,
    data: PauseEnd,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    today = check_today(data.today)
    pause = db.query(Pause).filter(
        Pause.id == pause_id, Pause.user_id == current_user.id, Pause.ended.is_(None)
    ).first()
    if pause is None:
        raise HTTPException(404, "That's not paused anymore")
    if pause.started >= today:
        # Over on its first day, so it was a mistake or nothing.
        db.delete(pause)
    else:
        pause.ended = today
    db.commit()
    return {"message": "Pause ended"}
