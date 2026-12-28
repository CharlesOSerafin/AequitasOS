"""Estimated RPE, for a made-up person."""
from datetime import date, timedelta

import httpx
import pytest

from app import garmin
from app.db.session import SessionLocal
from app.models.garmin import GarminActivity
from tests.test_concept2 import connect as connect_concept2
from tests.test_concept2 import day, log, log_without_distance, logbook, workouts  # noqa: F401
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
    workout = log_without_distance(client, alice, workout_type=kind, duration_minutes=minutes)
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
    {"max_heart_rate": 250}, {"max_heart_rate": 110}, {"resting_heart_rate": 115}, {"resting_heart_rate": 0},
    {"birth_year": 2200}, {"sex": "x"}, {"weight_kg": 0}, {"fitness_level": "superb"},
])
def test_bad_profile_values_are_refused(client, alice, bad):
    assert client.patch("/me", json=bad, headers=alice).status_code == 422


# Heart rates

def heart_rate_run(client, headers, watch, average=150, highest=None):
    """The estimate of an hour with only a heart rate."""
    watch.add(1, minutes=60, distance=None)
    watch.activities[0].update(averageHR=average, maxHR=highest)
    connect_garmin(client, headers)


def only_estimate(client, headers):
    [found] = estimates(client, headers).values()
    return found


