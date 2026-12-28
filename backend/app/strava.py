"""Adds older workouts from the file Strava gives people of their own data.

The user downloads their account from Strava and picks the file in the app.
Only its list of activities, activities.csv, is read. Strava's API isn't used,
because its rules don't allow keeping the data.

Strava doesn't document the list. What's known about it:
- It starts with a row of column names, in the account's language.
- Some names repeat. Distance is first in the user's unit, then in meters.
  Elapsed Time is first for display, then in seconds.
- Dates have no time zone, and are UTC.
- Filename is empty for an activity that was typed in by hand.
"""
import csv
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from math import isfinite
from statistics import median
from typing import Dict, List, NamedTuple, Optional, Set, Tuple
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session, selectinload # type: ignore

from app.effort import REFERENCE_MINUTES, SPEED_FADE, refresh_estimates, usable_heart_rate
from app.models.concept2 import Concept2Result
from app.models.garmin import GarminActivity
from app.models.strava import StravaActivity
from app.models.user import User
from app.models.workout import Workout

# The same kinds as from Garmin. Anything else, such as a walk, is left out.
WORKOUT_TYPES = {
    "rowing": "rowing",
    "virtual row": "rowing",
    "run": "running",
    "trail run": "running",
    "virtual run": "running",
    "ride": "biking",
    "virtual ride": "biking",
    "mountain bike ride": "biking",
    "gravel ride": "biking",
    "weight training": "lifting",
    "yoga": "recovery",
    "pilates": "recovery",
}

DATE_FORMATS = ("%b %d, %Y, %I:%M:%S %p", "%d %b %Y, %H:%M:%S", "%Y-%m-%d %H:%M:%S")

# The name Strava gives an activity when the user doesn't.
DEFAULT_NAME = re.compile(
    r"(Morning|Lunch|Afternoon|Evening|Night) "
    r"(Row|Rowing|Run|Trail Run|Ride|Mountain Bike Ride|Gravel Ride|Weight Training|Yoga|Pilates|Workout)"
)

# Meters per minute that nobody has kept up for the reference time. About
# 1:28 per 500 m of rowing, 2:30 per km of running and 60 km/h of biking.
TOO_FAST = {"rowing": 342, "running": 400, "biking": 1000}

# Two devices that recorded the same session start about together.
SAME_START = timedelta(minutes=10)


class StravaError(Exception):
    """A problem to show to the user."""


@dataclass(frozen=True)
class Activity:
    id: int
    workout_type: str
    started_at: datetime
    ended_at: datetime
    # Whether a device recorded it, rather than the user typing it in.
    recorded: bool
    minutes: float
    meters: Optional[float]
    name: str
    notes: Optional[str]
    rpe: Optional[float]
    average_heart_rate: Optional[float]
    max_heart_rate: Optional[float]

    @property
    def day(self) -> date:
        return self.started_at.date()


class ActivityList(NamedTuple):
    activities: List[Activity]
    # How many were left out, by Strava's name for the type.
    left_out: Dict[str, int]
    # How many had no usable time or date.
    unreadable: int


@dataclass
class Item:
    """An activity, and what importing it would do."""
    activity: Activity
    # new: would be added. here: is here already. unclear: the user decides.
    status: str = "new"
    # Why it's unclear: same_day, next_day, repeated or too_fast.
    reasons: List[str] = field(default_factory=list)
    # The workout it is, or might be.
    workout: Optional[Workout] = None


# Reading the file

def _number(text: str) -> Optional[float]:
    text = text.strip()
    if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?", text):
        text = text.replace(",", "")
    try:
        value = float(text)
    except ValueError:
        return None
    return value if isfinite(value) else None


def _seconds(text: str) -> Optional[float]:
    if re.fullmatch(r"(\d+:)?\d{1,2}:\d{2}", text.strip()):
        total = 0
        for part in text.strip().split(":"):
            total = total * 60 + int(part)
        return total
    return _number(text)


def _started_at(text: str, zone: ZoneInfo) -> Optional[datetime]:
    text = " ".join(text.split())
    for format in DATE_FORMATS:
        try:
            utc = datetime.strptime(text, format).replace(tzinfo=timezone.utc)
            return utc.astimezone(zone).replace(tzinfo=None)
        except (ValueError, OverflowError):
            continue
    return None


def _first(values, usable=lambda value: value):
    """The first value that can be used, or None."""
    return next((found for found in map(usable, values) if found), None)


