from sqlalchemy import Column, Date, Float, ForeignKey, Integer, String, UniqueConstraint # type: ignore

from app.db.session import Base


class RowingTest(Base):
    """A test on the rowing machine that the user typed in. Ones that were
    logged as a workout are found there instead. See app/usual.py."""
    __tablename__ = "rowing_tests"
    # A second one on the same day replaces the first.
    __table_args__ = (UniqueConstraint("user_id", "key", "day"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    # One of TESTS in app/usual.py.
    key = Column(String(20), nullable=False)
    day = Column(Date, nullable=False)
    # Only the rowing, and all of the rest between pieces.
    minutes = Column(Float, nullable=False)
    rest_minutes = Column(Float, nullable=True)
