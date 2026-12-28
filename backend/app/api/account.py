"""The signed-in user's own account."""
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response # type: ignore
from sqlalchemy.exc import IntegrityError # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.api.auth import find_by_email
from app.api.goals import get_goals
from app.api.workouts import get_workouts
from app.db.session import get_db
from app.effort import PROFILE_FIELDS, heart_rates, refresh_estimates
from app.models.goal import Goal
from app.models.user import User
from app.models.workout import Workout
from app.schemas.goal import GoalRead
from app.schemas.user import (
    AccountRead,
    EmailChange,
    HeartRatesRead,
    PasswordChange,
    PasswordConfirmation,
    AccountUpdate,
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
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(current_user, field, value)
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
        "workouts": [
            WorkoutRead.model_validate(workout)
            for workout in get_workouts(db=db, current_user=current_user)
        ],
        "goals": [
            GoalRead.model_validate(goal)
            for goal in get_goals(db=db, current_user=current_user)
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

    # Logins and app connections go with the user, by ON DELETE CASCADE.
    db.query(Workout).filter(Workout.user_id == user_id).delete()
    db.query(Goal).filter(Goal.user_id == user_id).delete()
    db.query(User).filter(User.id == user_id).delete()
    db.commit()

    end_session(db, token, response)
    return {"message": "Account deleted"}
