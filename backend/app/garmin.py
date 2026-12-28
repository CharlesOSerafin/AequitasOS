"""Brings workouts in from the user's Garmin Connect account.

Uses Garmin's Personal API, which gives people read access to their own data
with a key they create themselves. Nothing can be changed in Garmin, and a
workout that is already here is never overwritten.

API reference: https://developer.garmin.com/gc-developer-program/personal/swagger-docs/
"""
import base64
import json
import time
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

import httpx # type: ignore
from pydantic import BaseModel, Field, ValidationError, field_validator # type: ignore
from sqlalchemy.orm import Session # type: ignore

from app.effort import refresh_estimates, usable_heart_rate
from app.models.concept2 import Concept2Result
from app.models.garmin import GarminActivity, GarminConnection
from app.models.strava import StravaActivity
from app.models.user import User
from app.models.workout import Workout

GARMIN_URL = "https://personal.connectapi.garmin.com"
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
ACTIVITIES_PATH = "/activitylist-service/activities/search/activities"

HEART_RATE_PATH = "/wellness-service/wellness/dailyHeartRate"

PAGE_SIZE = 50

# The resting heart rate changes slowly, so it isn't read on every sync.
RESTING_HEART_RATE_EVERY = 6 * 60 * 60

# How many days back to look for one. A day the watch wasn't worn has none.
RESTING_HEART_RATE_DAYS = 7

# Activities can only be searched by the day they happened, not by when they
# reached Garmin. Looking back this far catches a watch that synced late.
LOOK_BACK = timedelta(days=14)

# A Concept2 row can end a little after the watch was stopped.
ROW_END_SLACK = timedelta(minutes=10)

# The same recording can reach Strava with a slightly different start.
SAME_START = timedelta(minutes=10)

# Every kind of run or ride, such as trail running, has one of Garmin's main
# running and cycling types as its parent. These are the ids of those two.
PARENT_TYPES = {1: "running", 2: "biking"}

# Anything else, such as walking, isn't brought in.
WORKOUT_TYPES = {
    "running": "running",
    "cycling": "biking",
    "rowing": "rowing",
    "indoor_rowing": "rowing",
    "strength_training": "lifting",
    "yoga": "recovery",
    "pilates": "recovery",
}


class GarminError(Exception):
    """A problem to show to the user."""


class ActivityType(BaseModel):
    typeKey: str
    parentTypeId: Optional[int] = None


class Activity(BaseModel):
    activityId: int
    description: Optional[str] = None
    activityType: ActivityType
    startTimeLocal: datetime
    # Seconds, without the time the watch was paused.
    duration: float = Field(gt=0, le=24 * 60 * 60)
    # Seconds, with pauses.
    elapsedDuration: Optional[float] = Field(default=None, ge=0)
    distance: Optional[float] = Field(default=None, ge=0, le=10_000_000)
    averageHR: Optional[float] = None
    maxHR: Optional[float] = None

    @field_validator("averageHR", "maxHR", mode="before")
    @classmethod
    def ignore_unusable(cls, value):
        return usable_heart_rate(value)

    @property
    def workout_type(self) -> Optional[str]:
        kind = self.activityType
        return WORKOUT_TYPES.get(kind.typeKey) or PARENT_TYPES.get(kind.parentTypeId)

    @property
    def started_at(self) -> datetime:
        return self.startTimeLocal.replace(tzinfo=None)

    @property
    def ended_at(self) -> datetime:
        seconds = max(self.duration, self.elapsedDuration or 0)
        return self.started_at + timedelta(seconds=seconds)

    @property
    def minutes(self) -> float:
        return round(self.duration / 60, 2) or 0.01

    @property
    def meters(self) -> Optional[float]:
        return round(self.distance or 0) or None


# Access tokens by key, with when to replace them. Garmin's last 24 hours, so
# this saves asking for a new one on every sync. Kept in memory only.
_tokens: Dict[str, Tuple[str, float]] = {}

# When each user's resting heart rate was last asked for. Also in memory only.
_resting_checked: Dict[int, float] = {}


def open_client() -> httpx.Client:
    return httpx.Client(base_url=GARMIN_URL, timeout=30)


