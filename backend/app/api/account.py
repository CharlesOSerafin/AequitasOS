"""The signed-in user's own account."""
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response # type: ignore
from sqlalchemy.exc import IntegrityError # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app import usual
from app.api.auth import find_by_email
from app.api.goals import get_goals
from app.api.workouts import get_workouts
from app.db.session import get_db
from app.effort import PROFILE_FIELDS, heart_rates, load_entries, refresh_estimates
from app.models.daily import DailyCheck, Pause, WeekReview
from app.models.goal import Goal
from app.models.plan import Event, PlannedWorkout, PlanWeek, TeamSession
from app.models.rowing_test import RowingTest
from app.models.user import User
from app.models.workout import Workout
from app.plan import SLOTS
from app.retarget import update_paces
from app.schemas.common import RowId
from app.schemas.goal import GoalRead
from app.schemas.plan import (
    CheckRead,
    EventRead,
    PauseRead,
    PlannedWorkoutRead,
    TeamSessionRead,
    WeekReviewRead,
)
from app.schemas.user import (
    AccountRead,
    EmailChange,
    HeartRatesRead,
    PasswordChange,
    PasswordConfirmation,
    AccountUpdate,
    UsualInput,
    UsualLift,
    UsualPace,
    TestInput,
    TestPace,
    TestRead,
    UsualRead,
)
from app.schemas.workout import WorkoutRead
from app.security.dependencies import get_current_user, session_cookie
from app.security.passwords import hash_password, verify_password
from app.security.rate_limit import password_check_limiter
from app.security.sessions import end_other_sessions, end_session

router = APIRouter(prefix="/me", tags=["account"])


def require_password(user: User, password: str) -> None:
    """Check the password again before a change that could lock the owner out.

    Someone at an unlocked computer has the login, but not the password.
    """
    key = str(user.id)
    password_check_limiter.check(key)
    if not verify_password(password, user.password_hash):
        password_check_limiter.hit(key)
        # Not a 401, which would mean the login had ended.
        raise HTTPException(400, "That isn't your current password")
    password_check_limiter.reset(key)


@router.get("", response_model=AccountRead)
def read_account(current_user: User = Depends(get_current_user)):
    return current_user

