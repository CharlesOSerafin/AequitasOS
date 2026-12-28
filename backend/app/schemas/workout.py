from typing import List, Literal, Optional
from datetime import date, datetime, timedelta, timezone
from pydantic import BaseModel, Field, field_validator, model_validator # type: ignore

# These can't be saved by hand without a distance. Synced and imported ones
# can arrive without it, and need one the next time they're edited.
DISTANCE_TYPES = {"rowing", "running", "biking"}

class SetInput(BaseModel):
    exercise: str = Field(min_length=1, max_length=80)
    reps: int = Field(ge=1, le=1000)
    # Left out for body weight only.
    weight_kg: Optional[float] = Field(default=None, gt=0, le=2000)

    @field_validator("exercise", mode="before")
    @classmethod
    def tidy_exercise(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value

class SetRead(BaseModel):
    exercise: str
    reps: int
    weight_kg: Optional[float]

    class Config:
        from_attributes = True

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
    # In the order they were done. Left out: an edited workout keeps its sets.
    sets: Optional[List[SetInput]] = Field(default=None, max_length=200)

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

    @model_validator(mode="after")
    def distance_is_required(self):
        if self.workout_type in DISTANCE_TYPES and not self.distance_meters:
            raise ValueError(f"Enter a distance for {self.workout_type}")
        return self

    @model_validator(mode="after")
    def only_lifting_has_sets(self):
        if self.sets and self.workout_type != "lifting":
            raise ValueError("Only lifting workouts can have sets")
        return self

class EstimateAnswer(BaseModel):
    # How the workout felt next to its estimate. Null takes the answer back.
    answer: Optional[Literal["easier", "right", "harder"]]

class WorkoutRead(BaseModel):
    id: int
    workout_type: str
    duration_minutes: float
    distance_meters: Optional[float]
    intensity_rpe: Optional[float]
    estimated_rpe: Optional[float]
    estimated_from: Optional[str]
    estimate_answer: Optional[str]
    notes: Optional[str]
    workout_date: date
    concept2_status: Optional[str]
    garmin_status: Optional[str]
    strava_status: Optional[str]
    created_at: datetime
    sets: List[SetRead]

    class Config:
        from_attributes = True
