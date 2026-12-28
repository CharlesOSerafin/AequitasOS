from sqlalchemy import ( # type: ignore
    BigInteger,
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    false,
)

from app.db.session import Base

class Concept2Connection(Base):
    """A user's link to their Concept2 Logbook."""
    __tablename__ = "concept2_connections"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        autoincrement=False
    )

    # Gives access to the user's Logbook. Never return it from the API.
    token = Column(String(4000), nullable=False)

    # Rows from before this day are left alone.
    start_date = Column(Date, nullable=False)

    # "H" or "L". Concept2 requires it on every row it receives, so rows are
    # only sent once it's set.
    weight_class = Column(String(1), nullable=True)

    last_synced_at = Column(DateTime(timezone=True), nullable=True)

    # Why the last sync failed, or null if it worked.
    last_error = Column(String(500), nullable=True)


class Concept2Result(Base):
    """A Concept2 result the app has already dealt with, in either direction.

    The record outlives its workout, so a row deleted here doesn't come back.
    """
    __tablename__ = "concept2_results"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        autoincrement=False
    )
    result_id = Column(BigInteger, primary_key=True, autoincrement=False)
    workout_id = Column(
        Integer,
        ForeignKey("workouts.id", ondelete="SET NULL"),
        nullable=True,
        index=True
    )

    # When the row ended, by the monitor's clock. Null if that isn't known.
    ended_at = Column(DateTime, nullable=True)

    average_heart_rate = Column(Float, nullable=True)
    max_heart_rate = Column(Float, nullable=True)

    # Whether it had rest between pieces. Its time and distance leave out rest.
    is_interval = Column(Boolean, nullable=False, default=False, server_default=false())
