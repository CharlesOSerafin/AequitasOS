from typing import Optional

from fastapi import Depends, HTTPException, status # type: ignore
from fastapi.security import APIKeyCookie # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.db.session import get_db
from app.models.user import User
from app.security.sessions import COOKIE_NAME, find_user

session_cookie = APIKeyCookie(name=COOKIE_NAME, auto_error=False)

def get_current_user(
    token: Optional[str] = Depends(session_cookie),
    db: Session = Depends(get_db)
) -> User:
    user = find_user(db, token) if token else None

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not logged in",
        )

    return user
