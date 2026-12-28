"""Estimates the RPE of workouts that weren't given one.

Each estimate asks how close a workout was to the best the user could have
done for that long. The best comes from their other workouts, or from what's
typical for their profile if that's higher. Average heart rate is used too,
where a watch or monitor recorded it. A workout with neither gets a usual
value for its type.

These are rough numbers for adding up training load, not a measurement. An
RPE that the user typed is kept apart and never changed.

Sources:
- Fitness by age and sex: Cooper Clinic percentiles, as listed in
  https://pmc.ncbi.nlm.nih.gov/articles/PMC4919021
- Rowing: https://www.concept2.com/training/vo2max-calculator
- Running: Daniels and Gilbert's equations
- Biking: the ACSM leg cycling equation
- Best over other durations: Riegel's formula
- Maximum heart rate: Tanaka's formula, 208 - 0.7 x age
- Heart rate to RPE: roughly the American College of Sports Medicine's
  intensity table, moved from the 6 to 20 scale to this one
The step from share of best to RPE, and the usual values, are judgment calls.
"""
from bisect import bisect_left, bisect_right
from datetime import timedelta
from math import exp, log2, sqrt
from typing import NamedTuple, Optional

from sqlalchemy.orm import Session # type: ignore

from app.models.concept2 import Concept2Result
from app.models.garmin import GarminActivity
from app.models.strava import StravaActivity
from app.models.user import User
from app.models.workout import Workout

# VO2max in ml/kg/min by age, from 20 to 29 up to 70 to 79.
VO2MAX = {
    "male": {
        "low": (39.0, 37.8, 35.9, 32.8, 29.5, 26.9),
        "average": (43.9, 42.4, 40.1, 37.1, 33.8, 30.9),
        "good": (48.5, 47.0, 44.9, 41.8, 38.3, 35.2),
        "excellent": (54.0, 51.7, 49.6, 46.8, 42.7, 39.5),
    },
    "female": {
        "low": (33.0, 32.0, 30.2, 28.0, 25.1, 24.2),
        "average": (37.8, 36.7, 34.5, 31.4, 28.8, 27.6),
        "good": (42.4, 41.0, 38.6, 35.2, 32.3, 29.8),
        "excellent": (46.8, 45.3, 43.1, 38.8, 35.9, 32.5),
    },
}

# Nobody goes faster than this allows, so a workout that does is a mistake,
# such as a GPS jump.
WORLD_CLASS_VO2MAX = 85

# How much the best output drops as a workout gets longer. Riegel's formula
# gives it for speed. Power goes with speed cubed.
SPEED_FADE = 1 - 1 / 1.06
FADE = {"running": SPEED_FADE, "rowing": 3 * SPEED_FADE, "biking": 3 * SPEED_FADE}

# Bests are compared as if they had all lasted this many minutes.
REFERENCE_MINUTES = 20

# Shorter or longer workouts say little about the best at other durations.
BEST_MINUTES = (6, 150)

# Fitness changes, so only workouts this near in time are compared.
BEST_WINDOW = timedelta(days=180)

# From share of the best possible output to RPE. The top isn't 10, because
# the best on record may not have been all-out.
OUTPUT_CURVE = (
    (0.45, 1.5), (0.6, 2), (0.7, 3), (0.8, 4.3), (0.85, 5.3), (0.9, 6.5), (0.95, 8), (1, 9),
)

# From share of maximum heart rate to RPE.
HEART_RATE_CURVE = ((0.5, 1), (0.6, 1.5), (0.7, 2.5), (0.77, 3.5), (0.86, 5.5), (0.95, 8), (1, 10))

# People differ from the expected maximum by about 10 beats either way. A
# recorded maximum this far above it is more likely a mistake.
MAX_HEART_RATE_SLACK = 25

# Hills, wind and stops slow a workout down without making it easier, so heart
# rate counts for more than pace.
HEART_RATE_WEIGHT = 2

LIFTING_RPE = 5
RECOVERY_RPE = 2
STEADY_RPE = 4


class Entry(NamedTuple):
    workout: Workout
    average_heart_rate: Optional[float]
    max_heart_rate: Optional[float]
    rest_minutes: Optional[float]
    # A watch only guesses the distance of a row.
    distance_is_guess: bool = False


