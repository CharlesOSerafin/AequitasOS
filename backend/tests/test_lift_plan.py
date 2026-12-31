"""The app's own lifts, for a made-up rower."""
from datetime import date, timedelta

import pytest

from app import lifting, plan
from app.models.lifting_set import LiftingSet
from app.models.user import User
from app.models.workout import Workout
from app.usual import Lift, usual_lifts
from tests.test_plan import MONDAY, hard, lifts as lifts_of, propose, team

DAY = timedelta(days=1)
SLOTS = [
    f"{light}{quick}lift_{letter}"
    for light in ("", "light_") for quick in ("", "quick_") for letter in "ab"
]
PLATE = 2.5


def lift(weight, reps=5, count=3, last=MONDAY, name="Back squat"):
    return Lift(name, weight, reps, weight, reps, count, last)


def weights(slot, stage, known, day=MONDAY):
    return {s["exercise"]: s["weight_kg"] for s in lifting.sets_for(slot, stage, known, "kg", day)}


@pytest.mark.parametrize("stage", lifting.ORDER)
@pytest.mark.parametrize("slot", SLOTS)
def test_every_lift_fits_what_is_published(slot, stage):
    sets = lifting.sets_for(slot, stage, {"clean": lift(80)}, "kg", MONDAY)
    names = [s["exercise"] for s in sets]
    per = [names.count(name) for name in dict.fromkeys(names)]
    assert all(2 <= count <= 6 for count in per)
    assert all(s["reps"] <= 12 for s in sets)
    # About 3 minutes a set, after warming up.
    assert len(sets) * 3 <= plan.SLOTS[slot].minutes
    detail, why, source = lifting.describe(slot, stage, sets)
    assert detail and why and source.startswith("https://")
    if "quick" not in slot and slot.endswith("a"):
        assert names[0] == "Power clean"


def test_the_stages_follow_each_other():
    user = User(plan_start=MONDAY)
    found = [
        lifting.stage_of(user, MONDAY + n * plan.WEEK, "easy", False) for n in range(16)
    ]
    assert found == ["build"] * 4 + ["strength"] * 4 + ["power"] * 4 + ["build"] * 4
    assert lifting.stage_of(user, MONDAY, "easy", True) == "power"
    assert lifting.stage_of(user, MONDAY + 5 * plan.WEEK, "return", False) == "build"


def test_weights_go_up_through_the_stages():
    known = {"back squat": lift(100)}
    build, strength = (weights("lift_a", s, known)["Back squat"] for s in ("build", "strength"))
    assert build < strength == 100
    assert weights("light_lift_a", "strength", known)["Back squat"] < strength


@pytest.mark.parametrize("known, share", [
    (lift(100), 1), (lift(100, count=1), 0.9), (lift(100, count=None), 1),
    (lift(100, last=MONDAY - 30 * DAY), 0.9), (lift(100, last=MONDAY - 60 * DAY), 0.8),
])
def test_little_history_or_time_away_starts_lighter(known, share):
    assert weights("lift_a", "strength", {"back squat": known})["Back squat"] == 100 * share


def test_another_name_counts_and_cleans_are_only_for_who_does_them():
    found = weights("lift_a", "strength", {"squat": lift(100), "hang clean": lift(80)})
    assert found["Back squat"] == 100 and found["Power clean"] == 80
    without = lifting.sets_for("lift_a", "strength", {}, "kg", MONDAY)
    assert without[0]["exercise"] == "Box jump"
    assert lifting.NO_WEIGHT in lifting.describe("lift_a", "strength", without)[0]


def test_following_the_plan_never_makes_it_lighter():
    """Fast and light days are easy on purpose, and must not lower the next weights."""
    logged = [
        Workout(id=n, workout_type="lifting", workout_date=MONDAY - n * 7 * DAY, sets=[
            LiftingSet(exercise="Back squat", reps=5, weight_kg=100),
        ]) for n in (1, 2, 3)
    ]
    user = User(plan_start=MONDAY)
    for week in range(12):
        day = MONDAY + week * plan.WEEK
        kind = plan.CYCLE[week % 4][0]
        stage = lifting.stage_of(user, day, kind, False)
        slot = "light_lift_a" if kind == "easy" else "lift_a"
        known = usual_lifts(user, logged, day)
        assert weights("lift_a", "strength", known, day)["Back squat"] >= 100 - PLATE
        logged.append(Workout(
            id=100 + week, workout_type="lifting", workout_date=day,
            sets=[LiftingSet(**s) for s in lifting.sets_for(slot, stage, known, "kg", day)],
        ))


