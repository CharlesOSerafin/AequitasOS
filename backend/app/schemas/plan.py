from datetime import date
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator # type: ignore

Sport = Literal["rowing", "running", "biking"]


class TeamSessionBase(BaseModel):
    session_date: date
    workout_type: Literal["rowing", "running", "biking", "lifting", "recovery", "off"]
    title: Optional[str] = Field(default=None, max_length=100)
    # Left out when the schedule doesn't say.
    minutes: Optional[float] = Field(default=None, gt=0, le=24 * 60)
    rpe: Optional[float] = Field(default=None, ge=1, le=10)
    # Set by the user for themselves, and not by the team.
    is_own: bool = False

    @field_validator("title", mode="before")
    @classmethod
    def tidy_title(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value

    @field_validator("session_date")
    @classmethod
    def check_date(cls, value):
        if not 2000 <= value.year <= 2100:
            raise ValueError("is too far away")
        return value


class TeamSessionCreate(TeamSessionBase):
    # How many weeks in a row it happens.
    weeks: int = Field(default=1, ge=1, le=26)


class TeamSchedule(BaseModel):
    sessions: List[TeamSessionBase] = Field(min_length=1, max_length=200)


class TeamSessionRead(BaseModel):
    id: int
    session_date: date
    workout_type: str
    title: Optional[str]
    minutes: Optional[float]
    rpe: Optional[float]
    is_own: bool
    # The logged workout that did it.
    workout_id: Optional[int] = None

    class Config:
        from_attributes = True


class EventInput(BaseModel):
    event_date: date
    title: str = Field(min_length=1, max_length=100)
    sport: Sport
    distance_meters: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    target_minutes: Optional[float] = Field(default=None, gt=0, le=24 * 60)
    priority: Literal["main", "secondary", "fun"] = "main"

    @field_validator("title", mode="before")
    @classmethod
    def tidy_title(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("event_date")
    @classmethod
    def check_date(cls, value):
        if not 2000 <= value.year <= 2100:
            raise ValueError("is too far away")
        return value


class EventRead(BaseModel):
    id: int
    event_date: date
    title: str
    sport: str
    distance_meters: Optional[float]
    target_minutes: Optional[float]
    priority: str
    # What the user's bests suggest today.
    predicted_minutes: Optional[float] = None
    # The logged workout that did it. Only filled in for a week.
    workout_id: Optional[int] = None

    class Config:
        from_attributes = True


class PlannedWorkoutRead(BaseModel):
    id: int
    planned_date: date
    workout_type: str
    slot: str
    title: str = ""
    detail: Optional[str] = None
    why: str = ""
    source: str = ""
    minutes: float
    distance_meters: Optional[float]
    rpe: float
    speed_low: Optional[float]
    speed_high: Optional[float]
    heart_rate_low: Optional[float]
    heart_rate_high: Optional[float]
    workout_id: Optional[int] = None

    class Config:
        from_attributes = True


class PlannedWorkoutUpdate(BaseModel):
    """Fields left out stay as they are."""
    planned_date: Optional[date] = None
    workout_type: Optional[Sport] = None


class PlanRequest(BaseModel):
    # The user's own day, which can differ from the server's.
    today: date
    focus: Optional[Literal["rowing", "running", "biking", "lifting"]] = None
    # The answer to the question in PlanRead.
    answer: bool = False


class Question(BaseModel):
    # break: nothing is logged for two weeks or more, so were you off?
    # missed: little of last week is logged, so did you miss it?
    kind: Literal["break", "missed"]
    last_logged: Optional[date] = None


class PlanRead(BaseModel):
    week_start: date
    # Null before the plan starts, or before it's set up.
    kind: Optional[str]
    share: Optional[float]
    team: List[TeamSessionRead]
    team_minutes: float
    events: List[EventRead]
    # What race days add up to, with warming up.
    event_minutes: float
    # Whether the app has planned this week. If so, `workouts` holds the result.
    planned: bool
    focus: Optional[str]
    note: Optional[str]
    # Whether practices or events have changed since.
    out_of_date: bool
    workouts: List[PlannedWorkoutRead]
    warnings: List[str]
    question: Optional[Question]