def usable_heart_rate(value) -> Optional[float]:
    """A heart rate from another app, or None if it's missing or impossible."""
    return float(value) if isinstance(value, (int, float)) and 30 <= value <= 250 else None


def has_profile(user: User) -> bool:
    return None not in (user.birth_year, user.sex, user.weight_kg, user.fitness_level)


def _interpolate(curve, x: float) -> float:
    if x <= curve[0][0]:
        return curve[0][1]
    for (x0, y0), (x1, y1) in zip(curve, curve[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return curve[-1][1]


def _at_reference(kind: str, output: float, minutes: float) -> float:
    """The output over the reference time that is as hard as this one."""
    return output * (minutes / REFERENCE_MINUTES) ** FADE[kind]


def expected_best(kind: str, vo2max: float, user: User) -> float:
    """Typical best output over the reference time for this VO2max.

    Meters per minute for running, watts for rowing and biking.
    """
    if kind == "running":
        minutes = REFERENCE_MINUTES
        share = 0.8 + 0.1894393 * exp(-0.012778 * minutes) + 0.2989558 * exp(-0.1932605 * minutes)
        # Solves share x vo2max = -4.6 + 0.182258 v + 0.000104 v^2 for v.
        return (
            -0.182258 + sqrt(0.182258 ** 2 + 4 * 0.000104 * (4.6 + share * vo2max))
        ) / (2 * 0.000104)

    if kind == "rowing":
        liters = vo2max * user.weight_kg / 1000
        minutes = (10.26 - liters) / 0.93 if user.sex == "female" else (10.7 - liters) / 0.9
        minutes = max(minutes, 5.5)  # About the world record for 2000 m.
        return _at_reference(kind, _watts(2000, minutes), minutes)

    watts = max(vo2max - 7, 1) * user.weight_kg / 10.8
    return _at_reference(kind, watts, 5)


def _watts(meters: float, minutes: float) -> float:
    """Concept2's formula for its rowing machines."""
    return 2.8 * (meters / (minutes * 60)) ** 3


def output(entry: Entry) -> Optional[float]:
    """How fast or powerful a workout was, or None if that can't be told."""
    workout = entry.workout
    kind, meters = workout.workout_type, workout.distance_meters
    if kind not in FADE or not meters:
        return None
    if kind == "running":
        return meters / workout.duration_minutes
    if kind == "biking":
        # On a BikeErg, and about the same on a flat road, 1000 m takes the
        # power that 500 m takes on a RowErg.
        return _watts(meters / 2, workout.duration_minutes)
    if entry.distance_is_guess:
        return None
    return _watts(meters, workout.duration_minutes)


def _usual_rpe(kind: str, minutes: float) -> Optional[float]:
    if kind == "lifting":
        return LIFTING_RPE
    if kind == "recovery":
        return RECOVERY_RPE
    if kind in FADE:
        return STEADY_RPE + (minutes > 90) + (minutes > 150)
    return None


def _heart_rate_rpe(entry: Entry, max_heart_rate: float) -> Optional[float]:
    # Lifting raises the heart rate too little for how hard it is.
    if not entry.average_heart_rate or entry.workout.workout_type not in FADE:
        return None
    rpe = _interpolate(HEART_RATE_CURVE, entry.average_heart_rate / max_heart_rate)
    # The same heart rate feels harder the longer it lasts.
    longer = log2(entry.workout.duration_minutes / 60)
    return rpe + min(max(longer, -0.5), 2)


def estimate(user: User, entries: list[Entry]) -> dict[int, Optional[float]]:
    """The estimated RPE of every workout, by workout id."""
    age_group = VO2MAX[user.sex][user.fitness_level]

    # Every good effort as (day, output over the reference time), by type.
    bests = {}
    ceilings = {}
    for kind in FADE:
        ceiling = ceilings[kind] = expected_best(kind, WORLD_CLASS_VO2MAX, user)
        efforts = []
        for entry in entries:
            minutes = entry.workout.duration_minutes
            if (
                entry.workout.workout_type != kind
                or entry.rest_minutes
                or not BEST_MINUTES[0] <= minutes <= BEST_MINUTES[1]
            ):
                continue
            done = output(entry)
            equivalent = done and _at_reference(kind, done, minutes)
            if equivalent and equivalent <= ceiling:
                efforts.append((entry.workout.workout_date, equivalent))
        efforts.sort()
        bests[kind] = ([day for day, _ in efforts], [value for _, value in efforts])

    recorded_max = [e.max_heart_rate for e in entries if e.max_heart_rate]

    estimates = {}
    for entry in entries:
        workout = entry.workout
        kind, minutes = workout.workout_type, workout.duration_minutes
        age = workout.workout_date.year - user.birth_year
        signals = []

        done = output(entry)
        if done and _at_reference(kind, done, minutes) <= ceilings[kind]:
            days, values = bests[kind]
            nearby = values[
                bisect_left(days, workout.workout_date - BEST_WINDOW):
                bisect_right(days, workout.workout_date + BEST_WINDOW)
            ]
            vo2max = age_group[min(max(age // 10 - 2, 0), 5)]
            best = max([expected_best(kind, vo2max, user), *nearby])
            # Rest makes a faster pace possible. The more there was, the shorter
            # the work counts as.
            effective = minutes * minutes / (minutes + (entry.rest_minutes or 0))
            signals.append(_interpolate(OUTPUT_CURVE, _at_reference(kind, done, effective) / best))

        expected_max = 208 - 0.7 * age
        max_heart_rate = max([
            expected_max,
            *(m for m in recorded_max if m <= expected_max + MAX_HEART_RATE_SLACK),
        ])
        from_heart_rate = _heart_rate_rpe(entry, max_heart_rate)
        if from_heart_rate is not None:
            signals += [from_heart_rate] * HEART_RATE_WEIGHT

        rpe = sum(signals) / len(signals) if signals else _usual_rpe(kind, minutes)
        # To the nearest half. Anything finer would look more certain than it is.
        estimates[workout.id] = rpe and min(max(round(rpe * 2) / 2, 1), 10)
    return estimates


def refresh_estimates(db: Session, user_id: int) -> bool:
    """Work out all of a user's estimates again. Returns whether any changed.

    One workout can change what the others are compared with, so call this
    after any change to workouts, heart rates or the profile. The caller
    commits.
    """
    db.flush()
    user = db.get(User, user_id)
    rows = db.query(Workout, Concept2Result, GarminActivity).outerjoin(
        Concept2Result, Concept2Result.workout_id == Workout.id
    ).outerjoin(
        GarminActivity, GarminActivity.workout_id == Workout.id
    ).filter(Workout.user_id == user_id).all()

    # Looked up apart, because several can be the same workout.
    from_strava = {}
    for record in db.query(StravaActivity).filter(
        StravaActivity.user_id == user_id, StravaActivity.workout_id.isnot(None)
    ).order_by(StravaActivity.activity_id):
        kept = from_strava.get(record.workout_id)
        if kept is None or not kept.average_heart_rate:
            from_strava[record.workout_id] = record

    entries = {}
    for workout, result, activity in rows:
        strava = from_strava.get(workout.id)
        # The monitor's numbers leave out the rest that a watch counts.
        monitor = next(
            (record for record in (result, activity, strava) if record and record.average_heart_rate),
            activity or strava,
        )
        recorded_by_watch = workout.garmin_status == "imported" or (
            workout.strava_status == "imported" and strava and strava.started_at
        )
        entries[workout.id] = Entry(
            workout,
            monitor.average_heart_rate if monitor else None,
            monitor.max_heart_rate if monitor else None,
            result.rest_minutes if result else None,
            workout.workout_type == "rowing"
            and bool(recorded_by_watch)
            and workout.concept2_status is None,
        )

    estimates = estimate(user, list(entries.values())) if has_profile(user) else {}
    changed = False
    for entry in entries.values():
        workout = entry.workout
        rpe = None if workout.intensity_rpe else estimates.get(workout.id)
        if workout.estimated_rpe != rpe:
            workout.estimated_rpe = rpe
            changed = True
    return changed
