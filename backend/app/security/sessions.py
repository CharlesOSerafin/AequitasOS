"""Login sessions.

Logging in creates a random token. The browser keeps it in an HttpOnly
cookie, which page scripts can't read, and the database keeps only its hash.
Logging out deletes the row, so a copied cookie stops working immediately.
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Response # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.core.config import COOKIE_SECURE, SESSION_DAYS
from app.models.login_session import LoginSession
from app.models.user import User

COOKIE_NAME = "aequitas_session"


def _hash(token: str) -> str:
    # The token is 256 random bits, so it can't be guessed from a fast hash
    # the way a password could.
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(db: Session, user: User, response: Response) -> None:
    now = datetime.now(timezone.utc)
    lifetime = timedelta(days=SESSION_DAYS)
    token = secrets.token_urlsafe(32)

    db.query(LoginSession).filter(LoginSession.expires_at <= now).delete()
    db.add(
        LoginSession(
            token_hash=_hash(token), user_id=user.id, expires_at=now + lifetime
        )
    )
    db.commit()

    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
    )


def find_user(db: Session, token: str) -> Optional[User]:
    return (
        db.query(User)
        .join(LoginSession, LoginSession.user_id == User.id)
        .filter(
            LoginSession.token_hash == _hash(token),
            LoginSession.expires_at > datetime.now(timezone.utc),
            User.is_active,
        )
        .first()
    )


def end_session(db: Session, token: Optional[str], response: Response) -> None:
    if token:
        db.query(LoginSession).filter(LoginSession.token_hash == _hash(token)).delete()
        db.commit()

    response.delete_cookie(
        COOKIE_NAME, httponly=True, samesite="lax", secure=COOKIE_SECURE
    )


def end_other_sessions(db: Session, user: User, token: Optional[str]) -> int:
    """Log the user out everywhere except here. The caller commits."""
    return (
        db.query(LoginSession)
        .filter(
            LoginSession.user_id == user.id,
            LoginSession.token_hash != _hash(token or ""),
        )
        .delete()
    )