def used(client, headers):
    res = client.get("/me/heart-rates", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def test_a_typed_maximum_is_used(client, alice, profile, watch):
    heart_rate_run(client, alice, watch, highest=195)
    usual = only_estimate(client, alice)
    save_profile(client, alice, max_heart_rate=165)
    assert only_estimate(client, alice) > usual
    save_profile(client, alice, max_heart_rate=210)
    assert only_estimate(client, alice) < usual
    assert (used(client, alice)["max"], used(client, alice)["max_from"]) == (210, "typed")
    save_profile(client, alice, max_heart_rate=None)
    assert only_estimate(client, alice) == usual


def test_the_same_heart_rate_is_harder_with_a_lower_resting_one(client, alice, profile, watch):
    heart_rate_run(client, alice, watch)
    usual = only_estimate(client, alice)
    save_profile(client, alice, resting_heart_rate=65)
    assert only_estimate(client, alice) == usual
    save_profile(client, alice, resting_heart_rate=40)
    assert only_estimate(client, alice) > usual
    save_profile(client, alice, resting_heart_rate=90)
    assert only_estimate(client, alice) < usual


def test_a_heart_rate_below_the_resting_one_is_as_easy_as_it_gets(client, alice, profile, watch):
    heart_rate_run(client, alice, watch, average=60)
    save_profile(client, alice, resting_heart_rate=100)
    assert only_estimate(client, alice) == 1


def test_where_heart_rates_come_from(client, alice):
    assert used(client, alice) == {"max": None, "max_from": None, "resting": None, "resting_from": None}
    save_profile(client, alice, birth_year=1990)
    assert used(client, alice)["max_from"] == "age"


RESTING_48 = {"restingHeartRate": 95, "lastSevenDaysAvgRestingHeartRate": 48}


def test_garmin_fills_in_the_resting_heart_rate(client, alice, bob, profile, watch):
    watch.heart_rate = httpx.Response(200, json=RESTING_48)
    heart_rate_run(client, alice, watch)
    assert (used(client, alice)["resting"], used(client, alice)["resting_from"]) == (48, "garmin")
    assert used(client, bob)["resting"] is None

    save_profile(client, alice, resting_heart_rate=52)
    assert (used(client, alice)["resting"], used(client, alice)["resting_from"]) == (52, "typed")


def test_a_new_resting_heart_rate_updates_estimates(client, alice, profile, watch):
    heart_rate_run(client, alice, watch)
    usual = only_estimate(client, alice)
    garmin._resting_checked.clear()
    watch.heart_rate = httpx.Response(200, json={
        "restingHeartRate": 90, "lastSevenDaysAvgRestingHeartRate": 40,
    })
    assert sync_garmin(client, alice)["changed"] is True
    assert only_estimate(client, alice) > usual


@pytest.mark.parametrize("answer", [
    httpx.Response(500), httpx.Response(403), httpx.Response(429), httpx.Response(200, text="?"),
    httpx.Response(200, json=[]), httpx.Response(200, json={"restingHeartRate": None}),
    httpx.Response(200, json={"lastSevenDaysAvgRestingHeartRate": 0}),
    httpx.Response(200, json={"lastSevenDaysAvgRestingHeartRate": 170}),
    # Without the week's average, one day's number isn't used.
    httpx.Response(200, json={"restingHeartRate": 48, "lastSevenDaysAvgRestingHeartRate": None}),
])
def test_no_resting_heart_rate_does_not_stop_a_sync(client, alice, profile, watch, answer):
    watch.heart_rate = answer
    heart_rate_run(client, alice, watch)
    status = sync_garmin(client, alice)
    assert status["error"] is None and len(workouts(client, alice)) == 1
    assert used(client, alice)["resting"] is None


def test_the_resting_heart_rate_skips_today_and_days_without_an_average(client, alice, watch):
    asked = []

    def answer(day):
        asked.append(day)
        return RESTING_48 if len(asked) == 3 else {"restingHeartRate": 95}

    watch.heart_rate = answer
    connect_garmin(client, alice)
    today = date.today()
    assert asked == [(today - timedelta(days=n)).isoformat() for n in (1, 2, 3)]
    assert used(client, alice)["resting"] == 48

    # With nothing to use, the saved one stays, and it stops looking after a week.
    garmin._resting_checked.clear()
    sync_garmin(client, alice)
    assert len(asked) == 10
    assert used(client, alice)["resting"] == 48


def test_one_spike_does_not_set_the_maximum(client, alice, profile, watch):
    def add(id, ago, highest):
        watch.add(id, ago=ago, minutes=60, distance=None)
        watch.activities[-1].update(averageHR=150, maxHR=highest)

    add(1, 1, 199)
    add(2, 2, 193)
    connect_garmin(client, alice)
    before = estimates(client, alice)
    assert used(client, alice)["max_from"] == "age"
    add(3, 3, 190)
    sync_garmin(client, alice)
    assert (used(client, alice)["max"], used(client, alice)["max_from"]) == (190, "recorded")
    assert set(estimates(client, alice).values()) != set(before.values())


def test_a_session_in_both_apps_does_not_confirm_its_own_maximum(client, alice, profile, watch, logbook):
    logbook.add(1, minutes=60, distance=12000)
    logbook.rows[-1].update(heart_rate={"average": 150, "max": 195})
    connect_concept2(client, alice)
    watch.add(1, start="17:30:00", minutes=60, distance=12000, type="rowing")
    watch.activities[-1].update(averageHR=150, maxHR=195)
    connect_garmin(client, alice)
    assert len(workouts(client, alice)) == 1
    assert used(client, alice)["max_from"] == "age"


def test_the_resting_heart_rate_is_not_read_on_every_sync(client, alice, watch):
    connect_garmin(client, alice)
    sync_garmin(client, alice)
    asked = [r for r in watch.requests if r.url.path == garmin.HEART_RATE_PATH]
    assert len(asked) == 1


def test_pace_counts_more_than_heart_rate_in_intervals(client, alice, profile, logbook):
    for id, rest in ((1, 8), (2, None)):
        logbook.add(id, ago=id, distance=4000, minutes=16)
        logbook.rows[-1].update(rest_time=rest and rest * 600, heart_rate={"average": 115})
    connect_concept2(client, alice)
    intervals, steady = (w["estimated_rpe"] for w in workouts(client, alice))
    # The same low heart rate, and an easier pace for the rest there was.
    assert intervals > steady


# Lifting

def lift(client, headers, weight, ago=0, reps=5, sets=3, exercise="Squat", extra=()):
    return log(client, headers, workout_type="lifting", duration_minutes=60, distance_meters=None,
               workout_date=day(ago),
               sets=[{"exercise": exercise, "reps": reps, "weight_kg": weight}] * sets + list(extra))


def test_lifting_near_your_best_is_harder(client, alice, profile):
    heavy = lift(client, alice, 100, ago=20)["id"]
    lift(client, alice, 80, ago=10)
    light = lift(client, alice, 60, ago=5, exercise="squat")["id"]
    found = {w["id"]: w for w in workouts(client, alice)}
    assert found[heavy]["estimated_rpe"] == 8 and found[light]["estimated_rpe"] < 4
    assert found[heavy]["estimated_from"] == "sets"


def test_warm_up_sets_do_not_make_lifting_look_easy(client, alice, profile):
    for ago in (20, 10):
        lift(client, alice, 100, ago=ago)
    warm_up = [{"exercise": "Squat", "reps": 5, "weight_kg": 40}] * 3
    assert lift(client, alice, 100, extra=warm_up)["estimated_rpe"] == 8


@pytest.mark.parametrize("changes", [
    {"exercise": "Deadlift"},  # Never done before.
    {"weight": None},  # Body weight only.
    {"reps": 20},
    {"extra": [{"exercise": "Plank", "reps": 1, "weight_kg": None}] * 4},
])
def test_lifting_that_cannot_be_judged_gets_the_usual_value(client, alice, profile, changes):
    for ago in (300, 20, 10):  # The first is too long ago to count.
        lift(client, alice, 100, ago=ago)
    workout = lift(client, alice, **{"weight": 100, **changes})
    assert (workout["estimated_rpe"], workout["estimated_from"]) == (5, "usual")


# Where estimates come from, and answers about them

def test_estimates_say_what_they_rest_on(client, alice, profile, watch):
    assert run(client, alice, 25)["estimated_from"] == "pace"
    assert log_without_distance(client, alice, workout_type="rowing")["estimated_from"] == "usual"
    assert run(client, alice, 25, intensity_rpe=4)["estimated_from"] is None
    watch.add(1, ago=5, distance=5000)
    watch.add(2, ago=6, distance=None)
    for activity in watch.activities:
        activity["averageHR"] = 150
    connect_garmin(client, alice)
    assert [w["estimated_from"] for w in workouts(client, alice)][-2:] == ["pace_heart_rate", "heart_rate"]


def answer(client, headers, workout, value, status=200):
    res = client.put(f"/workouts/{workout['id']}/estimate-answer", json={"answer": value}, headers=headers)
    assert res.status_code == status, res.text
    return res.json()


def test_answers_move_the_estimate(client, alice, profile):
    workout = run(client, alice, 30)
    usual = workout["estimated_rpe"]
    assert answer(client, alice, workout, "harder")["estimated_rpe"] == usual + 1
    # Answering again starts from the app's own estimate.
    assert answer(client, alice, workout, "harder")["estimated_rpe"] == usual + 1
    assert answer(client, alice, workout, "easier")["estimated_rpe"] == usual - 1
    assert answer(client, alice, workout, "right")["estimated_rpe"] == usual
    assert answer(client, alice, workout, None)["estimate_answer"] is None


def test_an_answer_stays_with_its_estimate(client, alice, profile):
    workout = run(client, alice, 30)
    answer(client, alice, workout, "harder")
    data = {"workout_type": "running", "duration_minutes": 30, "distance_meters": 5000}
    url = f"/workouts/{workout['id']}"
    assert client.put(url, json={**data, "notes": "x"}, headers=alice).json()["estimate_answer"] == "harder"
    assert client.put(url, json={**data, "intensity_rpe": 5}, headers=alice).json()["estimate_answer"] is None


def test_answers_need_an_estimate_of_your_own(client, alice, bob, profile):
    typed = run(client, alice, 30, intensity_rpe=5)
    answer(client, alice, typed, "right", status=400)
    estimated = run(client, alice, 30)
    answer(client, bob, estimated, "right", status=404)
    answer(client, alice, estimated, "maybe", status=422)
