"""The weekly plan: team practices the user types in, and workouts the app
proposes around them. See app/plan.py."""
from sqlalchemy import ( # type: ignore
    Boolean, Column, Date, DateTime, Float, ForeignKey, Index, Integer, String, UniqueConstraint,
)
from sqlalchemy.orm import relationship # type: ignore
from sqlalchemy.sql import false, func # type: ignore

from app.db.session import Base


class TeamSession(Base):
    """A practice or workout that's already decided. The app plans around it and
    never moves it."""
    __tablename__ = "team_sessions"
    __table_args__ = (Index("ix_team_sessions_user_id_session_date", "user_id", "session_date"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    session_date = Column(Date, nullable=False)
    # A type of workout, or "off" for a day the team rests.
    workout_type = Column(String(50), nullable=False)
    title = Column(String(100), nullable=True)
    # Null when the schedule doesn't say.
    minutes = Column(Float, nullable=True)
    rpe = Column(Float, nullable=True)
    # Set by the user for themselves, and not by the team.
    is_own = Column(Boolean, nullable=False, server_default=false())


class PlanWeek(Base):
    """A week the user asked the app to plan. It stays as it is until they ask again."""
    __tablename__ = "plan_weeks"
    __table_args__ = (UniqueConstraint("user_id", "week_start"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    # Always a Monday.
    week_start = Column(Date, nullable=False)
    kind = Column(String(10), nullable=False)
    # The week's load next to a normal week.
    share = Column(Float, nullable=False)
    focus = Column(String(20), nullable=True)
    # Why it holds less than the pattern asks for, if it does.
    note = Column(String(300), nullable=True)
    # What the team practices added up to. If that changes, the plan is out of date.
    team_minutes = Column(Float, nullable=False)
    team_load = Column(Float, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    workouts = relationship(
        "PlannedWorkout",
        order_by="[PlannedWorkout.planned_date, PlannedWorkout.id]",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PlannedWorkout(Base):
    __tablename__ = "planned_workouts"

    id = Column(Integer, primary_key=True)
    week_id = Column(
        Integer, ForeignKey("plan_weeks.id", ondelete="CASCADE"), nullable=False, index=True
    )
    planned_date = Column(Date, nullable=False)
    workout_type = Column(String(50), nullable=False)
    # Which kind of session it is. See SLOTS in app/plan.py.
    slot = Column(String(20), nullable=False)
    minutes = Column(Float, nullable=False)
    distance_meters = Column(Float, nullable=True)
    rpe = Column(Float, nullable=False)
    # What the target RPE should look like, in meters per minute and beats per
    # minute. For intervals, the speed is for the hard parts.
    speed_low = Column(Float, nullable=True)
    speed_high = Column(Float, nullable=True)
    heart_rate_low = Column(Float, nullable=True)
    heart_rate_high = Column(Float, nullable=True)