def _request(client: httpx.Client, method: str, path: str, **options) -> httpx.Response:
    try:
        response = client.request(method, path, **options)
    except httpx.HTTPError:
        raise GarminError("Couldn't reach Garmin. It will be tried again.")
    if response.status_code == 429:
        raise GarminError("Garmin asked the app to slow down. It will be tried again.")
    if response.status_code >= 500:
        raise GarminError("Garmin is having problems. It will be tried again.")
    return response


def _expiry(token: str) -> float:
    """When a token stops working, read from the token itself."""
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return float(json.loads(base64.urlsafe_b64decode(payload))["exp"])
    except (IndexError, KeyError, TypeError, ValueError):
        return time.time() + 2 * 60 * 60


def get_token(client: httpx.Client, api_key: str) -> str:
    token, replace_at = _tokens.get(api_key, ("", 0))
    if time.time() < replace_at:
        return token

    response = _request(
        client, "POST", TOKEN_PATH,
        headers={"Accept": "*/*", "Authorization": f"ApiKey {api_key}"},
    )
    if response.status_code in (400, 401, 403, 404):
        raise GarminError(
            "Garmin didn't accept the key. Keys expire, so you may need a new one."
        )
    token = response.text.strip()
    if response.status_code != 200 or not token or not token.isascii() or not token.isprintable():
        raise GarminError("Garmin sent an answer the app couldn't read.")
    _tokens[api_key] = (token, _expiry(token) - 60 * 60)
    return token


def fetch_activities(client: httpx.Client, connection: GarminConnection) -> List[Activity]:
    """Everything from the start date on, or only recent days after a first sync."""
    start_date = connection.start_date
    if connection.last_synced_at:
        start_date = max(start_date, connection.last_synced_at.date() - LOOK_BACK)

    activities = []
    start = 0
    retried = False
    while True:
        token = get_token(client, connection.api_key)
        response = _request(
            client, "GET", ACTIVITIES_PATH,
            headers={"Accept": "application/json", "Authorization": f"Bearer {token}"},
            params={
                "start": start,
                "limit": PAGE_SIZE,
                "startDate": start_date.isoformat(),
                # The legs of a triathlon are workouts of their own.
                "excludeChildren": "false",
            },
        )
        if response.status_code in (401, 403):
            _tokens.pop(connection.api_key, None)
            if not retried:
                retried = True
                continue
            raise GarminError("Garmin didn't let the app read your activities.")
        try:
            items = response.json()
            if response.status_code != 200 or not isinstance(items, list):
                raise ValueError
        except ValueError:
            raise GarminError("Garmin sent an answer the app couldn't read.")

        for item in items:
            try:
                activities.append(Activity.model_validate(item))
            except ValidationError:
                continue  # Such as an activity with no time. Nothing to log.
        if len(items) < PAGE_SIZE:
            return activities
        start += len(items)


def fetch_resting_heart_rate(client: httpx.Client, connection: GarminConnection) -> Optional[float]:
    """The user's usual resting heart rate, or None if there's nothing new to use.

    Only Garmin's average over seven days will do. The number for a single day
    can be far off, above all while the watch has few readings for it, so today
    isn't asked for either. It only makes estimates better, so a problem here
    never fails a sync.
    """
    checked = _resting_checked.get(connection.user_id, 0)
    if time.time() - checked < RESTING_HEART_RATE_EVERY:
        return None
    _resting_checked[connection.user_id] = time.time()
    for days_ago in range(1, RESTING_HEART_RATE_DAYS + 1):
        try:
            response = _request(
                client, "GET", HEART_RATE_PATH,
                headers={
                    "Accept": "application/json",
                    "Authorization": f"Bearer {get_token(client, connection.api_key)}",
                },
                params={"date": (date.today() - timedelta(days=days_ago)).isoformat()},
            )
            found = response.json() if response.status_code == 200 else None
        except (GarminError, ValueError):
            return None
        if not isinstance(found, dict):
            return None
        average = usable_heart_rate(found.get("lastSevenDaysAvgRestingHeartRate"))
        if average and average <= 110:
            return average
    return None


