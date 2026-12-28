from typing import Optional
from datetime import datetime
from pydantic import BaseModel, Field, field_validator # type: ignore

class WorkoutCreate(BaseModel):
    workout_type: str = Field(min_length=1, max_length=50)
    duration_minutes: float = Field(gt=0, le=24 * 60)
    distance_meters: Optional[float] = Field(default=None, ge=0)
    intensity_rpe: Optional[float] = Field(default=None, ge=1, le=10)
    notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("workout_type", mode="before")
    @classmethod
    def strip_type(cls, value):
        return value.strip().lower() if isinstance(value, str) else value

class WorkoutRead(BaseModel):
    id: int
    workout_type: str
    duration_minutes: float
    distance_meters: Optional[float]
    intensity_rpe: Optional[float]
    notes: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True
