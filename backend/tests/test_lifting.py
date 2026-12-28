"""Sets, reps and weights on lifting workouts."""
import pytest

from app.db.session import SessionLocal, engine
from app.models.lifting_set import LiftingSet
from tests.conftest import PASSWORD
from tests.test_concept2 import day
from tests.test_garmin import connect, sync, watch  # noqa: F401

BENCH = {"exercise": "Bench press", "reps": 5, "weight_kg": 80}
PULL_UP = {"exercise": "Pull-up", "reps": 10, "weight_kg": None}
LIFT = {"workout_type": "lifting", "duration_minutes": 60, "sets": [BENCH, BENCH, PULL_UP]}


def create(client, headers, **changes):
    res = client.post("/workouts/", json={**LIFT, **changes}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def update(client, headers, workout, **changes):
    data = {"workout_type": "lifting", "duration_minutes": 60, **changes}
    res = client.put(f"/workouts/{workout['id']}", json=data, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def listed(client, headers):
    return client.get("/workouts/", headers=headers).json()


def count_sets():
    with SessionLocal() as db:
        return db.query(LiftingSet).count()


def test_sets_are_saved_in_order(client, alice):
    assert create(client, alice)["sets"] == LIFT["sets"]
    assert listed(client, alice)[0]["sets"] == LIFT["sets"]


def test_sets_are_optional(client, alice):
    assert create(client, alice, sets=None)["sets"] == []


def test_exercise_names_are_tidied(client, alice):
    created = create(client, alice, sets=[{**BENCH, "exercise": "  Bench   press "}])
    assert created["sets"][0]["exercise"] == "Bench press"


def test_pounds_survive_the_round_trip(client, alice):
    kilograms = 135 * 0.45359237
    created = create(client, alice, sets=[{**BENCH, "weight_kg": kilograms}])
    assert created["sets"][0]["weight_kg"] == pytest.approx(kilograms, abs=1e-6)


def test_editing_replaces_the_sets(client, alice):
    created = create(client, alice)
    assert update(client, alice, created, sets=[PULL_UP, BENCH])["sets"] == [PULL_UP, BENCH]
    assert count_sets() == 2
    assert update(client, alice, created, sets=[])["sets"] == []
    assert count_sets() == 0


def test_editing_without_sets_keeps_them(client, alice):
    created = create(client, alice)
    assert update(client, alice, created, notes="Good")["sets"] == LIFT["sets"]


def test_changing_the_type_removes_the_sets(client, alice):
    created = create(client, alice)
    assert update(client, alice, created, workout_type="recovery")["sets"] == []
    assert count_sets() == 0


@pytest.mark.parametrize("bad", [
    {"reps": 0}, {"reps": 2.5}, {"reps": 1001}, {"reps": None},
    {"weight_kg": 0}, {"weight_kg": -20}, {"weight_kg": 2001},
    {"exercise": "   "}, {"exercise": "x" * 81},
])
def test_bad_sets_are_rejected(client, alice, bad):
    res = client.post("/workouts/", json={**LIFT, "sets": [{**BENCH, **bad}]}, headers=alice)
    assert res.status_code == 422
    assert listed(client, alice) == []


def test_too_many_sets_are_rejected(client, alice):
    res = client.post("/workouts/", json={**LIFT, "sets": [BENCH] * 201}, headers=alice)
    assert res.status_code == 422


def test_only_lifting_can_have_sets(client, alice):
    res = client.post("/workouts/", json={**LIFT, "workout_type": "running"}, headers=alice)
    assert res.status_code == 422


def test_sets_are_private(client, alice, bob):
    created = create(client, alice)
    assert listed(client, bob) == []
    res = client.put(f"/workouts/{created['id']}", json={**LIFT, "sets": []}, headers=bob)
    assert res.status_code == 404
    assert count_sets() == 3


def test_deleting_a_workout_deletes_its_sets(client, alice):
    created = create(client, alice)
    assert client.delete(f"/workouts/{created['id']}", headers=alice).status_code == 200
    assert count_sets() == 0


@pytest.mark.skipif(engine.name != "postgresql", reason="SQLite doesn't enforce foreign keys here")
def test_deleting_the_account_deletes_sets(client, alice, bob):
    create(client, alice)
    create(client, bob)
    res = client.post("/me/delete", json={"current_password": PASSWORD}, headers=alice)
    assert res.status_code == 200, res.text
    assert count_sets() == 3


def test_export_has_the_sets(client, alice):
    create(client, alice)
    exported = client.get("/me/export", headers=alice).json()
    assert exported["workouts"][0]["sets"] == LIFT["sets"]


# With Garmin

def test_sets_added_to_a_garmin_workout_survive_syncing(client, alice, watch):  # noqa: F811
    watch.add(1, type="strength_training", minutes=52, distance=None)
    connect(client, alice)
    [workout] = listed(client, alice)
    update(client, alice, workout, workout_date=workout["workout_date"], sets=[BENCH])
    sync(client, alice)
    [workout] = listed(client, alice)
    assert workout["sets"] == [BENCH]
    assert workout["garmin_status"] == "imported"


def test_watch_matches_a_logged_lift_with_guessed_minutes(client, alice, watch):  # noqa: F811
    create(client, alice, workout_date=day(1), duration_minutes=60)
    watch.add(1, type="strength_training", minutes=45, distance=None)
    connect(client, alice)
    [workout] = listed(client, alice)
    assert workout["garmin_status"] == "matched"
    assert workout["duration_minutes"] == 60
    assert workout["sets"] == LIFT["sets"]


def test_a_much_shorter_watch_workout_stays_separate(client, alice, watch):  # noqa: F811
    create(client, alice, workout_date=day(1), duration_minutes=60)
    watch.add(1, type="strength_training", minutes=10, distance=None)
    connect(client, alice)
    assert len(listed(client, alice)) == 2
