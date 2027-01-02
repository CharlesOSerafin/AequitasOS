from sqlalchemy import Column, Date, Float, JSON, Integer, String, DateTime, Boolean # type: ignore
from sqlalchemy.orm import relationship # type: ignore
from sqlalchemy.sql import false, func # type: ignore
from app.db.session import Base
from app.models.rowing_test import RowingTest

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
    rowing_unit = Column(String(10), nullable=False, server_default="m")
    running_unit = Column(String(10), nullable=False, server_default="mi")
    biking_unit = Column(String(10), nullable=False, server_default="mi")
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

    # Usual paces and weights the user typed. See app/usual.py.
    usual_numbers = Column(JSON(none_as_null=True), nullable=True)

    # What the weekly plan starts from. Nothing is planned until the first and
    # the last are set. Hours include team practices.
    weekly_hours = Column(Float, nullable=True)
    max_weekly_hours = Column(Float, nullable=True)
    easy_row_meters = Column(Float, nullable=True)
    # Weekdays the app may use, 0 for Monday. Null means every day.
    free_days = Column(JSON(none_as_null=True), nullable=True)
    # The Monday the four week pattern counts from.
    plan_start = Column(Date, nullable=True)
    # Whether the two weeks before that ease back in after a break.
    plan_eases_in = Column(Boolean, nullable=False, server_default=false())

    rowing_tests = relationship(
        RowingTest, order_by=RowingTest.day, cascade="all, delete-orphan", passive_deletes=True
    )
