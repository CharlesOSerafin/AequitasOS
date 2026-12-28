from datetime import datetime, timezone

from sqlalchemy import ( # type: ignore
    Column,
    Integer,
    String,
    Float,
    Date,
    DateTime,
    ForeignKey,
    Index,
)
from sqlalchemy.sql import func # type: ignore
from sqlalchemy.orm import relationship # type: ignore

from app.db.session import Base
from app.models.lifting_set import LiftingSet

class Workout(Base):
    __tablename__ = "workouts"
    __table_args__ = (
        Index("ix_workouts_user_id_workout_date", "user_id", "workout_date"),
    )

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=False
    )

    workout_type = Column(String(50), nullable=False)

    duration_minutes = Column(Float, nullable=False)

    distance_meters = Column(Float, nullable=True)

    # What the user typed. The app never fills this in.
    intensity_rpe = Column(Float, nullable=True)

    # The app's guess, only for workouts without an RPE. See app/effort.py.
    estimated_rpe = Column(Float, nullable=True)

    # What the estimate rests on: pace, heart_rate, pace_heart_rate, sets, or
    # usual for no more than the type of workout.
    estimated_from = Column(String(20), nullable=True)

    # How the workout felt next to the estimate, if the user said: easier,
    # right or harder. Moves the estimate by ANSWER_STEP.
    estimate_answer = Column(String(10), nullable=True)

    notes = Column(String(1000), nullable=True)

    # The day the workout happened, in the user's own time zone.
    workout_date = Column(
        Date,
        nullable=False,
        default=lambda: datetime.now(timezone.utc).date()
    )

    # How this workout relates to the user's Concept2 Logbook. Null if it doesn't.
    # imported: came from there. matched: logged by hand, and also there.
    # queued: waiting to be sent. sent: sent there. refused: not accepted.
    concept2_status = Column(String(10), nullable=True)

    # imported: came from Garmin. matched: was already here, and also in Garmin.
    garmin_status = Column(String(10), nullable=True)

    # imported: came from a Strava file. matched: was already here, and also in it.
    strava_status = Column(String(10), nullable=True)

    # When the entry was saved. Use workout_date for anything about training.
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now()
    )

    user = relationship("User")

    # Only lifting workouts have any.
    sets = relationship(
        LiftingSet, order_by=LiftingSet.position, cascade="all, delete-orphan"
    )
