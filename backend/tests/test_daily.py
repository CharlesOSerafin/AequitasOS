"""How the plan answers what the user says about a day, for a made-up person."""
import re
from datetime import date, timedelta

import pytest

from app import lifting, plan
from app.db.session import SessionLocal
from app.effort import targets
from app.models.daily import Pause
from app.models.plan import PlannedWorkout, PlanWeek
from app.models.user import User
from tests.test_effort import save_profile

DAY = timedelta(days=1)
MONDAY = date(2030, 1, 7)
TUESDAY = MONDAY + DAY
NO_TARGET = targets(User(), [], MONDAY)


def made(slot, sport="rowing", minutes=None):
    return plan.make(slot, MONDAY, sport, NO_TARGET, minutes)


@pytest.mark.parametrize("slot, minutes, easy, short", [
    ("easy", 50, ("easy", 30), ("easy", 30)),
    ("long", 90, ("easy", 30), ("easy", 30)),
    ("easy", 30, None, None),
    ("intervals", None, ("easy", 30), ("quick_intervals", 30)),
    ("steady_hard", None, ("easy", 30), ("quick_steady", 30)),
    ("race_sharp", None, ("easy", 30), None),
    ("lift_a", None, ("light_lift_a", 35), ("quick_lift_a", 30)),
    ("light_lift_b", None, None, ("light_quick_lift_b", 30)),
    ("light_quick_lift_b", None, None, None),
])
def test_versions(slot, minutes, easy, short):
    workout = made(slot, minutes=minutes)
    for kind, expected in (("easy", easy), ("short", short)):
        found = plan.version(workout, kind, NO_TARGET)
        assert (found and (found.slot, found.minutes)) == expected
    assert plan.version(workout, "rest", NO_TARGET).workout_type == "off"


def test_a_short_version_keeps_the_aim():
    hard = made("intervals")
    short = plan.version(hard, "short", NO_TARGET)
    assert short.rpe == hard.rpe
    # The steps still know where it is.
    assert plan.step(short, "harder", NO_TARGET).slot == "intervals"
    assert plan.step(made("quick_lift_a"), "easier", NO_TARGET).slot == "light_lift_a"


@pytest.fixture
def someone(client, alice, monkeypatch):
    """Alice, able to ask about any day."""
    for module in ("app.api.plan", "app.api.daily"):
        monkeypatch.setattr(f"{module}.check_today", lambda today: today)
    save_profile(client, alice, weekly_hours=6, plan_start=str(MONDAY))
    return alice


def add_week(client, headers, *sessions, start=MONDAY):
    """Save a week of (day, slot, minutes) and return the ids."""
    email = client.get("/me", headers=headers).json()["email"]
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        week = PlanWeek(
            user_id=user.id, week_start=start, planned_from=start, kind="hard", share=1,
            team_minutes=0, team_load=0,
        )
        for day, slot, minutes in sessions:
            workout = made(slot, minutes=minutes)
            workout.planned_date = start + day * DAY
            week.workouts.append(workout)
        db.add(week)
        db.commit()
        return [w.id for w in week.workouts]


def read(client, headers, today, week=MONDAY):
    return client.get(f"/plan/weeks/{week}?today={today}", headers=headers).json()


@pytest.fixture
def logs_any_day(monkeypatch):
    """Lets a workout be saved on a day that's still ahead."""
    from app.models.workout import Workout

    def save(client, headers, day, type="rowing", minutes=50, rpe=3):
        saved = client.post("/workouts/", headers=headers, json={
            "workout_type": type, "duration_minutes": minutes, "intensity_rpe": rpe,
            "distance_meters": minutes * 200,
        }).json()
        with SessionLocal() as db:
            db.get(Workout, saved["id"]).workout_date = day
            db.commit()
    return save