def test_a_lift_before_a_hard_day_is_light():
    everyday = [team(day, rpe=7) for day in range(6)]
    found = propose(team=everyday, kind="hard", user=User(weekly_hours=20, plan_start=MONDAY))
    assert lifts_of(found) and all(w.slot.startswith("light") for w in lifts_of(found))
    usual = propose(kind="hard")
    days = {w.planned_date for w in hard(usual)}
    for workout in lifts_of(usual):
        near = {workout.planned_date, workout.planned_date + DAY} & days
        assert workout.slot.startswith("light") == bool(near)


def test_days_away_are_whole_dates():
    assert lifting.start_share(lift(100, last=date(2030, 1, 1)), date(2030, 1, 22)) == 1


def did(id, day, *sets, slot="lift_a", stage="strength", rpe=None):
    return lifting.Done(Workout(
        id=id, workout_type="lifting", workout_date=day, intensity_rpe=rpe,
        sets=[LiftingSet(exercise=e, reps=r, weight_kg=w) for e, r, w, n in sets for _ in range(n)],
    ), slot, stage)


def steps(*history, user=None, day=MONDAY):
    user = user or User(weight_unit="kg")
    known = usual_lifts(user, [d.workout for d in history], day)
    return {s.exercise: (s.direction, s.from_kg, s.to_kg)
            for s in lifting.find_steps(user, list(history), known, day)}


def test_every_rep_made_offers_a_small_step():
    done = did(1, MONDAY, ("squat", 5, 100, 4), ("Bench pull", 5, 70, 4), ("Romanian deadlift", 8, 80, 1))
    # The deadlift had a set less than planned.
    assert steps(done) == {"Back squat": ("up", 100, 105), "Bench pull": ("up", 70, 72.5)}
    pounds = lifting.find_steps(
        User(weight_unit="lb"), [did(1, MONDAY, ("Bench pull", 5, 68.039, 4))],
        {}, MONDAY,
    )
    assert pounds[0].to_kg / lifting.plate_kg("lb") == pytest.approx(31, abs=0.01)


@pytest.mark.parametrize("changes, day", [
    ({"rpe": 9}, MONDAY), ({"stage": "power"}, MONDAY), ({"slot": "light_lift_a"}, MONDAY),
    ({}, MONDAY + 8 * DAY),
])
def test_no_step_after_a_hard_fast_light_or_old_lift(changes, day):
    assert steps(did(1, MONDAY, ("Back squat", 5, 100, 4), **changes), day=day) == {}


def test_missing_once_holds_and_twice_backs_off():
    missed = [("Back squat", 5, 100, 3), ("Back squat", 3, 100, 1)]
    good = [("Back squat", 5, 100, 4)]
    now, before = did(2, MONDAY, *missed), MONDAY - 7 * DAY
    assert steps(now) == {} == steps(now, did(1, before, *good))
    # A light day in between doesn't count.
    light = did(3, MONDAY - 3 * DAY, ("Back squat", 5, 80, 2), slot="light_lift_a")
    first = did(4, before - 7 * DAY, *good)
    assert steps(now, light, did(1, before, *missed), first) == {"Back squat": ("down", 100, 95)}


@pytest.mark.parametrize("stage", ["build", "strength"])
@pytest.mark.parametrize("slot", ["lift_a", "lift_b"])
def test_a_step_is_what_the_next_plan_asks_for(stage, slot):
    names = {name: 60 for name, _ in lifting.LIFTS[slot]}
    sets = [
        (name, getattr(lifting.STAGES[stage], role)[1], names[name], 4)
        for name, role in lifting.LIFTS[slot]
    ]
    user, done = User(weight_unit="kg"), did(1, MONDAY, *sets, slot=slot, stage=stage)
    found = lifting.find_steps(user, [done], {}, MONDAY)
    assert len(found) == 4
    for step in found:
        lifting.take_step(user, step, stage, True, MONDAY)
    known = usual_lifts(user, [done.workout], MONDAY)
    assert weights(slot, stage, known) == {s.exercise: s.to_kg for s in found}
    assert lifting.find_steps(user, [done], known, MONDAY) == []
    # After six weeks away it's lighter again.
    assert all(
        w < names[name] for name, w in weights(slot, stage, known, MONDAY + 50 * DAY).items()
    )


def test_turning_a_step_down_keeps_the_weight():
    user, done = User(weight_unit="kg"), did(1, MONDAY, ("Back squat", 5, 100, 4))
    [step] = lifting.find_steps(user, [done], {}, MONDAY)
    lifting.take_step(user, step, "strength", False, MONDAY)
    assert "lift:back squat" not in user.usual_numbers
    assert steps(done, user=user) == {}
