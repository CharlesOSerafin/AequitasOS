from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status # type: ignore
from fastapi.security import OAuth2PasswordRequestForm # type: ignore
from sqlalchemy import func # type: ignore
from sqlalchemy.exc import IntegrityError # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.db.session import get_db
from app.models.user import User
from app.schemas.user import UserCreate, UserRead
from app.security.dependencies import session_cookie
from app.security.passwords import burn_verify_time, hash_password, verify_password
from app.security.rate_limit import (
    client_ip,
    login_failure_limiter,
    login_ip_limiter,
    register_ip_limiter,
)
from app.security.sessions import end_session, start_session

router = APIRouter(prefix="/auth", tags=["auth"])


def find_by_email(db: Session, email: str) -> Optional[User]:
    """Find an account, ignoring capital letters in the email.

    Older accounts could differ only by capitals, so an exact match wins.
    """
    return db.query(User).filter(
        func.lower(User.email) == email.lower()
    ).order_by(User.email != email, User.id).first()


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register_user(
    user_data: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    register_ip_limiter.check(client_ip(request))

    already_registered = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Email already registered"
    )

    if find_by_email(db, user_data.email):
        raise already_registered

    new_user = User(
        email=user_data.email.lower(),
        password_hash=hash_password(user_data.password),
        first_name=user_data.first_name,
        last_name=user_data.last_name,
    )

    db.add(new_user)
    try:
        db.commit()
    except IntegrityError:
        # The same email registered between the check and the save.
        db.rollback()
        raise already_registered
    db.refresh(new_user)

    register_ip_limiter.hit(client_ip(request))

    return new_user

@router.post("/login")
def login(
    request: Request,
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    email = form_data.username.strip()
    account = email.lower()

    login_ip_limiter.check_and_hit(client_ip(request))
    login_failure_limiter.check(account)

    user = find_by_email(db, email)

    if user is None:
        burn_verify_time(form_data.password)
        valid = False
    else:
        valid = verify_password(form_data.password, user.password_hash) and user.is_active

    if not valid:
        login_failure_limiter.hit(account)
        raise HTTPException(
            status_code=400,
            detail="Invalid credentials"
        )

    login_failure_limiter.reset(account)
    start_session(db, user, response)

    return {"message": "Logged in"}

@router.post("/logout")
def logout(
    response: Response,
    token: Optional[str] = Depends(session_cookie),
    db: Session = Depends(get_db),
):
    end_session(db, token, response)

    return {"message": "Logged out"}
