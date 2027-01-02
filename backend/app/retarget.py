"""Moves the paces of hard rows that are planned already to what's known now.

A plan keeps the paces it was made with, so a new test would otherwise only
change the weeks planned after it.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session # type: ignore

from app.effort import load_entries
from app.models.plan import PlannedWorkout, PlanWeek
from app.models.user import User
from app.models.workout import Workout
from app.plan import HARD_RPE, SLOTS
from app.usual import personal_targets

# A race sets the pace of its own sessions.
HARD_SLOTS = {
    name for name, slot in SLOTS.items()
    if slot.work_minutes and slot.rpe >= HARD_RPE and not name.startswith("race")
}


def update_paces(db: Session, user: User) -> None:
    """Call after a change to workouts or tests. The caller commits."""
    db.flush()
    today = datetime.now(timezone.utc).date()
    entries = list(load_entries(db, user.id).values())
    planned = db.query(PlannedWorkout).join(PlanWeek).filter(
        PlanWeek.user_id == user.id, PlannedWorkout.planned_date >= today,
    ).all()
    done = {
        day for day, in db.query(Workout.workout_date).filter(
            Workout.user_id == user.id, Workout.workout_type == "rowing",
            Workout.workout_date >= today,
        )
    }
    # A test can be from the user's own day, which may be ahead of UTC.
    target = personal_targets(user, entries, today + timedelta(days=1))

    def moved(fields: dict) -> dict:
        if fields["slot"] not in HARD_SLOTS or fields["workout_type"] != "rowing":
            return fields
        slot = SLOTS[fields["slot"]]
        aim = target("rowing", slot.rpe, slot.work_minutes, slot.rest_minutes)
        return {**fields, "speed_low": aim.speed_low, "speed_high": aim.speed_high}

    for workout in planned:
        first = workout.original
        # What was done today was done at the pace that was shown.
        if workout.planned_date in done or first and first["slot"].startswith("race"):
            continue
        new = moved({
            name: getattr(workout, name)
            for name in ("slot", "workout_type", "speed_low", "speed_high")
        })
        workout.speed_low, workout.speed_high = new["speed_low"], new["speed_high"]
        if first:
            workout.original = moved(first)
