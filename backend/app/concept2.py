"""Keeps workouts in step with the user's Concept2 Logbook.

New Logbook rows are added here, and rows logged here by hand can be sent
there. Nothing is ever changed or deleted in Concept2, and a workout that is
already here is never overwritten.

API reference: https://log.concept2.com/developers/documentation
"""
from datetime import datetime, timedelta, timezone
from typing import List, Optional

import httpx # type: ignore
from pydantic import BaseModel, Field, ValidationError, field_validator # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.core.config import CONCEPT2_ALLOW_SENDING, CONCEPT2_URL
from app.effort import refresh_estimates, usable_heart_rate
from app.models.concept2 import Concept2Connection, Concept2Result
from app.models.garmin import GarminActivity
from app.models.strava import StravaActivity
from app.models.user import User
from app.models.workout import Workout
from app.retarget import update_paces

# Which Concept2 results to bring in, and the workout type each becomes.
WORKOUT_TYPES = {
    "rower": "rowing",
    "dynamic": "rowing",
    "slides": "rowing",
    "water": "rowing",
    "bike": "biking",
}

PAGE_SIZE = 250

# Rows wait this long before they're sent, because the same row may still be
# on its way to Concept2 from ErgData. If it arrives first, it's matched to
# the workout here and nothing is sent.
SEND_DELAY = timedelta(hours=24)

# Results are fetched by when Concept2 last changed them. Looking back a bit
# further covers clocks that disagree. Results already seen are skipped.
OVERLAP = timedelta(days=1)

# A row can end a little after the watch that recorded it was stopped.
ROW_END_SLACK = timedelta(minutes=10)


class Concept2Error(Exception):
    """A problem to show to the user."""


class TokenRejected(Concept2Error):
    pass


class LogbookRow(BaseModel):
    id: int
    type: str
    # When the workout ended, by the monitor's clock.
    date: datetime
    distance: float = Field(ge=0, le=10_000_000)
    # Tenths of a second.
    time: float = Field(gt=0, le=24 * 60 * 600)
    comments: Optional[str] = None
    workout_type: Optional[str] = None
    heart_rate: Optional[dict] = None
    # Tenths of a second. Only on interval workouts.
    rest_time: Optional[float] = Field(default=None, ge=0, le=24 * 60 * 600)

    @field_validator("workout_type", "heart_rate", "rest_time", mode="wrap")
    @classmethod
    def ignore_unreadable(cls, value, handler):
        """These only help the estimates, so a row is still worth having without them."""
        try:
            return handler(value)
        except ValidationError:
            return None

    def heart_rate_of(self, name: str) -> Optional[float]:
        return usable_heart_rate((self.heart_rate or {}).get(name))

    @property
    def rest_minutes(self) -> Optional[float]:
        if self.rest_time:
            return self.rest_time / 600
        # Rest of unknown length is taken to be as long as the work.
        return self.time / 600 if "Interval" in (self.workout_type or "") else None


def open_client(token: str) -> httpx.Client:
    return httpx.Client(
        base_url=CONCEPT2_URL,
        timeout=15,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.c2logbook.v1+json",
        },
    )


def _request(client: httpx.Client, method: str, **options) -> httpx.Response:
    try:
        response = client.request(method, "/api/users/me/results", **options)
    except httpx.HTTPError:
        raise Concept2Error("Couldn't reach Concept2. It will be tried again.")
    if response.status_code in (401, 403):
        raise TokenRejected("Concept2 didn't accept the token.")
    if response.status_code >= 500:
        raise Concept2Error("Concept2 is having problems. It will be tried again.")
    return response


