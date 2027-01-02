"""The weekly plan: team practices the user types in, and workouts the app
proposes around them. See app/plan.py."""
from sqlalchemy import ( # type: ignore
    Boolean, Column, Date, DateTime, Float, ForeignKey, Index, Integer, JSON, String,
    UniqueConstraint,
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
    # "06:00", where the user is. Null if it isn't known.
    start_time = Column(String(5), nullable=True)
    # Set by the user for themselves, and not by the team.
    is_own = Column(Boolean, nullable=False, server_default=false())


class Event(Base):
    """A race, or anything else on a date that's worth training for."""
    __tablename__ = "events"
    __table_args__ = (Index("ix_events_user_id_event_date", "user_id", "event_date"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    event_date = Column(Date, nullable=False)
    title = Column(String(100), nullable=False)
    sport = Column(String(50), nullable=False)
    distance_meters = Column(Float, nullable=True)
    # The time the user hopes for.
    target_minutes = Column(Float, nullable=True)
    # main, secondary or fun. Only the first two change the days around them.
    priority = Column(String(10), nullable=False)


class PlanWeek(Base):
    """A week the user asked the app to plan. It stays as it is until they ask again."""
    __tablename__ = "plan_weeks"
    __table_args__ = (UniqueConstraint("user_id", "week_start"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    # Always a Monday.
    week_start = Column(Date, nullable=False)
    # The first day it was planned for, which is later than Monday when the week
    # had already started. Null in weeks from before this was kept.
    planned_from = Column(Date, nullable=True)
    kind = Column(String(10), nullable=False)
    # The week's load next to a normal week.
    share = Column(Float, nullable=False)
    focus = Column(String(20), nullable=True)
    # Why it holds less than the pattern asks for, if it does.
    note = Column(String(300), nullable=True)
    # What the team practices added up to. If that changes, the plan is out of date.
    team_minutes = Column(Float, nullable=False)
    team_load = Column(Float, nullable=False)
    # The same for events: a hash of the ones that shaped this week.
    events_key = Column(String(64), nullable=True)
    # What its lifts are for: build, strength or power. See app/lifting.py.
    lift_stage = Column(String(10), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    workouts = relationship(
        "PlannedWorkout",
        order_by="[PlannedWorkout.planned_date, PlannedWorkout.id]",
        back_populates="week",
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
    # When the user wants to do it, like "16:30".
    start_time = Column(String(5), nullable=True)
    workout_type = Column(String(50), nullable=False)
    # Which kind of session it is. See SLOTS in app/plan.py.
    slot = Column(String(20), nullable=False)
    minutes = Column(Float, nullable=False)
    distance_meters = Column(Float, nullable=True)
    rpe = Column(Float, nullable=False)
    # Only when it differs from what every session of this kind says.
    detail = Column(String(300), nullable=True)
    # What the target RPE should look like, in meters per minute and beats per
    # minute. For intervals, the speed is for the hard parts.
    speed_low = Column(Float, nullable=True)
    speed_high = Column(Float, nullable=True)
    heart_rate_low = Column(Float, nullable=True)
    heart_rate_high = Column(Float, nullable=True)
    # Only for a row the user wrote. The app's own have the one of their slot.
    stroke_rate = Column(Float, nullable=True)
    # Only for a workout the user wrote: its name, and the sets of a lift in
    # the same shape as logged ones.
    title = Column(String(100), nullable=True)
    sets = Column(JSON(none_as_null=True), nullable=True)
    # What the app first suggested, once the user has changed it. It has the
    # fields in CONTENT in app/plan.py.
    original = Column(JSON(none_as_null=True), nullable=True)

    week = relationship("PlanWeek", back_populates="workouts")
