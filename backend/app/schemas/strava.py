from datetime import date
from typing import Dict, List, Literal, Optional
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, field_validator # type: ignore


class StravaFile(BaseModel):
    # The text of activities.csv, which is about 1 MB for 1,500 activities.
    activities_csv: str = Field(min_length=1, max_length=20_000_000)
    # The user's own, such as "America/New_York". Strava's dates are in UTC.
    time_zone: str = Field(min_length=1, max_length=100)

    @field_validator("time_zone")
    @classmethod
    def check_zone(cls, value):
        try:
            ZoneInfo(value)
        except (KeyError, ValueError, OSError):
            raise ValueError("isn't a known time zone")
        return value


class StravaImport(StravaFile):
    # The activities to add. Any that turn out to be here already are skipped.
    activity_ids: List[int] = Field(max_length=100_000)


class OtherWorkout(BaseModel):
    workout_date: date
    duration_minutes: float
    distance_meters: Optional[float]

    class Config:
        from_attributes = True


class StravaItem(BaseModel):
    activity_id: int
    status: Literal["new", "here", "unclear"]
    # Why it's unclear.
    reasons: List[Literal["same_day", "next_day", "repeated", "too_fast"]]
    name: str
    workout_type: str
    workout_date: date
    duration_minutes: float
    distance_meters: Optional[float]
    # The workout it is, or might be.
    workout: Optional[OtherWorkout]


class StravaReview(BaseModel):
    items: List[StravaItem]
    # How many there are of each type the app doesn't log.
    left_out: Dict[str, int]
    # How many had no usable time or date.
    unreadable: int


class StravaImported(BaseModel):
    added: int
