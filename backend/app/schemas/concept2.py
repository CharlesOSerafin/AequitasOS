from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator # type: ignore


class Concept2Connect(BaseModel):
    token: str = Field(min_length=1, max_length=4000)
    start_date: date

    @field_validator("token")
    @classmethod
    def check_token(cls, value):
        value = value.strip()
        # Anything else can't go in a request header.
        if not value or not value.isascii() or not value.isprintable() or " " in value:
            raise ValueError("doesn't look like a Concept2 token")
        return value


class Concept2Settings(BaseModel):
    # Null turns sending off.
    weight_class: Optional[Literal["H", "L"]]


class Concept2Status(BaseModel):
    connected: bool
    # False until the server's owner has Concept2's approval to send rows.
    sending_allowed: bool
    weight_class: Optional[str] = None
    last_synced_at: Optional[datetime] = None
    error: Optional[str] = None
    # Whether this request changed any workouts.
    changed: bool = False
