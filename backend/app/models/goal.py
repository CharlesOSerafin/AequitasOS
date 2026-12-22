from datetime import datetime, timezone

from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey # type: ignore
from sqlalchemy.sql import func # type: ignore
from sqlalchemy.orm import relationship # type: ignore

from app.db.session import Base

class Goal(Base):
    __tablename__ = "goals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    goal_type = Column(String(50), nullable=False)
    title = Column(String(255), nullable=False)

    target_value = Column(Float, nullable=False)
    current_value = Column(Float, default=0)

    unit = Column(String(50), nullable=False)

    # "manual": current_value is entered by the user.
    # "auto": current_value is calculated from the user's workouts.
    tracking = Column(String(10), nullable=False, server_default="manual")

    # Optional filter for auto tracking, e.g. only count "rowing" workouts.
    workout_type = Column(String(50), nullable=True)

    # Auto tracking counts workouts from this date. Falls back to created_at.
    start_date = Column(DateTime(timezone=True), nullable=True)

    # Set in Python as well as in the database so every backend stores the
    # same microsecond precision. Goal progress compares these timestamps.
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now()
    )

    user = relationship("User")
