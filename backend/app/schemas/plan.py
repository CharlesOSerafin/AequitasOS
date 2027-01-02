from datetime import date
from typing import Annotated, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator # type: ignore

from app.schemas.workout import SetInput, SetRead

Sport = Literal["rowing", "running", "biking"]
# "06:00", where the user is.
StartTime = Annotated[str, Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class TeamSessionBase(BaseModel):
    session_date: date
    workout_type: Literal["rowing", "running", "biking", "lifting", "recovery", "off"]
    title: Optional[str] = Field(default=None, max_length=100)
    # Left out when the schedule doesn't say.
    minutes: Optional[float] = Field(default=None, gt=0, le=24 * 60)
    rpe: Optional[float] = Field(default=None, ge=1, le=10)
    start_time: Optional[StartTime] = None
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
    start_time: Optional[str]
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
    start_time: Optional[str]
    workout_type: str
    slot: str
    title: Optional[str] = None
    detail: Optional[str] = None
    # For a lift. The app's own have no weights yet.
    sets: List[SetRead] = []
    # Whether the user changed it, so it can be put back.
    changed: bool = False
    # Whether there's a step in that direction.
    can_ease: bool = False
    can_harden: bool = False
    # Whether there's an easy version for a rough day, and a short one.
    has_easy: bool = False
    has_short: bool = False
    # Stopped for pain or illness.
    paused: bool = False
    # What to know about a change, such as two hard days in a row.
    warning: Optional[str] = None
    why: str = ""
    source: str = ""
    minutes: float
    distance_meters: Optional[float]
    rpe: float
    speed_low: Optional[float]
    speed_high: Optional[float]
    heart_rate_low: Optional[float]
    heart_rate_high: Optional[float]
    # Strokes a minute, only for rows. For intervals, in the hard parts.
    stroke_rate_low: Optional[float] = None
    stroke_rate_high: Optional[float] = None
    workout_id: Optional[int] = None

    class Config:
        from_attributes = True

    @field_validator("sets", mode="before")
    @classmethod
    def no_sets(cls, value):
        return value or []


class PlannedWorkoutUpdate(BaseModel):
    """Fields left out stay as they are."""
    planned_date: Optional[date] = None
    workout_type: Optional[Sport] = None
    # Null removes it.
    start_time: Optional[StartTime] = None


class StepRequest(BaseModel):
    direction: Literal["easier", "harder"]


class VersionRequest(BaseModel):
    kind: Literal["easy", "short", "rest"]


class SessionRead(BaseModel):
    """A kind of hard row that the user can pick."""
    slot: str
    title: str
    detail: str
    minutes: float
    rpe: float


class SessionPick(BaseModel):
    slot: str = Field(max_length=20)


class CheckInput(BaseModel):
    today: date
    feel: Optional[Literal["good", "ok", "rough"]] = None
    # The user would rather leave the day as it is.
    settled: bool = False


class PauseInput(BaseModel):
    today: date
    reason: Literal["pain", "illness"]
    # Left out for all training.
    sport: Optional[Literal["rowing", "running", "biking", "lifting"]] = None


class PauseEnd(BaseModel):
    today: date


class PauseRead(BaseModel):
    id: int
    reason: str
    sport: Optional[str]
    started: date
    ended: Optional[date]

    class Config:
        from_attributes = True


class CheckRead(BaseModel):
    day: date
    feel: Optional[str]
    settled: bool

    class Config:
        from_attributes = True


class Advice(BaseModel):
    """What yesterday means for the days ahead."""
    # missed: a hard session wasn't done, and still fits on `day` in place of
    # an easy one. more: more was done than planned, so ease off today.
    kind: Literal["missed", "more"]
    workout_id: int
    day: date
    replaces_id: Optional[int] = None


class ComebackRead(BaseModel):
    """Making the first days back lighter, to offer after a few days off."""
    # Set if it's only a gap in the log, which might be missing workouts.
    last_logged: Optional[date]
    # Null after all training was off.
    sport: Optional[str]
    # The last lighter day.
    until: date


class ReviewRead(BaseModel):
    """How a week went, and the change to a usual week to offer."""
    week_start: date
    planned_minutes: float
    done_minutes: float
    # The load that was done as a share of the planned one.
    share: float
    sessions: int
    sessions_done: int
    # Days that felt good, OK and rough.
    good: int
    ok: int
    rough: int
    # See app/review.py. Nothing changes if the hours are the same.
    reason: str
    hours: float
    new_hours: float
    # Whether the week after it is planned, with the hours from before.
    next_planned: bool


class ReviewAnswer(BaseModel):
    # The user's own date.
    today: date
    week_start: date
    # The hours for a usual week: the same ones, or the new ones that were shown.
    hours: float


class WeekReviewRead(BaseModel):
    week_start: date
    reason: str
    hours_before: float
    hours_after: float

    class Config:
        from_attributes = True


class LiftStep(BaseModel):
    """A change in weight to offer after the last lift."""
    exercise: str
    # The workout it follows from.
    workout_id: int
    # up: every rep was done. down: reps were missed twice in a row.
    direction: Literal["up", "down"]
    from_kg: float
    to_kg: float


class LiftStepAnswer(BaseModel):
    # The user's own date.
    today: date
    exercise: str = Field(max_length=80)
    workout_id: int
    accept: bool


class OwnWorkout(BaseModel):
    """A planned workout the way the user wants it."""
    workout_type: Literal["rowing", "running", "biking", "lifting"]
    title: str = Field(min_length=1, max_length=100)
    minutes: float = Field(gt=0, le=24 * 60)
    distance_meters: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    rpe: float = Field(ge=1, le=10)
    detail: Optional[str] = Field(default=None, max_length=300)
    # Meters per minute.
    speed: Optional[float] = Field(default=None, gt=0, le=3000)
    stroke_rate: Optional[float] = Field(default=None, ge=10, le=60)
    sets: List[SetInput] = Field(default=[], max_length=200)

    @field_validator("title", "detail", mode="before")
    @classmethod
    def tidy(cls, value):
        return value.strip() if isinstance(value, str) else value


class PlanRequest(BaseModel):
    # The user's own day, which can differ from the server's.
    today: date
    focus: Optional[Literal["rowing", "running", "biking", "lifting"]] = None
    # The answer to the question in PlanRead.
    answer: bool = False
    # Fit the rest of a planned week around what the user changed, and keep that.
    adjust: bool = False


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
    # Sports, or all training, stopped right now.
    pauses: List[PauseRead] = []
    # Only in the week of today: what the user said about it, and advice.
    check: Optional[CheckRead] = None
    advice: Optional[Advice] = None
    comeback: Optional[ComebackRead] = None
    lift_steps: List[LiftStep] = []
    review: Optional[ReviewRead] = None
