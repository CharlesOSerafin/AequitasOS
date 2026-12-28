from sqlalchemy import Column, DateTime, ForeignKey, Integer, String # type: ignore
from sqlalchemy.sql import func # type: ignore

from app.db.session import Base

class LoginSession(Base):
    __tablename__ = "login_sessions"

    # SHA-256 of the token in the browser's cookie. The token itself is never
    # stored, so a copy of the database can't be used to log in.
    token_hash = Column(String(64), primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    expires_at = Column(DateTime(timezone=True), nullable=False)
