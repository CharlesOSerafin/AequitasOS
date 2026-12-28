from sqlalchemy import Column, Float, Integer, String, DateTime, Boolean # type: ignore
from sqlalchemy.sql import func # type: ignore
from app.db.session import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    first_name = Column(String(100), nullable=True)
    last_name = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Only change how numbers are shown. Distances are always saved in meters.
    distance_unit = Column(String(10), nullable=False, server_default="km")
    weight_unit = Column(String(10), nullable=False, server_default="kg")
    rowing_display = Column(String(10), nullable=False, server_default="pace")
    running_display = Column(String(10), nullable=False, server_default="pace")
    week_start = Column(String(10), nullable=False, server_default="monday")

    # Used to estimate the RPE of workouts without one. Nothing is estimated
    # until all four are set.
    birth_year = Column(Integer, nullable=True)
    sex = Column(String(10), nullable=True)
    weight_kg = Column(Float, nullable=True)
    fitness_level = Column(String(10), nullable=True)

    # Optional, and make the estimates better. What the user typed wins over
    # what Garmin says.
    max_heart_rate = Column(Float, nullable=True)
    resting_heart_rate = Column(Float, nullable=True)
    garmin_resting_heart_rate = Column(Float, nullable=True)
