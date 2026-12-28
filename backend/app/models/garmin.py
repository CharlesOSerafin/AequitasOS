from sqlalchemy import ( # type: ignore
    BigInteger,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
)

from app.db.session import Base

class GarminConnection(Base):
    """A user's link to their own Garmin Connect account."""
    __tablename__ = "garmin_connections"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        autoincrement=False
    )

    # Gives read access to the user's Garmin data. Never return it from the API.
    api_key = Column(String(4000), nullable=False)

    # Activities from before this day are left alone.
    start_date = Column(Date, nullable=False)

    last_synced_at = Column(DateTime(timezone=True), nullable=True)

    # Why the last sync failed, or null if it worked.
    last_error = Column(String(500), nullable=True)


class GarminActivity(Base):
    """A Garmin activity the app has already dealt with.

    The record outlives its workout, so one deleted here doesn't come back.
    """
    __tablename__ = "garmin_activities"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        autoincrement=False
    )
    activity_id = Column(BigInteger, primary_key=True, autoincrement=False)
    workout_id = Column(
        Integer,
        ForeignKey("workouts.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    # When it happened, by the watch's local clock. Used to tell whether a
    # Concept2 row was part of it.
    started_at = Column(DateTime, nullable=False)
    ended_at = Column(DateTime, nullable=False)

    # What Garmin reported, to tell whether the user has edited the workout.
    duration_minutes = Column(Float, nullable=False)
    distance_meters = Column(Float, nullable=True)

    average_heart_rate = Column(Float, nullable=True)
    max_heart_rate = Column(Float, nullable=True)
