from typing import Literal, Optional
from datetime import date, datetime
from pydantic import BaseModel, Field, field_validator, model_validator # type: ignore

GoalType = Literal["distance", "time", "load", "strength"]
Tracking = Literal["manual", "auto"]

# Goal types whose progress can be calculated from logged workouts,
# and the unit that calculation produces.
AUTO_TRACK_UNITS = {
    "distance": "meters",
    "time": "minutes",
    "load": "load",
}


# Keeps every total within what the database and JSON can hold.
MAX_VALUE = 1_000_000_000


def _strip(value):
    return value.strip() if isinstance(value, str) else value


class GoalCreate(BaseModel):
    goal_type: GoalType
    title: str = Field(min_length=1, max_length=255)
    target_value: float = Field(gt=0, le=MAX_VALUE)
    current_value: float = Field(default=0, ge=0, le=MAX_VALUE)
    unit: str = Field(default="", max_length=50)
    tracking: Tracking = "manual"
    workout_type: Optional[str] = Field(default=None, max_length=50)
    start_date: Optional[date] = None

    _strip_text = field_validator("title", "unit", "workout_type", mode="before")(_strip)

    @model_validator(mode="after")
    def check_tracking(self):
        if self.tracking == "auto":
            if self.goal_type not in AUTO_TRACK_UNITS:
                raise ValueError(
                    f"{self.goal_type} goals can't be tracked from workouts"
                )
            self.unit = AUTO_TRACK_UNITS[self.goal_type]
            self.current_value = 0
        elif not self.unit:
            raise ValueError("unit is required")

        if not self.title:
            raise ValueError("title is required")

        if self.workout_type == "":
            self.workout_type = None

        return self


class GoalUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    target_value: Optional[float] = Field(default=None, gt=0, le=MAX_VALUE)
    current_value: Optional[float] = Field(default=None, ge=0, le=MAX_VALUE)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=50)
    workout_type: Optional[str] = Field(default=None, max_length=50)
    start_date: Optional[date] = None

    _strip_text = field_validator("title", "unit", "workout_type", mode="before")(_strip)


class GoalRead(BaseModel):
    id: int
    goal_type: str
    title: str
    target_value: float
    current_value: float
    unit: str
    tracking: str
    workout_type: Optional[str] = None
    start_date: Optional[date] = None
    created_at: datetime

    class Config:
        from_attributes = True
