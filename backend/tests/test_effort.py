"""Estimated RPE, for a made-up person."""
import pytest

from app.db.session import SessionLocal
from app.models.garmin import GarminActivity
from tests.test_concept2 import connect as connect_concept2
from tests.test_concept2 import day, log, logbook, workouts  # noqa: F401
from tests.test_concept2 import sync as sync_concept2
from tests.test_garmin import connect as connect_garmin
from tests.test_garmin import sync as sync_garmin
from tests.test_garmin import watch  # noqa: F401

PROFILE = {"birth_year": 1990, "sex": "male", "weight_kg": 80, "fitness_level": "average"}


@pytest.fixture
def profile(client, alice):
    return save_profile(client, alice, **PROFILE)


def save_profile(client, headers, **fields):
    res = client.patch("/me", json=fields, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def estimates(client, headers):
    return {w["id"]: w["estimated_rpe"] for w in workouts(client, headers)}


def run(client, headers, minutes, meters=5000, **changes):
    return log(client, headers, workout_type="running", duration_minutes=minutes,
               distance_meters=meters, **changes)


def test_nothing_is_estimated_without_a_full_profile(client, alice):
    run(client, alice, 25)
    save_profile(client, alice, birth_year=1990, sex="male", weight_kg=80)
    assert list(estimates(client, alice).values()) == [None]
    save_profile(client, alice, fitness_level="good")
    assert None not in estimates(client, alice).values()


def test_removing_the_profile_removes_the_estimates(client, alice, profile):
    run(client, alice, 25)
    save_profile(client, alice, **dict.fromkeys(PROFILE))
    assert list(estimates(client, alice).values()) == [None]


def test_a_typed_rpe_is_never_replaced(client, alice, profile):
    typed = run(client, alice, 25, intensity_rpe=3)
    assert (typed["intensity_rpe"], typed["estimated_rpe"]) == (3, None)

    guessed = run(client, alice, 25)
    assert guessed["intensity_rpe"] is None and guessed["estimated_rpe"]

    res = client.put(f"/workouts/{guessed['id']}", headers=alice, json={
        "workout_type": "running", "duration_minutes": 25, "distance_meters": 5000, "intensity_rpe": 8,
    })
    assert (res.json()["intensity_rpe"], res.json()["estimated_rpe"]) == (8, None)


@pytest.mark.parametrize("kind, meters, slow, fast", [
    ("running", 5000, 35, 25), ("rowing", 5000, 25, 21), ("biking", 20000, 60, 42),
])
def test_faster_is_harder(client, alice, profile, kind, meters, slow, fast):
    slow, fast = (
        log(client, alice, workout_type=kind, distance_meters=meters, duration_minutes=minutes)["id"]
        for minutes in (slow, fast)
    )
    found = estimates(client, alice)
    assert found[slow] + 1.5 <= found[fast]


def test_longer_at_the_same_pace_is_harder(client, alice, profile):
    short = run(client, alice, 30, 5000)["id"]
    long = run(client, alice, 120, 20000)["id"]
    found = estimates(client, alice)
    assert found[short] < found[long]


def test_a_best_effort_makes_the_others_look_easier(client, alice, profile):
    usual = run(client, alice, 25)
    best = run(client, alice, 18.5)
    found = estimates(client, alice)
    assert found[usual["id"]] < usual["estimated_rpe"] < found[best["id"]] == 9

    client.delete(f"/workouts/{best['id']}", headers=alice)
    assert estimates(client, alice)[usual["id"]] == usual["estimated_rpe"]


@pytest.mark.parametrize("other", [
    {"minutes": 18.5, "workout_date": day(300)},  # Too long ago.
    {"minutes": 8},  # Faster than anyone has run.
    {"minutes": 0.7, "meters": 300},  # A sprint.
])
def test_efforts_that_say_nothing_about_fitness_are_ignored(client, alice, profile, other):
    usual = run(client, alice, 25)
    run(client, alice, **other)
    assert estimates(client, alice)[usual["id"]] == usual["estimated_rpe"]


@pytest.mark.parametrize("kind, minutes, expected", [
    ("lifting", 60, 5), ("recovery", 30, 2), ("rowing", 40, 4), ("running", 120, 5), ("chess", 60, None),
])
def test_usual_values_without_pace_or_heart_rate(client, alice, profile, kind, minutes, expected):
    workout = log(client, alice, workout_type=kind, duration_minutes=minutes, distance_meters=None)
    assert workout["estimated_rpe"] == expected


def test_synced_workouts_use_heart_rate(client, alice, profile, watch):
    watch.add(1, ago=1, minutes=60, distance=None)
    watch.add(2, ago=2, minutes=60, distance=None)
    watch.activities[0]["averageHR"], watch.activities[1]["averageHR"] = 125.0, 170.0
    connect_garmin(client, alice)
    easy, hard = (w["estimated_rpe"] for w in workouts(client, alice))
    assert easy < 3 and hard > 6


def test_long_workouts_at_a_high_heart_rate_are_hard(client, alice, profile, watch):
    for id, minutes in ((1, 30), (2, 150)):
        watch.add(id, ago=id, minutes=minutes, distance=None)
        watch.activities[-1]["averageHR"] = 150
    connect_garmin(client, alice)
    short, long = (w["estimated_rpe"] for w in workouts(client, alice))
    assert short + 1.5 <= long and long >= 5


def test_heart_rate_counts_more_than_pace(client, alice, profile, watch):
    watch.add(1, minutes=40, distance=4000)  # Slow, such as up a hill.
    watch.activities[0]["averageHR"] = 170
    connect_garmin(client, alice)
    assert list(estimates(client, alice).values())[0] >= 4.5


def test_heart_rates_are_filled_in_for_workouts_already_here(client, alice, profile, watch):
    watch.add(1, minutes=60, distance=None)
    connect_garmin(client, alice)
    assert list(estimates(client, alice).values()) == [4]

    watch.activities[0]["averageHR"] = 170
    assert sync_garmin(client, alice)["changed"] is True
    assert sync_garmin(client, alice)["changed"] is False
    assert list(estimates(client, alice).values()) != [4]
    assert len(workouts(client, alice)) == 1


def test_unusable_heart_rates_do_not_stop_a_workout(client, alice, profile, watch, logbook):
    watch.add(1, ago=1, distance=None)
    watch.activities[0]["averageHR"] = "?"
    connect_garmin(client, alice)
    logbook.add(1, ago=2)
    logbook.add(2, ago=3)
    logbook.rows[0]["heart_rate"] = []
    logbook.rows[1]["heart_rate"] = {"average": 0}
    connect_concept2(client, alice)
    assert len(workouts(client, alice)) == 3
    with SessionLocal() as db:
        assert db.query(GarminActivity).one().average_heart_rate is None


def test_a_watch_guess_at_rowing_distance_is_not_used(client, alice, profile, watch):
    watch.add(1, type="indoor_rowing", minutes=20, distance=6500)
    connect_garmin(client, alice)
    assert list(estimates(client, alice).values()) == [4]


def test_intervals_are_judged_with_their_rest(client, alice, profile, logbook):
    for id in (1, 2, 3, 4):
        logbook.add(id, ago=id, distance=4000, minutes=16)
    for row, rest in zip(logbook.rows, (30, 2, None)):
        row["workout_type"] = "FixedDistanceInterval"
        row["rest_time"] = rest and rest * 600
    connect_concept2(client, alice)
    long_rest, short_rest, unknown_rest, straight = (
        w["estimated_rpe"] for w in workouts(client, alice)
    )
    assert long_rest < unknown_rest < short_rest <= straight
    assert sync_concept2(client, alice)["changed"] is False


def test_load_goals_count_estimates(client, alice, profile):
    log(client, alice, workout_type="lifting", duration_minutes=60, distance_meters=None)
    res = client.post("/goals/", headers=alice, json={
        "goal_type": "load", "title": "Load", "target_value": 1000, "unit": "load",
        "tracking": "auto", "start_date": day(7),
    })
    assert res.json()["current_value"] == 300


def test_one_users_workouts_do_not_affect_another(client, alice, bob, profile):
    save_profile(client, bob, **PROFILE)
    usual = run(client, bob, 25)
    run(client, alice, 18.5)
    assert estimates(client, bob)[usual["id"]] == usual["estimated_rpe"]


@pytest.mark.parametrize("bad", [
    {"birth_year": 2200}, {"sex": "x"}, {"weight_kg": 0}, {"fitness_level": "superb"},
])
def test_bad_profile_values_are_refused(client, alice, bad):
    assert client.patch("/me", json=bad, headers=alice).status_code == 422