def fetch_rows(client: httpx.Client, connection: Concept2Connection) -> List[LogbookRow]:
    """Every row from the start date on, or only recent changes after a first sync."""
    params = {"from": connection.start_date.isoformat(), "number": PAGE_SIZE}
    if connection.last_synced_at:
        since = connection.last_synced_at
        if since.tzinfo is None:  # SQLite drops the time zone
            since = since.replace(tzinfo=timezone.utc)
        since = since.astimezone(timezone.utc) - OVERLAP
        params["updated_after"] = since.strftime("%Y-%m-%d %H:%M:%S")

    rows = []
    page = 1
    while True:
        response = _request(client, "GET", params={**params, "page": page})
        try:
            if response.status_code != 200:
                raise ValueError
            body = response.json()
            items = body["data"]
            pages = body["meta"]["pagination"]["total_pages"]
            for item in items:
                try:
                    rows.append(LogbookRow.model_validate(item))
                except ValidationError:
                    continue  # Such as a result with no time. Nothing to log.
        except (ValueError, KeyError, TypeError):
            raise Concept2Error("Concept2 sent an answer the app couldn't read.")
        if page >= pages or not items:
            return rows
        page += 1


def find_match(db: Session, user_id: int, row: LogbookRow) -> Optional[Workout]:
    """The workout already here that is this same row, if there is one.

    It has to be the same type and not already tied to another result. A
    workout that a watch recorded, from Garmin or a Strava file, matches if the
    row ended while the watch was running. Any other has to be on the same day
    and close in time and distance, since people round what they type.
    """
    minutes = row.time / 600
    ended_at = row.date.replace(tzinfo=None)
    unmatched = db.query(Workout).outerjoin(
        Concept2Result, Concept2Result.workout_id == Workout.id
    ).filter(
        Workout.user_id == user_id,
        Workout.workout_type == WORKOUT_TYPES[row.type],
        Concept2Result.result_id.is_(None),
    )

    for source in (GarminActivity, StravaActivity):
        recorded = unmatched.join(source, source.workout_id == Workout.id).filter(
            source.started_at < ended_at,
            source.ended_at >= ended_at - ROW_END_SLACK,
        ).order_by(source.started_at.desc()).first()
        if recorded:
            return recorded

    candidates = unmatched.filter(Workout.workout_date == row.date.date()).all()

    def difference(workout):
        off = abs(workout.duration_minutes - minutes) / minutes
        if workout.distance_meters and row.distance:
            off_distance = abs(workout.distance_meters - row.distance) / row.distance
            if off_distance > 0.02:
                return None
            off += off_distance
        return off if off <= 0.1 else None

    scored = [(difference(w), w.id, w) for w in candidates]
    scored = [s for s in scored if s[0] is not None]
    return min(scored)[2] if scored else None


def use_row_numbers(db: Session, workout: Workout, row: LogbookRow) -> None:
    """Replace a watch's numbers with the monitor's, unless they were edited.

    The watch counts rest as rowing and guesses the distance. It may also have
    recorded several rows as one, and the others are about to be added.
    """
    if workout.garmin_status == "imported":
        source = GarminActivity
    elif workout.strava_status == "imported":
        source = StravaActivity
    else:
        return
    unedited = db.query(source).filter(
        source.workout_id == workout.id,
        source.started_at.isnot(None),
        source.duration_minutes == workout.duration_minutes,
        source.distance_meters.is_not_distinct_from(workout.distance_meters),
    ).first()
    if unedited:
        workout.duration_minutes = round(row.time / 600, 2) or 0.01
        workout.distance_meters = row.distance or None


def use_effort_details(result: Concept2Result, row: LogbookRow) -> None:
    result.average_heart_rate = row.heart_rate_of("average")
    result.max_heart_rate = row.heart_rate_of("max")
    result.rest_minutes = row.rest_minutes


