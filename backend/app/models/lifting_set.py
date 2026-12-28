from sqlalchemy import Column, Float, ForeignKey, Integer, String # type: ignore

from app.db.session import Base

class LiftingSet(Base):
    """One set of one exercise in a lifting workout."""
    __tablename__ = "lifting_sets"

    id = Column(Integer, primary_key=True)

    workout_id = Column(
        Integer,
        ForeignKey("workouts.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    # Order within the workout, from 0.
    position = Column(Integer, nullable=False)

    exercise = Column(String(80), nullable=False)

    reps = Column(Integer, nullable=False)

    # Always in kilograms. Null means body weight only.
    weight_kg = Column(Float, nullable=True)
