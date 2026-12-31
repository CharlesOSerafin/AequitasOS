"""Estimates the RPE of workouts that weren't given one.

Each estimate asks how close a workout was to the best the user could have
done for that long. The best comes from their other workouts, or from what's
typical for their profile if that's higher. Average heart rate is used too,
where a watch or monitor recorded it. Lifting is judged by how close the sets
were to the user's best on the same exercises. A workout with none of these
gets a usual value for its type.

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
- One rep max: Epley's formula
- Heart rate to RPE: roughly the American College of Sports Medicine's
  intensity table, moved from the 6 to 20 scale to this one
The steps from share of best to RPE, the usual values, the typical resting
heart rate and the weights are judgment calls.
"""
from bisect import bisect_left, bisect_right
from collections import defaultdict
from datetime import date, timedelta
from math import exp, log2, sqrt
from typing import NamedTuple, Optional

from sqlalchemy.orm import Session, selectinload # type: ignore

from app.models.concept2 import Concept2Result
from app.models.garmin import GarminActivity
from app.models.lifting_set import LiftingSet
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

# A sensor on the wrist can jump far too high for a moment. So a recorded
# maximum only counts if another workout came this close to it.
MAX_HEART_RATE_MATCH = 5

# The heart rate curve is for someone who rests at this rate. For anyone else,
# the span between resting and maximum is stretched to fit it.
TYPICAL_RESTING_HEART_RATE = 65

# How much pace and heart rate count. Hills, wind and stops slow a workout down
# without making it easier, so heart rate counts for more. In intervals it lags
# behind the work and drops in the rest, so pace does. In one study of skiers
# it agreed with RPE much less in hard sessions than in easy ones:
# https://pmc.ncbi.nlm.nih.gov/articles/PMC11155691/
STEADY_WEIGHTS = (1, 2)
INTERVAL_WEIGHTS = (2, 1)

# From a set's share of the best on that exercise, both as one rep maxes, to
# the RPE of a workout made of such sets. The top isn't 10, because the best on
# record may not have been all-out.
LIFTING_CURVE = ((0.5, 2.5), (0.7, 4), (0.8, 5), (0.9, 6.5), (1, 8))

# With an exercise in fewer workouts than this, a best says little.
LIFTING_HISTORY = 3

# Epley's formula gets unreliable with more reps.
LIFTING_MAX_REPS = 12

# How far an answer of easier or harder moves an estimate. About how far off
# estimates like these tend to be: https://pmc.ncbi.nlm.nih.gov/articles/PMC11622056/
ANSWER_STEP = 1
ANSWERS = {"easier": -ANSWER_STEP, "right": 0, "harder": ANSWER_STEP}

# The parts of the account that estimates depend on.
PROFILE_FIELDS = {
    "birth_year", "sex", "weight_kg", "fitness_level", "max_heart_rate", "resting_heart_rate",
}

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


class Estimate(NamedTuple):
    rpe: Optional[float]
    source: Optional[str]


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


def _expected_max(user: User, year: int) -> float:
    return 208 - 0.7 * (year - user.birth_year)


def _max_heart_rate(user: User, year: int, recorded: list[float]) -> float:
    """The maximum to use. `recorded` has the highest reading of each workout."""
    if user.max_heart_rate:
        return user.max_heart_rate
    expected = _expected_max(user, year)
    highest = sorted(m for m in recorded if m <= expected + MAX_HEART_RATE_SLACK)
    confirmed = [
        lower for lower, higher in zip(highest, highest[1:])
        if higher - lower <= MAX_HEART_RATE_MATCH
    ]
    return max([expected, *confirmed])


def _resting_heart_rate(user: User) -> Optional[float]:
    return user.resting_heart_rate or user.garmin_resting_heart_rate


def _heart_rate_rpe(
    entry: Entry, max_heart_rate: float, resting: Optional[float]
) -> Optional[float]:
    # Lifting raises the heart rate too little for how hard it is.
    if not entry.average_heart_rate or entry.workout.workout_type not in FADE:
        return None
    heart_rate = entry.average_heart_rate
    if resting:
        used = (heart_rate - resting) / (max_heart_rate - resting)
        typical = TYPICAL_RESTING_HEART_RATE
        heart_rate = typical + used * (max_heart_rate - typical)
    rpe = _interpolate(HEART_RATE_CURVE, heart_rate / max_heart_rate)
    # The same heart rate feels harder the longer it lasts.
    longer = log2(entry.workout.duration_minutes / 60)
    return rpe + min(max(longer, -0.5), 2)


def _one_rep_max(lifting_set: LiftingSet) -> Optional[float]:
    if not lifting_set.weight_kg or lifting_set.reps > LIFTING_MAX_REPS:
        return None
    if lifting_set.reps == 1:
        return lifting_set.weight_kg
    return lifting_set.weight_kg * (1 + lifting_set.reps / 30)