@router.patch("", response_model=AccountRead)
def update_account(
    data: AccountUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    changes = data.model_dump(exclude_unset=True)
    if changes.get("plan_start", current_user.plan_start) != current_user.plan_start:
        current_user.plan_eases_in = False
    for field, value in changes.items():
        setattr(current_user, field, value)
    usual, most = current_user.weekly_hours, current_user.max_weekly_hours
    if usual and most and usual > most:
        raise HTTPException(400, "Your usual week can't be longer than your maximum")
    if data.model_fields_set & PROFILE_FIELDS:
        refresh_estimates(db, current_user.id)
    db.commit()
    return current_user

@router.get("/heart-rates", response_model=HeartRatesRead)
def read_heart_rates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return heart_rates(db, current_user)

def read_usual_numbers(db: Session, user: User) -> UsualRead:
    entries = list(load_entries(db, user.id).values())
    # The app has no idea of the user's own day here. A day ahead of UTC is fine.
    today = datetime.now(timezone.utc).date() + timedelta(days=1)
    paces = usual.usual_paces(user, entries, today)
    test = usual.hard_row_test(user, entries, today)
    intervals = SLOTS["intervals"]
    aim = usual.personal_targets(user, entries, today)(
        "rowing", intervals.rpe, intervals.work_minutes, intervals.rest_minutes
    )
    lifts = usual.usual_lifts(user, [entry.workout for entry in entries], today)
    return UsualRead(
        paces=[
            UsualPace(key=key, speed=paces[key].speed, count=paces[key].count)
            for key in usual.PACES if key in paces
        ],
        tests=[
            TestRead.model_validate(result)
            for results in usual.test_results(user, entries).values() for result in results
        ],
        hard_rows_from=test and TestPace(key=test.key, day=test.day, speed=sum(aim[:2]) / 2),
        lifts=[
            UsualLift(
                key=f"lift:{key}", **lift._asdict(),
                agreed=usual.typed_numbers(user).get(f"lift:{key}", {}).get("day"),
            ) for key, lift in lifts.items()
        ],
        enough=usual.ENOUGH,
    )

@router.get("/usual", response_model=UsualRead)
def get_usual_numbers(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Usual paces, test results and weights, which the plan takes its targets from."""
    return read_usual_numbers(db, current_user)

@router.put("/usual", response_model=UsualRead)
def set_usual_number(
    data: UsualInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    key, value = data.key, None
    if key in usual.PACES:
        value = data.speed and {"speed": data.speed}
    elif key.startswith("lift:"):
        name = usual.exercise_key(data.exercise or key[5:])
        if not name:
            raise HTTPException(400, "Name the exercise")
        key = f"lift:{name}"
        value = data.weight_kg and data.reps and {
            "exercise": " ".join((data.exercise or name).split()),
            "weight_kg": data.weight_kg, "reps": data.reps,
        }
    else:
        raise HTTPException(400, "Unknown number")
    numbers = {k: v for k, v in usual.typed_numbers(current_user).items() if k != key}
    if value:
        numbers[key] = value
    if len(numbers) > 200:
        raise HTTPException(400, "That's too many exercises")
    current_user.usual_numbers = numbers or None
    db.commit()
    return read_usual_numbers(db, current_user)

@router.post("/tests", response_model=UsualRead)
def add_test(
    data: TestInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Keep a rowing test, and move the paces of hard rows to it."""
    if data.day > datetime.now(timezone.utc).date() + timedelta(days=1) or data.day.year < 2000:
        raise HTTPException(400, "Check the date")
    if usual.TESTS[data.key] / data.minutes >= usual.TOO_FAST:
        raise HTTPException(400, "That time looks too fast")
    if (data.key in usual.RESTS) != (data.rest_minutes is not None):
        raise HTTPException(400, "Only a test with several pieces has rest, and it needs it")
    same_day = next((
        t for t in current_user.rowing_tests if (t.key, t.day) == (data.key, data.day)
    ), None)
    if same_day:
        same_day.minutes, same_day.rest_minutes = data.minutes, data.rest_minutes
    elif len(current_user.rowing_tests) >= 1000:
        raise HTTPException(400, "That's too many tests")
    else:
        current_user.rowing_tests.append(RowingTest(**data.model_dump()))
    update_paces(db, current_user)
    db.commit()
    return read_usual_numbers(db, current_user)

@router.delete("/tests/{test_id}", response_model=UsualRead)
def delete_test(
    test_id: RowId,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    test = next((t for t in current_user.rowing_tests if t.id == test_id), None)
    if test is None:
        raise HTTPException(404, "Test not found")
    current_user.rowing_tests.remove(test)
    update_paces(db, current_user)
    db.commit()
    return read_usual_numbers(db, current_user)

@router.put("/email", response_model=AccountRead)
def change_email(
    data: EmailChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_password(current_user, data.current_password)

    taken = HTTPException(400, "Another account already uses that email")
    owner = find_by_email(db, data.email)
    if owner is not None and owner.id != current_user.id:
        raise taken

    current_user.email = data.email.lower()
    try:
        db.commit()
    except IntegrityError:
        # Someone else took the email between the check and the save.
        db.rollback()
        raise taken
    return current_user

@router.put("/password")
def change_password(
    data: PasswordChange,
    token: Optional[str] = Depends(session_cookie),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Set a new password, and log out every other device."""
    require_password(current_user, data.current_password)
    current_user.password_hash = hash_password(data.new_password)
    end_other_sessions(db, current_user, token)
    db.commit()
    return {"message": "Password changed"}

@router.post("/logout-others")
def log_out_other_devices(
    token: Optional[str] = Depends(session_cookie),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    ended = end_other_sessions(db, current_user, token)
    db.commit()
    return {"ended": ended}

@router.get("/export")
def export_data(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Everything the user has entered. Leaves out the password hash, logins
    and connection tokens, which would be dangerous in a downloaded file."""
    return {
        "exported_at": datetime.now(timezone.utc),
        "account": AccountRead.model_validate(current_user),
        "usual_numbers": usual.typed_numbers(current_user),
        "rowing_tests": [
            {"key": t.key, "day": t.day, "minutes": t.minutes, "rest_minutes": t.rest_minutes}
            for t in current_user.rowing_tests
        ],
        "workouts": [
            WorkoutRead.model_validate(workout)
            for workout in get_workouts(db=db, current_user=current_user)
        ],
        "goals": [
            GoalRead.model_validate(goal)
            for goal in get_goals(db=db, current_user=current_user)
        ],
        "team_sessions": [
            TeamSessionRead.model_validate(session)
            for session in db.query(TeamSession).filter(
                TeamSession.user_id == current_user.id
            ).order_by(TeamSession.session_date, TeamSession.id)
        ],
        "events": [
            EventRead.model_validate(event)
            for event in db.query(Event).filter(
                Event.user_id == current_user.id
            ).order_by(Event.event_date, Event.id)
        ],
        "planned_workouts": [
            PlannedWorkoutRead.model_validate(planned)
            for planned in db.query(PlannedWorkout).join(PlanWeek).filter(
                PlanWeek.user_id == current_user.id
            ).order_by(PlannedWorkout.planned_date, PlannedWorkout.id)
        ],
        "daily_checks": [
            CheckRead.model_validate(check)
            for check in db.query(DailyCheck).filter(
                DailyCheck.user_id == current_user.id
            ).order_by(DailyCheck.day)
        ],
        "pauses": [
            PauseRead.model_validate(pause)
            for pause in db.query(Pause).filter(
                Pause.user_id == current_user.id
            ).order_by(Pause.started, Pause.id)
        ],
        "week_reviews": [
            WeekReviewRead.model_validate(review)
            for review in db.query(WeekReview).filter(
                WeekReview.user_id == current_user.id
            ).order_by(WeekReview.week_start)
        ],
    }

@router.post("/delete")
def delete_account(
    data: PasswordConfirmation,
    response: Response,
    token: Optional[str] = Depends(session_cookie),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Delete the account and everything in it. This can't be undone."""
    require_password(current_user, data.current_password)
    user_id = current_user.id

    # Logins, app connections and the plan go with the user, by ON DELETE CASCADE.
    db.query(Workout).filter(Workout.user_id == user_id).delete()
    db.query(Goal).filter(Goal.user_id == user_id).delete()
    db.query(User).filter(User.id == user_id).delete()
    db.commit()

    end_session(db, token, response)
    return {"message": "Account deleted"}
