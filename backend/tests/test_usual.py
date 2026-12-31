"""Usual paces, tests and weights, for a made-up person."""
from datetime import date, timedelta

import pytest

from app import plan, usual
from app.effort import Entry, targets
from app.models.lifting_set import LiftingSet
from app.models.user import User
from app.models.workout import Workout
from tests.test_plan import DAY, NEXT, TODAY, make, ready  # noqa: F401

PERSON = dict(birth_year=1990, sex="male", weight_kg=80, fitness_level="average")
NOW = date(2030, 1, 7)


def entry(ago, minutes, meters, rpe, type="rowing", rest=None, guess=False):
    workout = Workout(
        id=ago, workout_type=type, duration_minutes=minutes, distance_meters=meters,
        intensity_rpe=rpe, workout_date=NOW - ago * DAY,
    )
    return Entry(workout, None, None, rest, guess)


def lift(ago, *sets):
    return Workout(id=ago, workout_type="lifting", duration_minutes=45, workout_date=NOW - ago * DAY, sets=[
        LiftingSet(exercise=exercise, reps=reps, weight_kg=weight) for exercise, reps, weight in sets
    ])


def test_easy_and_hard_are_kept_apart():
    paces = usual.usual_paces(User(), [
        entry(1, 50, 10000, 3), entry(2, 50, 11000, 4), entry(3, 20, 5000, 7),
        entry(4, 10, 2500, 3),  # A warm-up.
        entry(5, 50, 11000, 5),  # In between.
        entry(6, 50, 15000, 3, guess=True),  # A watch's idea of a row.
        entry(200, 50, 5000, 3),  # Long ago.
        entry(7, 30, 6000, 3, type="running"),
    ], NOW)
    assert {key: (round(p.speed), p.count) for key, p in paces.items()} == {
        "easy_row": (210, 2), "hard_row": (250, 1), "easy_run": (200, 1),
    }


def test_targets_follow_the_usual_pace_once_there_is_enough():
    user = User(**PERSON)
    slow = [entry(n, 50, 9000, 3) for n in range(1, 4)]
    general = targets(user, slow, NOW)("rowing", 3, 50)
    few = usual.personal_targets(user, slow[:2], NOW)("rowing", 3, 50)
    assert few == targets(user, slow[:2], NOW)("rowing", 3, 50)
    aim = usual.personal_targets(user, slow, NOW)("rowing", 3, 50)
    assert aim.speed_low < 180 < aim.speed_high < general.speed_low
    assert aim[2:] == general[2:]
    # A longer one is a bit slower, and a harder one faster.
    longer = usual.personal_targets(user, slow, NOW)("rowing", 3, 90)
    assert longer.speed_high < aim.speed_high
    assert usual.personal_targets(user, slow, NOW)("rowing", 4, 50).speed_low > aim.speed_low
    # Hard sessions don't follow the easy ones.
    assert usual.personal_targets(user, slow, NOW)("rowing", 7, 20, 12) == targets(user, slow, NOW)(
        "rowing", 7, 20, 12
    )


def test_what_the_user_types_wins():
    user = User(**PERSON, usual_numbers={"easy_row": {"speed": 230}})
    slow = [entry(n, 50, 9000, 3) for n in range(1, 6)]
    aim = usual.personal_targets(user, slow, NOW)("rowing", 3, 50)
    assert aim.speed_low < 230 < aim.speed_high
    # Also with nothing else known.
    aim = usual.personal_targets(User(usual_numbers=user.usual_numbers), [], NOW)("rowing", 3, 50)
    assert aim.speed_low < 230 < aim.speed_high and aim.heart_rate_low is None


def test_a_typed_test_changes_hard_targets():
    fast = User(**PERSON, usual_numbers={"test_2000": {"minutes": 6.2, "day": str(NOW)}})
    assert usual.personal_targets(fast, [], NOW)("rowing", 7, 20).speed_low > (
        usual.personal_targets(User(**PERSON), [], NOW)("rowing", 7, 20).speed_low
    )


def test_tests_are_only_the_all_out_ones():
    entries = [
        entry(30, 7.0, 2000, 9), entry(10, 7.2, 2000, 9), entry(5, 10, 2000, 3), entry(4, 20, 5000, 9, rest=5),
    ]
    results = usual.test_results(User(), entries)
    assert list(results) == ["test_2000"]
    latest, best, typed = results["test_2000"]
    assert (latest.minutes, best.minutes, typed) == (7.2, 7.0, False)


