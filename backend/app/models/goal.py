from datetime import datetime, timezone

from sqlalchemy import Column, Integer, String, Float, Date, DateTime, ForeignKey # type: ignore
from sqlalchemy.sql import func # type: ignore
from sqlalchemy.orm import relationship # type: ignore

from app.db.session import Base

class Goal(Base):
    __tablename__ = "goals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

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

    # Auto tracking counts workouts dated on or after this day.
    # Falls back to the day the goal was created.
    start_date = Column(Date, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now()
    )

    user = relationship("User")
