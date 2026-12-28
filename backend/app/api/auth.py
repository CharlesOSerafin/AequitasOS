from fastapi import APIRouter, Depends, HTTPException, Request, status # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.db.session import get_db
from app.models.user import User
from app.schemas.user import UserCreate, UserRead
from app.security.passwords import hash_password

from fastapi.security import OAuth2PasswordRequestForm # type: ignore
from app.security.passwords import burn_verify_time, verify_password
from app.security.jwt import create_access_token
from app.security.rate_limit import (
    client_ip,
    login_failure_limiter,
    login_ip_limiter,
    register_ip_limiter,
)

router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register_user(
    user_data: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    register_ip_limiter.check(client_ip(request))

    existing_user = db.query(User).filter(User.email == user_data.email).first()

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )

    new_user = User(
        email=user_data.email,
        password_hash=hash_password(user_data.password),
        first_name=user_data.first_name,
        last_name=user_data.last_name,
    )

    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    register_ip_limiter.hit(client_ip(request))

    return new_user

@router.post("/login")
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    email = form_data.username.strip().lower()

    login_ip_limiter.check_and_hit(client_ip(request))
    login_failure_limiter.check(email)

    user = db.query(User).filter(
        User.email == form_data.username
    ).first()

    if user is None:
        burn_verify_time(form_data.password)
        login_failure_limiter.hit(email)
        raise HTTPException(
            status_code=400,
            detail="Invalid credentials"
        )

    if not verify_password(
        form_data.password,
        user.password_hash
    ) or not user.is_active:
        login_failure_limiter.hit(email)
        raise HTTPException(
            status_code=400,
            detail="Invalid credentials"
        )

    login_failure_limiter.reset(email)

    access_token = create_access_token(
        data={"sub": user.email}
    )

    return {
        "access_token": access_token,
        "token_type": "bearer"
    }