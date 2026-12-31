"""The user's usual paces, test results and weights.

They come from what was logged lately, and anything the user types wins. The
plan takes its targets from them, so a suggestion looks like something the user
really does. Easy and hard sessions are kept apart, because one average of both
would be too fast for one and too slow for the other.

How far back to look, and how many workouts are enough, are judgment calls.
"""
from collections import defaultdict
from datetime import date, timedelta
from typing import NamedTuple, Optional

from app.effort import (
    LIFTING_MAX_REPS, OUTPUT_CURVE, SPEED_FADE, Entry, Target, _effective_minutes, _interpolate,
    _swap, targets,
)
from app.models.user import User
from app.models.workout import Workout

RECENT = timedelta(days=90)
# The most workouts one average is made of.
LATEST = 10
# With fewer than this, a number is only a guess and targets don't use it.
ENOUGH = 3

EASY_RPE, HARD_RPE = 4.5, 6
# Warm-ups say little about an easy pace.
EASY_FROM_MINUTES = 15

SPORTS = {"rowing": "row", "running": "run"}
PACES = ("easy_row", "hard_row", "easy_run", "hard_run")
# What a typed pace is for, as an RPE.
TYPED_RPE = {"easy": 3, "hard": 7}

TESTS = {"test_500": 500, "test_2000": 2000, "test_5000": 5000}
TEST_RPE = 7

# Meters a minute. Nobody holds this, so it's a mistake in the log.
TOO_FAST = 420

# How many of the strongest times lately make up an exercise's usual weight.
# Light and fast days would pull an average of the latest ones down.
LIFT_TIMES = 3
KG_PER_LB = 0.45359237


class Pace(NamedTuple):
    # Meters per minute, and what it was held for.
    speed: float
    minutes: Optional[float]
    rpe: float
    # None if the user typed it.
    count: Optional[int]


class Result(NamedTuple):
    minutes: float
    day: date


class Lift(NamedTuple):
    exercise: str
    weight_kg: float
    reps: int
    best_weight_kg: Optional[float]
    best_reps: Optional[int]
    count: Optional[int]
    # The last day it was done.
    last: Optional[date] = None


def typed_numbers(user: User) -> dict:
    return user.usual_numbers or {}


def _rpe(workout: Workout) -> Optional[float]:
    return workout.intensity_rpe or workout.estimated_rpe


def _speed(entry: Entry) -> Optional[float]:
    workout = entry.workout
    if workout.workout_type not in SPORTS or not workout.distance_meters or entry.distance_is_guess:
        return None
    speed = workout.distance_meters / workout.duration_minutes
    return speed if speed < TOO_FAST else None


def usual_paces(user: User, entries: list[Entry], day: date) -> dict[str, Pace]:
    found = defaultdict(list)
    for entry in sorted(entries, key=lambda e: e.workout.workout_date, reverse=True):
        workout, rpe, speed = entry.workout, _rpe(entry.workout), _speed(entry)
        if not speed or not rpe or not timedelta(0) <= day - workout.workout_date <= RECENT:
            continue
        if rpe <= EASY_RPE and workout.duration_minutes >= EASY_FROM_MINUTES:
            effort = "easy"
        elif rpe >= HARD_RPE:
            effort = "hard"
        else:
            continue
        key = f"{effort}_{SPORTS[workout.workout_type]}"
        if len(found[key]) < LATEST:
            minutes = _effective_minutes(workout.duration_minutes, entry.rest_minutes)
            found[key].append((speed, minutes, rpe))

    paces = {
        key: Pace(*(sum(values) / len(values) for values in zip(*rows)), len(rows))
        for key, rows in found.items() if rows
    }
    for key, typed in typed_numbers(user).items():
        if key in PACES:
            paces[key] = Pace(typed["speed"], None, TYPED_RPE[key.split("_")[0]], None)
    return paces


def test_results(user: User, entries: list[Entry]) -> dict[str, tuple[Result, Result, bool]]:
    """The latest and the best time for each distance, and whether the latest was typed."""
    found = {}
    for key, meters in TESTS.items():
        results = [
            Result(entry.workout.duration_minutes * meters / entry.workout.distance_meters,
                   entry.workout.workout_date)
            for entry in entries
            if entry.workout.workout_type == "rowing" and _speed(entry) and not entry.rest_minutes
            and abs(entry.workout.distance_meters - meters) <= meters * 0.005
            and (_rpe(entry.workout) or 0) >= TEST_RPE
        ]
        typed = typed_numbers(user).get(key)
        if typed:
            latest = Result(typed["minutes"], date.fromisoformat(typed["day"]))
            results.append(latest)
        elif results:
            latest = max(results, key=lambda r: r.day)
        if results:
            found[key] = (latest, min(results, key=lambda r: r.minutes), bool(typed))
    return found