def import_rows(db: Session, connection: Concept2Connection, rows: List[LogbookRow]) -> bool:
    user_id = connection.user_id
    # One sync at a time per user. If Concept2 and Garmin both brought in the
    # same session at once, neither would see the other's copy.
    db.query(User.id).filter(User.id == user_id).with_for_update(key_share=True).one()
    results = {
        result.result_id: result for result in
        db.query(Concept2Result).filter(Concept2Result.user_id == user_id)
    }
    seen = set(results)
    changed = False

    for row in sorted(rows, key=lambda r: r.date):
        if row.id in results and results[row.id].ended_at is None:
            results[row.id].ended_at = row.date.replace(tzinfo=None)
        if row.id in results:
            # Rows from before the app kept these, or changed in Concept2.
            use_effort_details(results[row.id], row)
        if row.id in seen or row.type not in WORKOUT_TYPES:
            continue
        if row.date.date() < connection.start_date:
            continue
        seen.add(row.id)

        workout = find_match(db, user_id, row)
        if workout:
            workout.concept2_status = "matched"
            use_row_numbers(db, workout, row)
        else:
            workout = Workout(
                user_id=user_id,
                workout_type=WORKOUT_TYPES[row.type],
                duration_minutes=round(row.time / 600, 2) or 0.01,
                distance_meters=row.distance or None,
                notes=(row.comments or "").strip()[:1000] or None,
                workout_date=row.date.date(),
                concept2_status="imported",
            )
            db.add(workout)
            db.flush()
        result = Concept2Result(
            user_id=user_id,
            result_id=row.id,
            workout_id=workout.id,
            ended_at=row.date.replace(tzinfo=None),
        )
        use_effort_details(result, row)
        db.add(result)
        db.flush()
        changed = True

    changed = refresh_estimates(db, user_id) or changed
    if changed:
        update_paces(db, db.get(User, user_id))
    return changed


def can_send(workout) -> bool:
    return (
        workout.workout_type == "rowing"
        and (workout.distance_meters or 0) >= 1
        and workout.duration_minutes > 0
    )


def send_rows(db: Session, client: httpx.Client, connection: Concept2Connection) -> bool:
    waiting = db.query(Workout).filter(
        Workout.user_id == connection.user_id,
        Workout.concept2_status == "queued",
        Workout.created_at <= datetime.now(timezone.utc) - SEND_DELAY,
    ).order_by(Workout.id).all()
    changed = False

    for workout in waiting:
        response = _request(client, "POST", json={
            "type": "rower",
            # The app only knows the day. A fixed time means that if the same
            # row is ever sent twice, Concept2 recognizes the duplicate.
            "date": f"{workout.workout_date.isoformat()} 12:00:00",
            "distance": round(workout.distance_meters),
            "time": max(1, round(workout.duration_minutes * 600)),
            "weight_class": connection.weight_class,
            "comments": workout.notes or "",
        })
        changed = True
        if response.status_code == 201:
            try:
                result_id = int(response.json()["data"]["id"])
            except (ValueError, KeyError, TypeError):
                # It arrived, so don't send it again. The next sync brings it
                # back and matches it to this workout.
                workout.concept2_status = "sent"
                continue
            workout.concept2_status = "sent"
            db.merge(Concept2Result(
                user_id=connection.user_id, result_id=result_id, workout_id=workout.id
            ))
        elif response.status_code == 409:
            workout.concept2_status = "matched"  # Concept2 already has it.
        else:
            workout.concept2_status = "refused"

    return changed


def sync(db: Session, connection: Concept2Connection) -> bool:
    """Bring rows in, then send rows out. Returns whether any workout changed.

    The caller holds a lock on the connection, so two devices can't sync the
    same account at once. Problems are saved on the connection.
    """
    started = datetime.now(timezone.utc)
    changed = False

    with open_client(connection.token) as client:
        try:
            changed = import_rows(db, connection, fetch_rows(client, connection))
            connection.last_synced_at = started
            connection.last_error = None
            if CONCEPT2_ALLOW_SENDING and connection.weight_class:
                try:
                    changed = send_rows(db, client, connection) or changed
                except TokenRejected:
                    raise Concept2Error("Concept2 doesn't let this token send rows.")
        except Concept2Error as error:
            connection.last_error = str(error)

    db.commit()
    return changed
