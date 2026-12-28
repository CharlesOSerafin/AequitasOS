from sqlalchemy import ( # type: ignore
    BigInteger,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
)

from app.db.session import Base

class StravaActivity(Base):
    """A Strava activity the user has imported from their downloaded file.

    The record outlives its workout, so one deleted here doesn't come back
    when the same file is imported again.
    """
    __tablename__ = "strava_activities"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        autoincrement=False
    )
    activity_id = Column(BigInteger, primary_key=True, autoincrement=False)
    # Two activities can be the same workout, such as one from a watch and one
    # from the rowing machine.
    workout_id = Column(
        Integer,
        ForeignKey("workouts.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    # When it happened, by the user's local clock. Null if it was typed into
    # Strava by hand, because then the time of day is often a guess.
    started_at = Column(DateTime, nullable=True)
    ended_at = Column(DateTime, nullable=True)

    # What Strava had, to tell whether the user has edited the workout.
    duration_minutes = Column(Float, nullable=False)
    distance_meters = Column(Float, nullable=True)

    average_heart_rate = Column(Float, nullable=True)
    max_heart_rate = Column(Float, nullable=True)