def exercise_key(name: str) -> str:
    return " ".join(name.split()).lower()


def _strength(weight_kg: float, reps: float) -> float:
    """A one rep max by Epley's formula. Sets with the same one are about as hard."""
    return weight_kg * (1 + reps / 30)


def _hardest(one):
    return _strength(one.weight_kg, min(one.reps, LIFTING_MAX_REPS)), one.weight_kg


def usual_lifts(user: User, workouts: list[Workout], day: date) -> dict[str, Lift]:
    """What each exercise is usually done with, by its key. The latest one is first."""
    times = defaultdict(list)
    for workout in sorted(workouts, key=lambda w: (w.workout_date, w.id), reverse=True):
        if workout.workout_date > day:
            continue
        top = {}
        for one in workout.sets:
            key = exercise_key(one.exercise)
            if one.weight_kg and (key not in top or _hardest(one) > _hardest(top[key])):
                top[key] = one
        for key, one in top.items():
            times[key].append((workout.workout_date, one))

    lifts = {}
    for key, done in times.items():
        recent = [
            one for when, one in done if day - when <= RECENT and one.reps <= LIFTING_MAX_REPS
        ]
        if not recent:
            continue
        strongest = sorted((_strength(one.weight_kg, one.reps) for one in recent), reverse=True)
        strongest = strongest[:LIFT_TIMES]
        strength = sum(strongest) / len(strongest)
        best = max((one for _, one in done), key=lambda one: (one.weight_kg, one.reps))
        reps = recent[0].reps
        lifts[key] = Lift(
            recent[0].exercise, strength / (1 + reps / 30), reps, best.weight_kg, best.reps,
            len(strongest), done[0][0],
        )
    for key, typed in typed_numbers(user).items():
        if key.startswith("lift:"):
            before = lifts.get(key[5:])
            lifts[key[5:]] = Lift(
                typed["exercise"], typed["weight_kg"], typed["reps"],
                before.best_weight_kg if before else None, before.best_reps if before else None,
                None,
                # Only a step up or down that the user agreed to has a day.
                max(
                    date.fromisoformat(typed["day"]),
                    before.last if before and before.last else date.min,
                ) if "day" in typed else None,
            )
    return lifts


def plate_kg(unit: str) -> float:
    """The smallest change in weight, with a plate on each side of a bar."""
    return 5 * KG_PER_LB if unit == "lb" else 2.5


def weight_for(
    lift: Optional[Lift], reps: int, unit: str, spare: int = 0, share: float = 1
) -> Optional[float]:
    """The weight for this many reps, about as hard as usual, to a plate that exists.

    `spare` is how many more reps than usual should be left at the end. `share` is
    how much of the weight to use, for someone who should start lighter.
    """
    if lift is None:
        return None
    weight = _strength(lift.weight_kg, lift.reps) / (1 + (reps + spare) / 30) * share
    plate = plate_kg(unit)
    return round(max(round(weight / plate), 1) * plate, 3)


def personal_targets(user: User, entries: list[Entry], day: date):
    """Like app.effort.targets, but at the user's usual pace where that's known."""
    tests = [
        (date.fromisoformat(typed["day"]), TESTS[key], typed["minutes"])
        for key, typed in typed_numbers(user).items() if key in TESTS
    ]
    general = targets(user, entries, day, tests)
    paces = usual_paces(user, entries, day)
    share = _swap(OUTPUT_CURVE)

    def target(kind: str, rpe: float, minutes: float, rest_minutes: float = 0) -> Target:
        aim = general(kind, rpe, minutes, rest_minutes)
        # Close to all-out, bests say more than a usual pace.
        if kind not in SPORTS or rpe > 8:
            return aim
        usual = paces.get(f"{'hard' if rpe >= HARD_RPE else 'easy'}_{SPORTS[kind]}")
        if usual is None or usual.count is not None and usual.count < ENOUGH:
            return aim
        speed = usual.speed
        if usual.minutes:
            speed *= (usual.minutes / _effective_minutes(minutes, rest_minutes)) ** SPEED_FADE

        def at(level: float) -> float:
            # Power goes with speed cubed.
            power = 1 / 3 if kind == "rowing" else 1
            return speed * (_interpolate(share, level) / _interpolate(share, usual.rpe)) ** power

        return aim._replace(speed_low=at(rpe - 0.5), speed_high=at(rpe + 0.5))

    return target
