from typing import Optional
from datetime import date, datetime, timedelta, timezone
from pydantic import BaseModel, Field, field_validator # type: ignore

class WorkoutCreate(BaseModel):
    workout_type: str = Field(min_length=1, max_length=50)
    duration_minutes: float = Field(gt=0, le=24 * 60)
    distance_meters: Optional[float] = Field(default=None, ge=0, le=10_000_000)
    intensity_rpe: Optional[float] = Field(default=None, ge=1, le=10)
    notes: Optional[str] = Field(default=None, max_length=1000)
    # Left out: a new workout gets today's date, an edited one keeps its date.
    workout_date: Optional[date] = None
    # Only used when creating. Applies to rowing workouts with a distance.
    send_to_concept2: bool = False

    @field_validator("workout_type", mode="before")
    @classmethod
    def strip_type(cls, value):
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("workout_date")
    @classmethod
    def check_date(cls, value):
        if value is None:
            return value
        # Allow one day ahead of UTC, for users east of it.
        if value > datetime.now(timezone.utc).date() + timedelta(days=1):
            raise ValueError("can't be in the future")
        if value.year < 1970:
            raise ValueError("is too far in the past")
        return value

class WorkoutRead(BaseModel):
    id: int
    workout_type: str
    duration_minutes: float
    distance_meters: Optional[float]
    intensity_rpe: Optional[float]
    estimated_rpe: Optional[float]
    notes: Optional[str]
    workout_date: date
    concept2_status: Optional[str]
    garmin_status: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True