def test_usual_weights():
    lifts = usual.usual_lifts(User(), [
        lift(3, ("Back squat", 5, 60), ("Back Squat", 5, 100), ("Plank", 1, None)),
        lift(6, ("back squat", 5, 110)),
        lift(300, ("Back squat", 1, 150), ("Curl", 8, 20)),
    ], NOW)
    assert list(lifts) == ["back squat"]
    squat = lifts["back squat"]
    assert (squat.weight_kg, squat.reps, squat.count) == (pytest.approx(105), 5, 2)
    assert (squat.best_weight_kg, squat.best_reps) == (150, 1)
    assert usual.weight_for(squat, 5, "kg") == 105
    # Fewer reps weigh more, and lighter days less.
    assert usual.weight_for(squat, 3, "kg") > 105 > usual.weight_for(squat, 5, "kg", spare=2)
    pounds = usual.weight_for(squat, 5, "lb") / usual.KG_PER_LB
    assert pounds % 5 == pytest.approx(0, abs=0.01) or pounds % 5 == pytest.approx(5, abs=0.01)
    assert usual.weight_for(None, 5, "kg") is None


# The API

def put(client, headers, **data):
    return client.put("/me/usual", json=data, headers=headers)


def test_typing_and_removing_numbers(client, alice, bob):
    assert client.get("/me/usual", headers=alice).json() == {"paces": [], "tests": [], "lifts": [], "enough": 3}
    assert put(client, alice, key="easy_row", speed=200).json()["paces"] == [
        {"key": "easy_row", "speed": 200, "count": None}
    ]
    test = put(client, alice, key="test_2000", minutes=7).json()["tests"][0]
    assert test["typed"] and test["latest_minutes"] == test["best_minutes"] == 7
    lifted = put(client, alice, key="lift:", exercise=" Bench  pull", weight_kg=70, reps=6).json()["lifts"]
    assert [(one["key"], one["exercise"], one["weight_kg"]) for one in lifted] == [
        ("lift:bench pull", "Bench pull", 70)
    ]
    assert set(client.get("/me/export", headers=alice).json()["usual_numbers"]) == {
        "easy_row", "test_2000", "lift:bench pull",
    }
    assert client.get("/me/usual", headers=bob).json()["paces"] == []
    for key in ("easy_row", "test_2000", "lift:bench pull"):
        last = put(client, alice, key=key).json()
    assert last == {"paces": [], "tests": [], "lifts": [], "enough": 3}


@pytest.mark.parametrize("data, status", [
    ({"key": "other", "speed": 200}, 400), ({"key": "easy_row", "speed": 5000}, 422),
    ({"key": "test_2000", "minutes": 2}, 400), ({"key": "lift:", "weight_kg": 5, "reps": 5}, 400),
    ({"key": "lift:x", "weight_kg": 5, "reps": 50}, 422),
])
def test_bad_numbers_are_refused(client, alice, data, status):
    assert put(client, alice, **data).status_code == status


def test_the_plan_uses_them(client, ready):  # noqa: F811
    client.patch("/me", json={"plan_start": str(NEXT - plan.WEEK)}, headers=ready)
    put(client, ready, key="easy_row", speed=200)
    client.post("/workouts/", headers=ready, json={
        "workout_type": "lifting", "duration_minutes": 45, "workout_date": str(TODAY - DAY),
        "sets": [{"exercise": "Back squat", "reps": 5, "weight_kg": 100}] * 3,
    })
    workouts = make(client, ready, focus="rowing").json()["workouts"]
    row = next(w for w in workouts if w["workout_type"] == "rowing" and w["rpe"] == 3)
    assert row["speed_low"] < 200 < row["speed_high"]
    assert row["distance_meters"] == pytest.approx(row["minutes"] * 200, abs=300)
    squats = [s for w in workouts for s in w["sets"] if s["exercise"] == "Back squat"]
    # 8 reps with 3 left, and 10% off for a lift that's only been done once.
    assert squats and {s["weight_kg"] for s in squats} == {80}
    pulls = [s for w in workouts for s in w["sets"] if s["exercise"] == "Bench pull"]
    assert pulls and {s["weight_kg"] for s in pulls} == {None}