def find_match(db: Session, user_id: int, activity: Activity) -> Optional[Workout]:
    """The workout already here that is this same session, if there is one.

    A Concept2 row that ended while the watch was running is the same session,
    however different the numbers are: the watch counts the rest between
    pieces and guesses the distance. So is one imported from Strava that
    started when the watch did. Otherwise the workout has to be the same type
    and day, and close in time and distance.

    A lifting workout with sets was logged by hand at the gym. Its minutes are
    often a guess, so they can be further off.
    """
    candidates = db.query(Workout, Concept2Result.ended_at).outerjoin(
        Concept2Result, Concept2Result.workout_id == Workout.id
    ).outerjoin(
        GarminActivity, GarminActivity.workout_id == Workout.id
    ).filter(
        Workout.user_id == user_id,
        Workout.workout_type == activity.workout_type,
        Workout.workout_date.in_({activity.started_at.date(), activity.ended_at.date()}),
        GarminActivity.activity_id.is_(None),
    ).all()

    during = [
        workout for workout, row_ended_at in candidates
        if row_ended_at
        and activity.started_at < row_ended_at <= activity.ended_at + ROW_END_SLACK
    ]
    if during:
        return max(during, key=lambda w: (w.duration_minutes, w.id))

    started_together = {
        id for id, in db.query(StravaActivity.workout_id).filter(
            StravaActivity.user_id == user_id,
            StravaActivity.started_at >= activity.started_at - SAME_START,
            StravaActivity.started_at <= activity.started_at + SAME_START,
        )
    }
    for workout, _ in candidates:
        if workout.id in started_together:
            return workout

    def difference(workout):
        if workout.workout_date != activity.started_at.date():
            return None
        off = abs(workout.duration_minutes - activity.minutes) / activity.minutes
        if workout.distance_meters and activity.meters:
            off_distance = abs(workout.distance_meters - activity.meters) / activity.meters
            if off_distance > 0.05:
                return None
            off += off_distance
        limit = 0.5 if workout.sets else 0.15
        return off if off <= limit else None

    scored = [(difference(w), w.id, w) for w, _ in candidates]
    scored = [s for s in scored if s[0] is not None]
    return min(scored)[2] if scored else None


def import_activities(
    db: Session,
    connection: GarminConnection,
    activities: List[Activity],
    resting_heart_rate: Optional[float] = None,
) -> bool:
    user_id = connection.user_id
    # One sync at a time per user. If Concept2 and Garmin both brought in the
    # same session at once, neither would see the other's copy.
    db.query(User.id).filter(User.id == user_id).with_for_update(key_share=True).one()
    known = {
        activity.activity_id: activity for activity in
        db.query(GarminActivity).filter(GarminActivity.user_id == user_id)
    }
    seen = set(known)
    changed = False
    if resting_heart_rate:
        db.get(User, user_id).garmin_resting_heart_rate = resting_heart_rate

    for activity in sorted(activities, key=lambda a: a.started_at):
        if activity.activityId in known:
            # Activities from before the app kept heart rates.
            known[activity.activityId].average_heart_rate = activity.averageHR
            known[activity.activityId].max_heart_rate = activity.maxHR
        if activity.activityId in seen or activity.workout_type is None:
            continue
        if activity.started_at.date() < connection.start_date:
            continue
        seen.add(activity.activityId)

        workout = find_match(db, user_id, activity)
        if workout:
            workout.garmin_status = "matched"
        else:
            workout = Workout(
                user_id=user_id,
                workout_type=activity.workout_type,
                duration_minutes=activity.minutes,
                distance_meters=activity.meters,
                notes=(activity.description or "").strip()[:1000] or None,
                workout_date=activity.started_at.date(),
                garmin_status="imported",
            )
            db.add(workout)
            db.flush()
        db.add(GarminActivity(
            user_id=user_id,
            activity_id=activity.activityId,
            workout_id=workout.id,
            started_at=activity.started_at,
            ended_at=activity.ended_at,
            duration_minutes=activity.minutes,
            distance_meters=activity.meters,
            average_heart_rate=activity.averageHR,
            max_heart_rate=activity.maxHR,
        ))
        db.flush()
        changed = True

    return refresh_estimates(db, user_id) or changed


def sync(db: Session, connection: GarminConnection) -> bool:
    """Bring new activities in. Returns whether any workout changed.

    The caller holds a lock on the connection. Problems are saved on it.
    """
    started = datetime.now(timezone.utc)
    changed = False

    try:
        with open_client() as client:
            activities = fetch_activities(client, connection)
            resting_heart_rate = fetch_resting_heart_rate(client, connection)
        changed = import_activities(db, connection, activities, resting_heart_rate)
        connection.last_synced_at = started
        connection.last_error = None
    except GarminError as error:
        connection.last_error = str(error)

    db.commit()
    return changed
