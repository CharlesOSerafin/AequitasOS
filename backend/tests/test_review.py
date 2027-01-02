"""The look back at a week, for a made-up person."""
import pytest

from app import plan
from app.db.session import SessionLocal
from app.models.plan import PlanWeek
from app.review import Week, judge, next_hours
# ruff: noqa: F401, F811
from tests.test_daily import DAY, MONDAY, add_week, logs_any_day, pause, read, someone

SUNDAY = MONDAY + 6 * DAY


def went(kind="hard", share=1.0, good=3, rough=0, effort=0.0, odd=None):
    return Week(kind, 1000, 1000 * share, good, rough, effort, odd)


@pytest.mark.parametrize("week, before, expected", [
    (went(), None, ("fine", 10.5)),
    (went("medium", 1.3), None, ("fine", 10.5)),
    (went("easy"), None, ("easy", 10)),
    (went(share=0.8), None, ("close", 10)),
    # Nothing says how it felt, or it isn't clear.
    (went(good=0, effort=None), None, ("unknown", 10)),
    (went(good=1, rough=1, effort=None), None, ("unknown", 10)),
    (went(good=3, effort=0.7), None, ("unknown", 10)),
    (went(good=0, effort=None, rough=2), None, ("hard", 9.5)),
    (went(good=3, rough=2), None, ("unknown", 10)),
    (went("easy", effort=1.2), None, ("hard", 9.5)),
    (went(share=0.5, effort=1.2), None, ("hard_short", 10)),
    (went(share=0.5), None, ("less", 10)),
    (went(share=0.5), went(), ("less", 10)),
    (went(share=0.5), went(share=0.5), ("less_again", 9.5)),
    (went(share=0.5), went(share=0.5, odd="off"), ("less", 10)),
    (went(odd="off", effort=3), None, ("off", 10)),
])
def test_what_a_week_means(week, before, expected):
    assert judge(week, before, 10, None) == expected


def test_steps_are_small_and_stay_in_bounds():
    assert [next_hours(h, True, None) for h in (4, 10, 20)] == [4.5, 10.5, 21]
    assert next_hours(10, True, 10.25) == 10.25
    assert judge(went(), None, 10, 10) == ("limit", 10)
    assert next_hours(1, False, None) == 1 and next_hours(40, True, None) == 40


@pytest.fixture
def done(client, someone, logs_any_day):
    """A hard week that was done as planned and felt fine."""
    add_week(client, someone, (0, "easy", 60), (2, "intervals", 50), (6, "easy", 60))
    for day, minutes, rpe in ((0, 60, 3), (2, 50, 7)):
        logs_any_day(client, someone, MONDAY + day * DAY, minutes=minutes, rpe=rpe)
    client.put("/plan/today", json={"today": str(MONDAY), "feel": "good"}, headers=someone)
    return someone


def answer(client, headers, today, hours, week=MONDAY):
    return client.post("/plan/review", headers=headers, json={
        "today": str(today), "week_start": str(week), "hours": hours,
    }).status_code


def test_sunday_offers_more_once_the_day_is_done(client, done, bob, logs_any_day):
    assert read(client, done, SUNDAY)["review"] is None
    logs_any_day(client, done, SUNDAY, minutes=60, rpe=3)
    found = read(client, done, SUNDAY)["review"]
    assert found == {
        "week_start": str(MONDAY), "planned_minutes": 170, "done_minutes": 170, "share": 1,
        "sessions": 3, "sessions_done": 3, "good": 1, "ok": 0, "rough": 0,
        "reason": "fine", "hours": 6, "new_hours": 6.5, "next_planned": False,
    }
    assert answer(client, bob, SUNDAY, 6.5) == 400
    # Not one that was never offered.
    assert answer(client, done, SUNDAY, 12) == 400
    assert answer(client, done, SUNDAY, 6.5) == 200 and answer(client, done, SUNDAY, 6.5) == 400
    assert client.get("/me", headers=done).json()["weekly_hours"] == 6.5
    assert read(client, done, SUNDAY)["review"] is None
    [kept] = client.get("/me/export", headers=done).json()["week_reviews"]
    assert (kept["hours_before"], kept["hours_after"], kept["reason"]) == (6, 6.5, "fine")


def test_it_waits_until_wednesday(client, done):
    following = MONDAY + plan.WEEK
    for day, there in ((0, True), (2, True), (3, False)):
        found = read(client, done, following + day * DAY, week=following)["review"]
        assert bool(found) == there
    # The workout on Sunday was not done.
    found = read(client, done, following, week=following)["review"]
    assert (found["sessions_done"], found["reason"]) == (2, "less")
    assert answer(client, done, following, 6) == 200
    assert client.get("/me", headers=done).json()["weekly_hours"] == 6


def test_a_workout_made_easier_still_counts_as_planned(client, someone, logs_any_day):
    hard, = add_week(client, someone, (0, "intervals", 50))
    client.post(f"/plan/workouts/{hard}/version", json={"kind": "rest"}, headers=someone)
    found = read(client, someone, SUNDAY)["review"]
    assert (found["planned_minutes"], found["sessions"], found["share"]) == (50, 1, 0)


@pytest.mark.parametrize("odd", ["off", "special", "part"])
def test_an_unusual_week_changes_nothing(client, done, odd):
    following = MONDAY + plan.WEEK
    if odd == "off":
        [saved] = pause(client, done, MONDAY + 3 * DAY, "running").json()
        client.post(f"/plan/pauses/{saved['id']}/end", json={"today": str(MONDAY + 4 * DAY)}, headers=done)
    elif odd == "special":
        client.post("/plan/events", headers=done, json={
            "event_date": str(MONDAY + 5 * DAY), "title": "Fun run", "sport": "running", "priority": "fun",
        })
    else:
        with SessionLocal() as db:
            db.query(PlanWeek).one().planned_from = MONDAY + 3 * DAY
            db.commit()
    found = read(client, done, following, week=following)["review"]
    assert (found["reason"], found["new_hours"]) == (odd, 6)