def test_a_missed_hard_session_moves_to_an_easy_day(client, someone):
    hard, _, later = add_week(
        client, someone, (0, "intervals", 50), (1, "lift_a", 45), (3, "easy", 60)
    )
    advice = read(client, someone, TUESDAY)["advice"]
    assert advice == {
        "kind": "missed", "workout_id": hard, "day": str(MONDAY + 3 * DAY), "replaces_id": later,
    }
    assert client.post("/plan/catch-up", json={"today": str(TUESDAY)}, headers=someone).status_code == 200
    now = read(client, someone, TUESDAY)
    assert {w["id"]: w["planned_date"] for w in now["workouts"]}[hard] == str(MONDAY + 3 * DAY)
    assert now["advice"] is None
    assert client.post("/plan/catch-up", json={"today": str(TUESDAY)}, headers=someone).status_code == 400


def test_a_missed_session_stays_missed_without_a_good_day(client, someone):
    # The only easy day is next to another hard one.
    add_week(client, someone, (0, "intervals", 50), (2, "easy", 60), (3, "steady_hard", 40))
    assert read(client, someone, TUESDAY)["advice"] is None


def test_a_missed_easy_session_is_let_go(client, someone):
    add_week(client, someone, (0, "easy", 50), (3, "easy", 60))
    assert read(client, someone, TUESDAY)["advice"] is None


def test_another_sport_can_stand_in(client, someone, logs_any_day):
    add_week(client, someone, (0, "intervals", 50), (3, "easy", 60))
    logs_any_day(client, someone, MONDAY, "biking", 40, 5)
    assert read(client, someone, TUESDAY)["advice"] is None


@pytest.mark.parametrize("minutes, rpe, expected", [(50, 3, None), (60, 4, None), (120, 4, "more")])
def test_doing_more_than_planned_eases_today(client, someone, logs_any_day, minutes, rpe, expected):
    _, today = add_week(client, someone, (0, "easy", 50), (1, "easy", 60))
    logs_any_day(client, someone, MONDAY, "rowing", minutes, rpe)
    advice = read(client, someone, TUESDAY)["advice"]
    assert (advice and advice["kind"]) == expected
    if advice:
        assert advice["workout_id"] == today
        client.post(f"/plan/workouts/{today}/version", json={"kind": "easy"}, headers=someone)
        assert read(client, someone, TUESDAY)["advice"] is None


def test_sunday_counts_on_monday(client, someone, logs_any_day):
    add_week(client, someone, (6, "easy", 50), start=MONDAY - plan.WEEK)
    add_week(client, someone, (0, "easy", 60))
    logs_any_day(client, someone, MONDAY - DAY, "rowing", 150, 5)
    assert read(client, someone, MONDAY)["advice"]["kind"] == "more"


def test_advice_can_be_turned_down(client, someone):
    add_week(client, someone, (0, "intervals", 50), (3, "easy", 60))
    client.put("/plan/today", json={"today": str(TUESDAY), "feel": "rough"}, headers=someone)
    assert read(client, someone, TUESDAY)["advice"]
    client.put("/plan/today", json={"today": str(TUESDAY), "settled": True}, headers=someone)
    now = read(client, someone, TUESDAY)
    assert now["advice"] is None
    assert now["check"] == {"day": str(TUESDAY), "feel": "rough", "settled": True}
    # Only for that day.
    assert read(client, someone, TUESDAY + DAY)["check"] is None


def test_an_easy_version_can_be_put_back(client, someone):
    hard, = add_week(client, someone, (0, "intervals", 50))
    url = f"/plan/workouts/{hard}"
    before = read(client, someone, MONDAY)["workouts"][0]
    assert before["has_easy"] and before["has_short"]
    changed = client.post(f"{url}/version", json={"kind": "rest"}, headers=someone).json()
    assert changed["workout_type"] == "off" and changed["changed"]
    assert client.post(f"{url}/version", json={"kind": "easy"}, headers=someone).status_code == 400
    assert client.post(f"{url}/restore", headers=someone).json()["slot"] == "intervals"


def pause(client, headers, today, sport=None, reason="pain"):
    return client.post(
        "/plan/pauses", json={"today": str(today), "reason": reason, "sport": sport}, headers=headers
    )


