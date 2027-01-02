"""What the user says about a day, and what they've stopped for now."""
from sqlalchemy import Boolean, Column, Date, Float, ForeignKey, Integer, String # type: ignore
from sqlalchemy.sql import false # type: ignore

from app.db.session import Base


class DailyCheck(Base):
    __tablename__ = "daily_checks"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day = Column(Date, primary_key=True)
    # good, ok or rough. Null when only `settled` was set.
    feel = Column(String(10), nullable=True)
    # The user turned down what the app offered to change that day.
    settled = Column(Boolean, nullable=False, server_default=false())


class Pause(Base):
    """Training stopped for pain or illness, until the user says it's over. Days
    off that the user only told about afterwards are saved as one that's over."""
    __tablename__ = "pauses"

    id = Column(Integer, primary_key=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # pain, illness or away.
    reason = Column(String(10), nullable=False)
    # Null for all training.
    sport = Column(String(50), nullable=True)
    started = Column(Date, nullable=False)
    ended = Column(Date, nullable=True)


class WeekReview(Base):
    """A look back at a week that the user has answered."""
    __tablename__ = "week_reviews"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    # A Monday.
    week_start = Column(Date, primary_key=True)
    # See app/review.py.
    reason = Column(String(10), nullable=False)
    # The hours of a usual week. The same if nothing changed.
    hours_before = Column(Float, nullable=False)
    hours_after = Column(Float, nullable=False)