def read_activities(text: str, zone: ZoneInfo) -> ActivityList:
    try:
        rows = [row for row in csv.reader(io.StringIO(text, newline="")) if row]
    except csv.Error:
        raise StravaError("The app couldn't read that file.")
    header = [name.strip() for name in rows[0]] if rows else []
    columns: Dict[str, List[int]] = {}
    for index, name in enumerate(header):
        columns.setdefault(name, []).append(index)

    needed = {"Activity ID", "Activity Date", "Activity Type", "Elapsed Time", "Filename"}
    if not needed <= columns.keys() or len(columns.get("Distance", [])) != 2:
        raise StravaError(
            "That isn't Strava's list of activities, or Strava has changed it. "
            "It also has to be in English."
        )

    def cells(row, name):
        return [row[index] for index in columns.get(name, []) if index < len(row)]

    def cell(row, name):
        return next(iter(cells(row, name)), "").strip()

    # Meters in the user's unit, in case only that one is filled in.
    ratios = []
    for row in rows[1:]:
        shown, meters = (cells(row, "Distance") + ["", ""])[:2]
        if _number(shown) and _number(meters):
            ratios.append(_number(meters) / _number(shown))
    unit = median(ratios) if ratios else 1000

    activities: Dict[int, Activity] = {}
    left_out: Counter = Counter()
    unreadable = 0
    tomorrow = datetime.now(timezone.utc).date() + timedelta(days=1)

    for row in rows[1:]:
        label = cell(row, "Activity Type")
        workout_type = WORKOUT_TYPES.get(label.lower())
        if workout_type is None:
            left_out[label[:50] or "No type"] += 1
            continue

        id = cell(row, "Activity ID")
        started_at = _started_at(cell(row, "Activity Date"), zone)
        elapsed = _first(reversed(cells(row, "Elapsed Time")), _seconds)
        moving = _first(cells(row, "Moving Time"), _seconds)
        # Strava can't tell lifting from standing still.
        seconds = elapsed if workout_type in ("lifting", "recovery") else moving or elapsed
        shown, meters = (cells(row, "Distance") + ["", ""])[:2]
        distance = _number(meters) or (_number(shown) or 0) * unit
        if (
            not re.fullmatch(r"[0-9]{1,18}", id)
            or started_at is None
            or not 1970 <= started_at.year
            or started_at.date() > tomorrow
            or not seconds
            or not 0 < seconds <= 24 * 60 * 60
            or not 0 <= distance <= 10_000_000
        ):
            unreadable += 1
            continue

        name = cell(row, "Activity Name")
        description = cell(row, "Activity Description")
        kept_name = "" if DEFAULT_NAME.fullmatch(name) else name
        rpe = _number(cell(row, "Perceived Exertion"))
        activities[int(id)] = Activity(
            id=int(id),
            workout_type=workout_type,
            started_at=started_at,
            ended_at=started_at + timedelta(seconds=min(max(elapsed or 0, seconds), 24 * 60 * 60)),
            recorded=bool(cell(row, "Filename")),
            minutes=round(seconds / 60, 2) or 0.01,
            meters=round(distance, 1) or None,
            name=name[:200],
            notes="\n".join(filter(None, [kept_name, description]))[:1000] or None,
            rpe=rpe if rpe and 1 <= rpe <= 10 else None,
            average_heart_rate=_first(
                map(_number, cells(row, "Average Heart Rate")), usable_heart_rate
            ),
            max_heart_rate=_first(map(_number, cells(row, "Max Heart Rate")), usable_heart_rate),
        )

    in_order = sorted(activities.values(), key=lambda a: (a.started_at, a.id))
    return ActivityList(in_order, dict(left_out), unreadable)


# Finding what's already here

def _apart(minutes, meters, activity: Activity, time_limit, distance_limit) -> Optional[float]:
    """How different two workouts are, or None if they're too different."""
    off = abs(minutes - activity.minutes) / activity.minutes
    if off > time_limit:
        return None
    if meters and activity.meters:
        off_distance = abs(meters - activity.meters) / activity.meters
        if off_distance > distance_limit:
            return None
        off += off_distance
    return off


def _is_too_fast(activity: Activity) -> bool:
    limit = TOO_FAST.get(activity.workout_type)
    if limit is None or not activity.meters:
        return False
    speed = activity.meters / activity.minutes
    return speed * (activity.minutes / REFERENCE_MINUTES) ** SPEED_FADE > limit