def test_a_pause_stops_its_sport_until_it_ends(client, someone):
    past, row, lift = add_week(
        client, someone, (0, "easy", 50), (1, "easy", 50), (2, "lift_a", 45)
    )
    [saved] = pause(client, someone, TUESDAY, "rowing").json()
    assert len(pause(client, someone, TUESDAY, "rowing").json()) == 1

    def stopped():
        return [w["id"] for w in read(client, someone, TUESDAY)["workouts"] if w["paused"]]

    assert stopped() == [row]
    harder = client.post(f"/plan/workouts/{row}/step", json={"direction": "harder"}, headers=someone)
    assert harder.status_code == 400 and "paused rowing" in harder.json()["detail"]
    # Another sport is still fine.
    swapped = client.patch(f"/plan/workouts/{row}", json={"workout_type": "biking"}, headers=someone)
    assert swapped.status_code == 200
    client.post(f"/plan/workouts/{row}/restore", headers=someone)

    url = f"/plan/pauses/{saved['id']}/end"
    assert client.post(url, json={"today": str(TUESDAY + DAY)}, headers=someone).status_code == 200
    assert stopped() == [] and read(client, someone, TUESDAY)["pauses"] == []
    assert client.post(url, json={"today": str(TUESDAY)}, headers=someone).status_code == 404
    [kept] = client.get("/me/export", headers=someone).json()["pauses"]
    assert kept["ended"] == str(TUESDAY + DAY)


def test_illness_stops_everything(client, someone):
    ids = add_week(client, someone, (1, "easy", 50), (2, "lift_a", 45))
    [saved] = pause(client, someone, MONDAY, reason="illness").json()
    assert [w["id"] for w in read(client, someone, MONDAY)["workouts"] if w["paused"]] == ids
    # Ended the same day, it never happened.
    client.post(f"/plan/pauses/{saved['id']}/end", json={"today": str(MONDAY)}, headers=someone)
    with SessionLocal() as db:
        assert db.query(Pause).count() == 0


@pytest.mark.parametrize("sport, left", [
    ("rowing", {"lifting"}), ("lifting", {"rowing"}), (None, set()), ("running", {"rowing", "lifting"}),
])
def test_a_new_plan_leaves_out_what_is_paused(client, someone, sport, left):
    pause(client, someone, MONDAY, sport)
    planned = client.put(
        f"/plan/weeks/{MONDAY}", json={"today": str(MONDAY), "focus": "rowing"}, headers=someone
    ).json()
    assert {w["workout_type"] for w in planned["workouts"]} == left
    assert ("paused" in (planned["note"] or "")) == (sport != "running")


def test_days_and_pauses_are_private(client, someone, bob):
    row, = add_week(client, someone, (0, "easy", 50))
    client.put("/plan/today", json={"today": str(MONDAY), "feel": "rough"}, headers=someone)
    [saved] = pause(client, someone, MONDAY, "rowing").json()
    theirs = read(client, bob, MONDAY)
    assert theirs["check"] is None and theirs["pauses"] == []
    assert client.post(
        f"/plan/workouts/{row}/version", json={"kind": "easy"}, headers=bob
    ).status_code == 404
    assert client.post(
        f"/plan/pauses/{saved['id']}/end", json={"today": str(MONDAY)}, headers=bob
    ).status_code == 404