def _lifts(workout: Workout) -> list[tuple[str, float]]:
    """The exercise and one rep max of every set that has one."""
    return [
        (s.exercise.lower(), one_rep_max)
        for s in workout.sets if (one_rep_max := _one_rep_max(s))
    ]


def _lifting_rpes(entries: list[Entry]) -> dict[int, float]:
    """The RPE of lifting workouts whose sets can be judged, by workout id."""
    history = defaultdict(list)
    for entry in entries:
        best = {}
        for exercise, one_rep_max in _lifts(entry.workout):
            best[exercise] = max(one_rep_max, best.get(exercise, 0))
        for exercise, one_rep_max in best.items():
            history[exercise].append((entry.workout.workout_date, one_rep_max))

    rpes = {}
    for entry in entries:
        workout = entry.workout
        shares = []
        for exercise, one_rep_max in _lifts(workout):
            nearby = [
                best for day, best in history[exercise]
                if abs(day - workout.workout_date) <= BEST_WINDOW
            ]
            if len(nearby) >= LIFTING_HISTORY:
                shares.append(one_rep_max / max(nearby))
        # A few sets don't stand for the whole workout.
        if not shares or len(shares) * 2 < len(workout.sets):
            continue
        # The harder half, so that warm-up sets don't make it look easy.
        shares.sort(reverse=True)
        hardest = shares[:(len(shares) + 1) // 2]
        rpes[workout.id] = _interpolate(LIFTING_CURVE, sum(hardest) / len(hardest))
    return rpes


def _find_bests(user: User, entries: list[Entry]) -> dict[str, tuple[list, list]]:
    """Every good effort's day and output over the reference time, by type."""
    bests = {}
    for kind in FADE:
        ceiling = expected_best(kind, WORLD_CLASS_VO2MAX, user)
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
    return bests


def _best(user: User, bests, kind: str, day: date) -> float:
    """The best output over the reference time around this day."""
    days, values = bests[kind]
    nearby = values[
        bisect_left(days, day - BEST_WINDOW):bisect_right(days, day + BEST_WINDOW)
    ]
    age = day.year - user.birth_year
    vo2max = VO2MAX[user.sex][user.fitness_level][min(max(age // 10 - 2, 0), 5)]
    return max([expected_best(kind, vo2max, user), *nearby])


def _effective_minutes(minutes: float, rest_minutes: Optional[float]) -> float:
    # Rest makes a faster pace possible. The more there was, the shorter the
    # work counts as.
    return minutes * minutes / (minutes + (rest_minutes or 0))


def estimate(user: User, entries: list[Entry]) -> dict[int, Estimate]:
    """The estimated RPE of every workout, by workout id."""
    bests = _find_bests(user, entries)
    # A pace above this is a mistake, and says nothing.
    ceilings = {kind: expected_best(kind, WORLD_CLASS_VO2MAX, user) for kind in FADE}
    recorded_max = [e.max_heart_rate for e in entries if e.max_heart_rate]
    resting = _resting_heart_rate(user)
    lifting = _lifting_rpes(entries)

    estimates = {}
    for entry in entries:
        workout = entry.workout
        kind, minutes = workout.workout_type, workout.duration_minutes
        pace_weight, heart_rate_weight = INTERVAL_WEIGHTS if entry.rest_minutes else STEADY_WEIGHTS
        signals = []
        source = []

        done = output(entry)
        if done and _at_reference(kind, done, minutes) <= ceilings[kind]:
            best = _best(user, bests, kind, workout.workout_date)
            effective = _effective_minutes(minutes, entry.rest_minutes)
            from_pace = _interpolate(OUTPUT_CURVE, _at_reference(kind, done, effective) / best)
            signals += [from_pace] * pace_weight
            source.append("pace")

        max_heart_rate = _max_heart_rate(user, workout.workout_date.year, recorded_max)
        from_heart_rate = _heart_rate_rpe(entry, max_heart_rate, resting)
        if from_heart_rate is not None:
            signals += [from_heart_rate] * heart_rate_weight
            source.append("heart_rate")

        if workout.id in lifting:
            signals.append(lifting[workout.id])
            source.append("sets")

        rpe = sum(signals) / len(signals) if signals else _usual_rpe(kind, minutes)
        if rpe is None:
            estimates[workout.id] = Estimate(None, None)
            continue
        rpe += ANSWERS.get(workout.estimate_answer, 0)
        # To the nearest half. Anything finer would look more certain than it is.
        estimates[workout.id] = Estimate(
            min(max(round(rpe * 2) / 2, 1), 10), "_".join(source) or "usual"
        )
    return estimates


def heart_rates(db: Session, user: User) -> dict:
    """The heart rates that estimates use for a workout today."""
    found = dict(max=None, max_from=None, resting=_resting_heart_rate(user), resting_from=None)
    if found["resting"]:
        found["resting_from"] = "typed" if user.resting_heart_rate else "garmin"
    if user.max_heart_rate:
        found.update(max=user.max_heart_rate, max_from="typed")
    elif user.birth_year:
        year = date.today().year
        # One per workout, so that a session in both apps can't confirm itself.
        # As in the estimates, the monitor's numbers win.
        recorded = {}
        for table in (GarminActivity, Concept2Result):
            recorded.update(
                db.query(table.workout_id, table.max_heart_rate).filter(
                    table.user_id == user.id,
                    table.workout_id.isnot(None),
                    table.average_heart_rate.isnot(None),
                )
            )
        best = _max_heart_rate(user, year, [value for value in recorded.values() if value])
        expected = _expected_max(user, year)
        found.update(max=round(best), max_from="recorded" if best > expected else "age")
    return found


class Target(NamedTuple):
    """What an RPE should look like. Speeds are in meters per minute."""
    speed_low: Optional[float] = None
    speed_high: Optional[float] = None
    heart_rate_low: Optional[float] = None
    heart_rate_high: Optional[float] = None


def _swap(curve):
    return [(y, x) for x, y in curve]


def targets(user: User, entries: list[Entry], day: date, tests: list[tuple] = ()):
    """A function from a planned workout to its Target.

    It runs the same formulas as the estimates the other way around, so a
    workout done at its target gets about the RPE that was planned. `tests` are
    rowing results that aren't in the log, as a day, meters and minutes.
    """
    if not has_profile(user):
        return lambda kind, rpe, minutes, rest_minutes=0: Target()
    bests = _find_bests(user, entries)
    ceiling = expected_best("rowing", WORLD_CLASS_VO2MAX, user)
    typed = [
        (when, _at_reference("rowing", _watts(meters, minutes), minutes))
        for when, meters, minutes in tests if minutes >= BEST_MINUTES[0]
    ]
    rows = sorted([*zip(*bests["rowing"]), *(t for t in typed if t[1] <= ceiling)])
    bests["rowing"] = ([when for when, _ in rows], [best for _, best in rows])
    max_heart_rate = _max_heart_rate(
        user, day.year, [e.max_heart_rate for e in entries if e.max_heart_rate]
    )
    resting = _resting_heart_rate(user)

    def speed(kind: str, rpe: float, effective: float) -> float:
        share = _interpolate(_swap(OUTPUT_CURVE), rpe)
        output = share * _best(user, bests, kind, day)
        output /= (effective / REFERENCE_MINUTES) ** FADE[kind]
        if kind == "running":
            return output
        return 60 * (output / 2.8) ** (1 / 3)

    def heart_rate(rpe: float, minutes: float) -> float:
        rpe -= min(max(log2(minutes / 60), -0.5), 2)
        found = _interpolate(_swap(HEART_RATE_CURVE), rpe) * max_heart_rate
        if resting:
            typical = TYPICAL_RESTING_HEART_RATE
            used = (found - typical) / (max_heart_rate - typical)
            found = resting + used * (max_heart_rate - resting)
        return found

    def target(kind: str, rpe: float, minutes: float, rest_minutes: float = 0) -> Target:
        if kind not in FADE:
            return Target()
        low, high = rpe - 0.5, rpe + 0.5
        speeds = heart_rates = (None, None)
        # Wind and hills make a bike's speed say little.
        if kind != "biking":
            effective = _effective_minutes(minutes, rest_minutes)
            speeds = (speed(kind, low, effective), speed(kind, high, effective))
        # In intervals it lags too far behind to aim for.
        if not rest_minutes:
            heart_rates = (round(heart_rate(low, minutes)), round(heart_rate(high, minutes)))
        return Target(*speeds, *heart_rates)

    return target


def load_entries(db: Session, user_id: int) -> dict[int, Entry]:
    """All of a user's workouts with what other apps recorded, by workout id."""
    rows = db.query(Workout, Concept2Result, GarminActivity).outerjoin(
        Concept2Result, Concept2Result.workout_id == Workout.id
    ).outerjoin(
        GarminActivity, GarminActivity.workout_id == Workout.id
    ).options(selectinload(Workout.sets)).filter(Workout.user_id == user_id).all()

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
    return entries


def refresh_estimates(db: Session, user_id: int) -> bool:
    """Work out all of a user's estimates again. Returns whether any changed.

    One workout can change what the others are compared with, so call this
    after any change to workouts, heart rates or the profile. The caller
    commits.
    """
    db.flush()
    user = db.get(User, user_id)
    entries = load_entries(db, user_id)

    estimates = estimate(user, list(entries.values())) if has_profile(user) else {}
    changed = False
    for entry in entries.values():
        workout = entry.workout
        found = None if workout.intensity_rpe else estimates.get(workout.id)
        rpe, source = found or (None, None)
        if (workout.estimated_rpe, workout.estimated_from) != (rpe, source):
            workout.estimated_rpe, workout.estimated_from = rpe, source
            changed = True
    return changed
