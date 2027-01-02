from typing import Annotated, List, Literal, Optional
from datetime import date, datetime, timedelta, timezone
from pydantic import BaseModel, EmailStr, Field, field_validator # type: ignore

class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    first_name: Optional[str] = Field(default=None, max_length=100)
    last_name: Optional[str] = Field(default=None, max_length=100)

class UserRead(BaseModel):
    id: int
    email: EmailStr
    first_name: Optional[str] = None
    last_name: Optional[str] = None

    class Config:
        from_attributes = True

class AccountRead(BaseModel):
    email: str
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    created_at: Optional[datetime] = None
    rowing_unit: str
    running_unit: str
    biking_unit: str
    weight_unit: str
    rowing_display: str
    running_display: str
    week_start: str
    birth_year: Optional[int] = None
    sex: Optional[str] = None
    weight_kg: Optional[float] = None
    fitness_level: Optional[str] = None
    max_heart_rate: Optional[float] = None
    resting_heart_rate: Optional[float] = None
    garmin_resting_heart_rate: Optional[float] = None
    weekly_hours: Optional[float] = None
    max_weekly_hours: Optional[float] = None
    easy_row_meters: Optional[float] = None
    free_days: Optional[List[int]] = None
    plan_start: Optional[date] = None

    class Config:
        from_attributes = True

class AccountUpdate(BaseModel):
    """Fields left out stay as they are. An empty name is removed."""
    first_name: Optional[str] = Field(default=None, max_length=100)
    last_name: Optional[str] = Field(default=None, max_length=100)
    # These can be left out, but not set to null.
    rowing_unit: Literal["m", "km", "mi"] = "m"
    running_unit: Literal["km", "mi"] = "mi"
    biking_unit: Literal["km", "mi"] = "mi"
    weight_unit: Literal["kg", "lb"] = "kg"
    rowing_display: Literal["pace", "watts"] = "pace"
    running_display: Literal["pace", "speed"] = "pace"
    week_start: Literal["monday", "sunday"] = "monday"
    # For estimating RPE. Null removes them, and the estimates with them.
    birth_year: Optional[int] = Field(default=None, ge=1900)
    sex: Optional[Literal["male", "female"]] = None
    weight_kg: Optional[float] = Field(default=None, ge=25, le=350)
    fitness_level: Optional[Literal["low", "average", "good", "excellent"]] = None
    # Null goes back to what the app can find or guess. The ranges don't
    # overlap, so the resting one is always lower.
    max_heart_rate: Optional[float] = Field(default=None, ge=120, le=230)
    resting_heart_rate: Optional[float] = Field(default=None, ge=25, le=110)
    # For the weekly plan. Null removes them.
    weekly_hours: Optional[float] = Field(default=None, ge=1, le=40)
    max_weekly_hours: Optional[float] = Field(default=None, ge=1, le=40)
    easy_row_meters: Optional[float] = Field(default=None, ge=1000, le=20_000)
    free_days: Optional[List[Annotated[int, Field(ge=0, le=6)]]] = Field(
        default=None, min_length=1, max_length=7
    )
    plan_start: Optional[date] = None

    @field_validator("free_days")
    @classmethod
    def tidy_days(cls, value):
        return sorted(set(value)) if value else value

    @field_validator("plan_start")
    @classmethod
    def start_on_monday(cls, value):
        if value is None:
            return value
        if not 2000 <= value.year <= 2100:
            raise ValueError("is too far away")
        return value - timedelta(days=value.weekday())

    @field_validator("first_name", "last_name", mode="before")
    @classmethod
    def strip_name(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value

    @field_validator("birth_year")
    @classmethod
    def check_birth_year(cls, value):
        if value is not None and value > datetime.now(timezone.utc).year - 5:
            raise ValueError("is too recent")
        return value

class HeartRatesRead(BaseModel):
    """The heart rates that estimates use now, and where each came from."""
    max: Optional[float]
    max_from: Optional[Literal["typed", "recorded", "age"]]
    resting: Optional[float]
    resting_from: Optional[Literal["typed", "garmin"]]

class UsualPace(BaseModel):
    key: str
    # Meters per minute.
    speed: float
    # How many workouts it's the average of. Null if the user typed it.
    count: Optional[int]

class TestRead(BaseModel):
    """A rowing test. It has one of the ids: its own if it was typed, or that of
    the workout it was logged as."""
    id: Optional[int]
    workout_id: Optional[int]
    key: str
    day: date
    minutes: float
    rest_minutes: Optional[float]

    class Config:
        from_attributes = True

class TestInput(BaseModel):
    key: Literal["test_500", "test_2000", "test_4x500", "test_5000"]
    day: date
    # Only the rowing.
    minutes: float = Field(gt=0, le=120)
    # All of the rest in a test with several pieces.
    rest_minutes: Optional[float] = Field(default=None, gt=0, le=60)

class TestPace(BaseModel):
    """The test that hard rows take their pace from, until there are enough of them."""
    key: str
    day: date
    # Meters a minute in hard intervals.
    speed: float

class UsualLift(BaseModel):
    key: str
    exercise: str
    weight_kg: float
    reps: int
    best_weight_kg: Optional[float]
    best_reps: Optional[int]
    count: Optional[int]
    # When the user agreed to this weight, instead of typing it.
    agreed: Optional[date] = None

class UsualRead(BaseModel):
    paces: List[UsualPace]
    # The latest first.
    tests: List[TestRead]
    hard_rows_from: Optional[TestPace]
    lifts: List[UsualLift]
    # With fewer workouts than this behind it, a number is a guess.
    enough: int

class UsualInput(BaseModel):
    """One number, typed by the user. With only the key it's removed again."""
    key: str = Field(max_length=100)
    speed: Optional[float] = Field(default=None, ge=30, lt=420)
    exercise: Optional[str] = Field(default=None, min_length=1, max_length=80)
    weight_kg: Optional[float] = Field(default=None, gt=0, le=1000)
    reps: Optional[int] = Field(default=None, ge=1, le=12)

class PasswordConfirmation(BaseModel):
    current_password: str = Field(max_length=128)

class EmailChange(PasswordConfirmation):
    email: EmailStr

class PasswordChange(PasswordConfirmation):
    new_password: str = Field(min_length=8, max_length=128)