def test_a_step_up_in_weight_needs_a_yes(client, someone, bob):
    from app.models.lifting_set import LiftingSet
    from app.models.workout import Workout

    add_week(client, someone, (0, "lift_a", 45), (3, "lift_a", 45))
    saved = client.post("/workouts/", headers=someone, json={
        "workout_type": "lifting", "duration_minutes": 45, "intensity_rpe": 7,
        "sets": [
            {"exercise": e, "reps": 5, "weight_kg": w} for e, w in [("Back squat", 100), ("Bench pull", 70)]
            for _ in range(4)
        ],
    }).json()
    with SessionLocal() as db:
        db.get(Workout, saved["id"]).workout_date = MONDAY
        db.commit()
        assert db.query(LiftingSet).count() == 8

    squat, pull = read(client, someone, MONDAY)["lift_steps"]
    assert (squat["exercise"], squat["from_kg"], squat["to_kg"]) == ("Back squat", 100, 105)

    def answer(step, accept, headers=someone):
        return client.post("/plan/lift-steps", headers=headers, json={
            "today": str(MONDAY), "exercise": step["exercise"], "workout_id": saved["id"],
            "accept": accept,
        }).status_code

    assert answer(squat, True, bob) == 400
    assert answer(squat, True) == 200 and answer(squat, True) == 400
    assert answer(pull, False) == 200
    week = read(client, someone, MONDAY + DAY)
    assert week["lift_steps"] == []
    later = {s["exercise"]: s["weight_kg"] for s in week["workouts"][1]["sets"]}
    assert later["Back squat"] == 105 and later["Bench pull"] <= 70


def shape(week):
    return [(w["slot"], w["minutes"]) for w in week["workouts"]]


def ease(client, headers, today):
    return client.post("/plan/comeback", json={"today": str(today)}, headers=headers)