def review(db: Session, user_id: int, activities: List[Activity]) -> List[Item]:
    """What importing each activity would do. Changes nothing."""
    known = {
        record.activity_id: record.workout_id for record in
        db.query(StravaActivity).filter(StravaActivity.user_id == user_id)
    }
    workouts = {
        workout.id: workout for workout in
        db.query(Workout).options(selectinload(Workout.sets)).filter(Workout.user_id == user_id)
    }
    by_day: Dict[Tuple[str, date], List[Workout]] = {}
    for workout in workouts.values():
        by_day.setdefault((workout.workout_type, workout.workout_date), []).append(workout)

    # Sessions from the other apps, by day. Some of their workouts have been
    # deleted here, and those shouldn't come back through Strava either.
    watch: Dict[date, List[GarminActivity]] = {}
    for record in db.query(GarminActivity).filter(GarminActivity.user_id == user_id):
        watch.setdefault(record.started_at.date(), []).append(record)
    monitor: Dict[date, List[Concept2Result]] = {}
    for record in db.query(Concept2Result).filter(
        Concept2Result.user_id == user_id, Concept2Result.ended_at.isnot(None)
    ):
        monitor.setdefault(record.ended_at.date(), []).append(record)

    # Workouts that are already some Strava activity.
    taken: Set[Optional[int]] = set(known.values())

    def find_recorded(activity: Activity):
        """The session another device recorded at the same time."""
        around = [activity.day + timedelta(days=offset) for offset in (-1, 0, 1)]
        found = [
            record for day in around for record in watch.get(day, [])
            if abs(record.started_at - activity.started_at) <= SAME_START
        ] + [
            record for day in around for record in monitor.get(day, [])
            if activity.started_at < record.ended_at <= activity.ended_at + SAME_START
        ]
        found = [
            record for record in found
            if record.workout_id is None
            or workouts[record.workout_id].workout_type == activity.workout_type
        ]
        # One that's still here, if there is one, and the longest of those.
        return max(
            found, default=None,
            key=lambda r: workouts[r.workout_id].duration_minutes if r.workout_id else 0,
        )

    def find_alike(activity: Activity) -> List[Workout]:
        """The workout from the same day that this is, or the pieces of it."""
        free = [
            w for w in by_day.get((activity.workout_type, activity.day), []) if w.id not in taken
        ]
        scored = [
            # Minutes typed at the gym are often a guess, as for Garmin.
            (_apart(w.duration_minutes, w.distance_meters, activity, 0.5 if w.sets else 0.15, 0.05), w.id, w)
            for w in free
        ]
        scored = [s for s in scored if s[0] is not None]
        if scored:
            return [min(scored)[2]]
        # One entry for the day, where the app has each piece.
        total = sum(w.distance_meters or 0 for w in free)
        if len(free) > 1 and activity.meters and abs(total - activity.meters) <= 0.05 * activity.meters:
            return free
        return []

    items = []
    # Match everything that can be first, so that what's left over is compared
    # only with workouts that no other activity is.
    for activity in activities:
        item = Item(activity)
        items.append(item)
        if activity.id in known:
            item.status = "here"
            item.workout = workouts.get(known[activity.id])
            continue
        recorded = find_recorded(activity) if activity.recorded else None
        if recorded:
            item.status = "here"
            item.workout = workouts.get(recorded.workout_id)
            taken.add(recorded.workout_id)
            continue
        alike = find_alike(activity)
        if alike:
            item.status = "here"
            item.workout = max(alike, key=lambda w: (w.duration_minutes, w.id))
            taken.update(w.id for w in alike)

    earlier: Dict[Tuple[str, date], List[Activity]] = {}
    for item in items:
        activity = item.activity
        same_day = earlier.setdefault((activity.workout_type, activity.day), [])
        if item.status != "here":
            free = [
                w for w in by_day.get((activity.workout_type, activity.day), [])
                if w.id not in taken
            ]
            nearby = [
                w for offset in (-1, 1)
                for w in by_day.get((activity.workout_type, activity.day + timedelta(days=offset)), [])
                if w.id not in taken and w.distance_meters and activity.meters
                and _apart(w.duration_minutes, w.distance_meters, activity, 0.01, 0.005) is not None
            ]
            if free:
                item.reasons.append("same_day")
                item.workout = max(free, key=lambda w: (w.duration_minutes, w.id))
            elif nearby:
                item.reasons.append("next_day")
                item.workout = nearby[0]
            if any(
                _apart(other.minutes, other.meters, activity, 0.05, 0.02) is not None
                or (
                    other.recorded and activity.recorded
                    and abs(other.started_at - activity.started_at) <= SAME_START
                )
                for other in same_day
            ):
                item.reasons.append("repeated")
            if _is_too_fast(activity):
                item.reasons.append("too_fast")
            if item.reasons:
                item.status = "unclear"
        same_day.append(activity)
    return items


def import_activities(
    db: Session, user_id: int, activities: List[Activity], chosen: Set[int]
) -> int:
    """Add the chosen activities that aren't here yet. Returns how many.

    The caller commits.
    """
    # One at a time per user, and not during a Concept2 or Garmin sync.
    db.query(User.id).filter(User.id == user_id).with_for_update(key_share=True).one()
    known = {
        id for id, in
        db.query(StravaActivity.activity_id).filter(StravaActivity.user_id == user_id)
    }
    added = 0

    for item in review(db, user_id, activities):
        activity = item.activity
        if activity.id in known:
            continue
        if item.status == "here":
            workout = item.workout
            if workout and workout.strava_status is None:
                workout.strava_status = "matched"
        elif activity.id in chosen:
            workout = Workout(
                user_id=user_id,
                workout_type=activity.workout_type,
                duration_minutes=activity.minutes,
                distance_meters=activity.meters,
                # The user typed this one too, only in Strava.
                intensity_rpe=activity.rpe,
                notes=activity.notes,
                workout_date=activity.day,
                strava_status="imported",
            )
            db.add(workout)
            db.flush()
            added += 1
        else:
            continue
        db.add(StravaActivity(
            user_id=user_id,
            activity_id=activity.id,
            workout_id=workout.id if workout else None,
            started_at=activity.started_at if activity.recorded else None,
            ended_at=activity.ended_at if activity.recorded else None,
            duration_minutes=activity.minutes,
            distance_meters=activity.meters,
            average_heart_rate=activity.average_heart_rate,
            max_heart_rate=activity.max_heart_rate,
        ))

    refresh_estimates(db, user_id)
    return added
