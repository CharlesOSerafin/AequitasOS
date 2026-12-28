from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator # type: ignore


class GarminConnect(BaseModel):
    api_key: str = Field(min_length=1, max_length=4000)
    start_date: date

    @field_validator("api_key")
    @classmethod
    def check_key(cls, value):
        value = value.strip()
        # Anything else can't go in a request header.
        if not value or not value.isascii() or not value.isprintable() or " " in value:
            raise ValueError("doesn't look like a Garmin key")
        return value


class GarminStatus(BaseModel):
    connected: bool
    last_synced_at: Optional[datetime] = None
    error: Optional[str] = None
    # Whether this request changed any workouts.
    changed: bool = False