def test_the_way_back_builds_up():
    back = plan.comeback(MONDAY, MONDAY + 5 * DAY)
    assert (back.start, back.days) == (MONDAY + 5 * DAY, 5)
    assert [round(back.share(back.start + n * DAY), 2) for n in range(-1, 6)] == [1, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
    assert plan.comeback(MONDAY, MONDAY + 2 * DAY) is None
    assert plan.comeback(MONDAY, MONDAY + 30 * DAY).days == 7


def test_a_gap_in_the_log_is_asked_about(client, someone, logs_any_day):
    ids = add_week(
        client, someone, (0, "easy", 60), (1, "intervals", 50), (2, "lift_a", 45), (3, "easy", 60),
        (4, "steady_hard", 40),
    )
    logs_any_day(client, someone, MONDAY - 4 * DAY)
    assert read(client, someone, MONDAY)["comeback"] is None
    assert ease(client, someone, MONDAY).status_code == 400
    # Four days off now, on Tuesday.
    week = read(client, someone, TUESDAY)
    assert week["comeback"] == {
        "last_logged": str(MONDAY - 4 * DAY), "sport": None, "until": str(MONDAY + 4 * DAY),
    }
    assert ease(client, someone, TUESDAY).status_code == 200
    week = read(client, someone, TUESDAY)
    assert week["comeback"] is None
    assert shape(week) == [
        ("easy", 60), ("easy", 30), ("light_lift_a", 35), ("easy", 45), ("easy", 35),
    ]
    assert client.post(f"/plan/workouts/{ids[1]}/restore", headers=someone).json()["slot"] == "intervals"
    # Weeks planned later know about it.
    [kept] = client.get("/me/export", headers=someone).json()["pauses"]
    assert (kept["reason"], kept["started"]) == ("away", str(MONDAY - 3 * DAY))


def test_a_gap_that_was_not_time_off_is_let_go(client, someone, logs_any_day):
    add_week(client, someone, (2, "intervals", 50), (3, "easy", 60))
    logs_any_day(client, someone, MONDAY - 5 * DAY)
    assert read(client, someone, MONDAY)["comeback"]
    client.put("/plan/today", json={"today": str(MONDAY), "settled": True}, headers=someone)
    assert read(client, someone, MONDAY)["comeback"] is None
    assert read(client, someone, TUESDAY)["comeback"] is None
    assert ease(client, someone, TUESDAY).status_code == 400


def test_a_pause_of_a_few_days_eases_back_in(client, someone):
    add_week(client, someone, (3, "intervals", 50), (4, "lift_a", 45), (5, "intervals", 50))
    [saved] = pause(client, someone, MONDAY, "rowing").json()
    thursday = MONDAY + 3 * DAY
    assert read(client, someone, thursday)["comeback"] is None
    client.post(f"/plan/pauses/{saved['id']}/end", json={"today": str(thursday)}, headers=someone)
    assert read(client, someone, thursday)["comeback"] == {
        "last_logged": None, "sport": "rowing", "until": str(MONDAY + 5 * DAY),
    }
    assert ease(client, someone, thursday).status_code == 200
    assert shape(read(client, someone, thursday)) == [("easy", 30), ("lift_a", 45), ("easy", 45)]


@pytest.mark.parametrize("sport", [None, "rowing", "lifting"])
def test_a_new_plan_starts_light_after_time_off(client, someone, sport):
    before = client.put(
        f"/plan/weeks/{MONDAY + plan.WEEK}", json={"today": str(MONDAY + plan.WEEK), "focus": "rowing"},
        headers=someone,
    ).json()
    [saved] = pause(client, someone, MONDAY, sport).json()
    today = MONDAY + plan.WEEK
    client.post(f"/plan/pauses/{saved['id']}/end", json={"today": str(today)}, headers=someone)
    after = client.put(
        f"/plan/weeks/{today}", json={"today": str(today), "focus": "rowing"}, headers=someone,
    ).json()
    rowing = [w for w in after["workouts"] if w["workout_type"] == "rowing"]
    lifts = [w for w in after["workouts"] if w["workout_type"] == "lifting"]
    assert any(w["rpe"] >= 6 for w in before["workouts"])
    assert any(w["rpe"] >= 6 for w in rowing) == (sport == "lifting")
    assert lifts and all(w["slot"].startswith("light") for w in lifts)
    if sport is None:
        assert sum(w["minutes"] for w in after["workouts"]) < sum(w["minutes"] for w in before["workouts"])
    assert "lighter" in after["note"]
    assert after["comeback"] is None


@pytest.mark.parametrize("slot", [
    "intervals", "short_intervals", "steady_hard", "race_sharp", "quick_intervals", "quick_steady",
    "king_rat", "five_hundreds", "two_blocks", "twenty_forties", "thirties", "threshold",
])
def test_the_text_adds_up_to_the_planned_time(slot):
    kind = plan.SLOTS[slot]
    warm_up, finish = (
        int(re.search(pattern, kind.detail)[1])
        for pattern in (r"Warm up for (\d+)", r"Finish with (\d+) minutes easy")
    )
    assert warm_up + kind.work_minutes + kind.rest_minutes + finish == kind.minutes


def test_lifts_say_how_to_warm_up():
    for slot in plan.SLOTS:
        if not lifting.is_lift(slot):
            continue
        for stage in lifting.STAGES:
            text = lifting.describe(slot, stage, lifting.sets_for(slot, stage, {}, "kg", MONDAY))[0]
            assert "Warm up for 8 minutes" in text and "End with" in text
            # The most that can be saved when the user edits it.
            assert len(text) <= 300, (slot, stage, len(text))


def test_start_times(client, someone):
    row, = add_week(client, someone, (0, "easy", 50))
    url = f"/plan/workouts/{row}"
    changed = client.patch(url, json={"start_time": "16:30"}, headers=someone).json()
    assert (changed["start_time"], changed["changed"]) == ("16:30", False)
    # Moving it keeps the time, and null removes it.
    moved = client.patch(url, json={"planned_date": str(TUESDAY)}, headers=someone).json()
    assert moved["start_time"] == "16:30"
    assert client.patch(url, json={"start_time": None}, headers=someone).json()["start_time"] is None
    for bad in ("24:00", "6:00", "noon"):
        assert client.patch(url, json={"start_time": bad}, headers=someone).status_code == 422

    practice = {"session_date": str(MONDAY), "workout_type": "rowing", "start_time": "06:00"}
    client.post("/plan/team", json={**practice, "weeks": 2}, headers=someone)
    client.post("/plan/team/schedule", json={"sessions": [practice]}, headers=someone)
    assert [s["start_time"] for s in read(client, someone, MONDAY)["team"]] == ["06:00"]
