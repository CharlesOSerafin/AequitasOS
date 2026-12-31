"""The weekly plan, for a made-up person."""
from datetime import date, datetime, timedelta, timezone

import pytest

from app import plan
from app.effort import targets
from app.models.plan import Event, TeamSession
from app.models.user import User
from tests.test_effort import PROFILE, estimates, save_profile

TODAY = datetime.now(timezone.utc).date()
NEXT = plan.monday(TODAY) + plan.WEEK
DAY = timedelta(days=1)
MONDAY = date(2030, 1, 7)


# The rules

def person(**changes):
    return User(**{"weekly_hours": 6, "plan_start": MONDAY, **changes})


def team(day, type="rowing", minutes=90, rpe=3):
    return TeamSession(session_date=MONDAY + day * DAY, workout_type=type, minutes=minutes, rpe=rpe)


def propose(user=None, kind="hard", share=None, sport="rowing", first_day=MONDAY, **options):
    share = share or {"hard": 1.15, "easy": 0.75, "medium": 1, "return": 0.5}[kind]
    no_target = targets(User(), [], MONDAY)
    return plan.propose(user or person(), MONDAY, first_day, kind, share, sport, no_target, **options)


def days(workouts):
    return [(w.planned_date - MONDAY).days for w in workouts]


def hard(proposal):
    return [w for w in proposal.workouts if w.rpe >= plan.HARD_RPE]


def lifts(proposal):
    return [w for w in proposal.workouts if w.workout_type == "lifting"]


def load(proposal):
    return sum(w.minutes * w.rpe for w in proposal.workouts)


def test_the_pattern_repeats_every_four_weeks():
    user = person()
    kinds = [plan.week_kind(user, MONDAY + n * plan.WEEK)[0] for n in range(6)]
    assert kinds == ["easy", "hard", "easy", "medium", "easy", "hard"]
    assert plan.week_kind(user, MONDAY - plan.WEEK) is None
    user.plan_eases_in = True
    assert [plan.week_kind(user, MONDAY - n * plan.WEEK) for n in (1, 2, 3)] == [
        ("return", 0.7), ("return", 0.5), None,
    ]


@pytest.mark.parametrize("kind, count", [("hard", 2), ("medium", 1), ("easy", 0), ("return", 0)])
def test_each_kind_of_week_has_its_hard_sessions(kind, count):
    found = propose(kind=kind)
    assert len(hard(found)) == count
    assert len(lifts(found)) == 2


@pytest.mark.parametrize("hours", [2, 4, 6, 9, 14])
@pytest.mark.parametrize("kind", ["hard", "easy", "medium", "return"])
@pytest.mark.parametrize("sport", ["rowing", "running", "biking"])
@pytest.mark.parametrize("limits", [
    {}, {"max_weekly_hours": 5}, {"free_days": [0, 1, 4]}, {"easy_row_meters": 10000},
])
def test_every_week_keeps_to_the_rules(hours, kind, sport, limits):
    user = person(weekly_hours=hours, **limits)
    sessions = [team(1, rpe=7), team(3), team(5, "off")]
    found = propose(user, kind, sport=sport, team=sessions, run_limit=48)
    share = {"hard": 1.15, "easy": 0.75, "medium": 1, "return": 0.5}[kind]
    used = days(found.workouts)

    assert set(used) <= set(user.free_days or range(7)) - {5}
    assert len(set(used) | {1, 3}) <= 6
    hard_days = [1, *days(hard(found))]
    assert all(abs(a - b) > 1 for i, a in enumerate(hard_days) for b in hard_days[:i])
    lift_days = days(lifts(found))
    assert len(lift_days) <= 2 and all(abs(a - b) > 1 for i, a in enumerate(lift_days) for b in lift_days[:i])
    # The most it can go over is one shortest easy session.
    assert load(found) + 90 * 7 + 90 * 3 <= max(hours * 60 * 4 * share, 90 * 10) + 150
    if user.max_weekly_hours:
        assert sum(w.minutes for w in found.workouts) + 180 <= user.max_weekly_hours * 60
    for workout in found.workouts:
        assert workout.minutes > 0
        if workout.workout_type == "running":
            assert workout.minutes <= 48
        if workout.workout_type == "rowing" and user.easy_row_meters and workout.rpe == 3:
            assert workout.distance_meters >= 10000


def test_a_normal_week_gets_close_to_its_load():
    for kind, share in (("easy", 0.75), ("hard", 1.15), ("medium", 1)):
        assert load(propose(kind=kind)) == pytest.approx(6 * 60 * 4 * share, rel=0.1)


def test_a_new_runner_starts_short():
    found = propose(sport="running", run_limit=plan.FIRST_RUN_MINUTES)
    assert max(w.minutes for w in found.workouts if w.workout_type == "running") <= 30
    assert "runs" in found.note


def test_team_practices_that_fill_the_week_leave_nothing_to_add():
    busy = [team(n, rpe=4) for n in range(6)]
    found = propose(person(weekly_hours=7.5), team=busy)
    assert found.workouts == [] and "already cover" in found.note
    found = propose(person(weekly_hours=9, max_weekly_hours=9), team=[team(n, rpe=2) for n in range(6)])
    assert found.workouts == [] and "maximum" in found.note


def test_team_lifts_and_hard_sessions_count():
    found = propose(team=[team(0, "lifting", 45, 5), team(3, "lifting", 45, 5)])
    assert lifts(found) == []
    found = propose(person(weekly_hours=12), team=[team(0, rpe=7), team(3, rpe=8)])
    assert hard(found) == []


def test_a_practice_without_an_effort_might_be_hard():
    found = propose(person(weekly_hours=10), kind="medium", team=[team(2, minutes=None, rpe=None)])
    assert hard(found) == []
    assert plan.team_minutes(team(2, minutes=None)) == plan.TEAM_MINUTES


def test_a_started_week_only_gets_the_rest_of_it():
    found = propose(first_day=MONDAY + 4 * DAY)
    assert min(days(found.workouts)) >= 4
    assert load(found) <= 6 * 60 * 4 * 1.15 * 3 / 7 + 150


def test_focus_changes_the_sessions_and_not_the_load():
    usual, lifting = propose(), propose(focus="lifting")
    assert len(lifts(lifting)) == 3
    assert load(lifting) == pytest.approx(load(usual), rel=0.1)
    assert plan.main_sport("biking", [], []) == "biking"
    assert plan.main_sport(None, [], [team(1, "running")]) == "running"


def test_a_target_matches_the_estimate(client, alice):
    """A workout done at the middle of its target is estimated at its RPE."""
    save_profile(client, alice, **PROFILE)
    target = targets(User(**PROFILE), [], TODAY)
    for sport, minutes in (("rowing", 50), ("running", 40)):
        aim = target(sport, 3, minutes)
        assert aim.speed_low < aim.speed_high and aim.heart_rate_low < aim.heart_rate_high
        meters = minutes * (aim.speed_low + aim.speed_high) / 2
        client.post("/workouts/", headers=alice, json={
            "workout_type": sport, "duration_minutes": minutes, "distance_meters": meters,
        })
    assert list(estimates(client, alice).values()) == [3, 3]


# The API

@pytest.fixture
def ready(client, alice):
    save_profile(client, alice, **PROFILE, weekly_hours=6, max_weekly_hours=10, plan_start=str(NEXT))
    return alice


def read(client, headers, week=NEXT):
    res = client.get(f"/plan/weeks/{week}", params={"today": str(TODAY)}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def make(client, headers, week=NEXT, **changes):
    return client.put(f"/plan/weeks/{week}", json={"today": str(TODAY), **changes}, headers=headers)


def add_team(client, headers, **changes):
    res = client.post("/plan/team", headers=headers, json={
        "session_date": str(NEXT + DAY), "workout_type": "rowing", "minutes": 90, "rpe": 4, **changes,
    })
    assert res.status_code == 201, res.text
    return res.json()


def log(client, headers, day, minutes=50, type="rowing", **changes):
    res = client.post("/workouts/", headers=headers, json={
        "workout_type": type, "duration_minutes": minutes, "workout_date": str(day),
        "distance_meters": 10000, **changes,
    })
    assert res.status_code == 200, res.text
    return res.json()


def test_planning_a_week(client, ready):
    before = read(client, ready)
    assert (before["kind"], before["planned"], before["workouts"]) == ("easy", False, [])
    res = make(client, ready, focus="rowing")
    assert res.status_code == 200, res.text
    week = res.json()
    assert week["planned"] and week["focus"] == "rowing" and week["warnings"] == []
    assert {w["workout_type"] for w in week["workouts"]} == {"rowing", "lifting"}
    row = next(w for w in week["workouts"] if w["workout_type"] == "rowing")
    assert row["title"] and row["why"] and row["source"].startswith("https://")
    assert row["speed_low"] < row["speed_high"]
    assert read(client, ready) == week
    # The same data gives the same week.
    again = make(client, ready, focus="rowing").json()
    drop_ids = lambda w: [{k: v for k, v in x.items() if k != "id"} for x in w["workouts"]]
    assert drop_ids(again) == drop_ids(week)


@pytest.mark.parametrize("weight, fitness", [(50, "low"), (90, "excellent")])
def test_easy_rows_match_their_target_pace(client, ready, weight, fitness):
    save_profile(client, ready, weight_kg=weight, fitness_level=fitness, easy_row_meters=10000)
    week = make(client, ready, focus="rowing").json()
    rows = [w for w in week["workouts"] if w["workout_type"] == "rowing"]
    assert rows
    for row in rows:
        assert row["distance_meters"] >= 10000
        speed = row["distance_meters"] / row["minutes"]
        assert row["speed_low"] * 0.97 < speed < row["speed_high"] * 1.03


def test_a_plan_needs_the_training_week(client, alice):
    assert read(client, alice)["kind"] is None
    assert make(client, alice).status_code == 400
    save_profile(client, alice, weekly_hours=5, plan_start=str(NEXT + plan.WEEK))
    assert make(client, alice).status_code == 400


def test_weeks_that_cannot_be_planned(client, ready):
    save_profile(client, ready, plan_start="2020-01-06")
    assert make(client, ready, week=NEXT - 2 * plan.WEEK).status_code == 400
    assert make(client, ready, week=NEXT + 9 * plan.WEEK).status_code == 400
    assert make(client, ready, today="2020-01-01").status_code == 400
    assert client.get("/plan/weeks/1500-01-01", params={"today": str(TODAY)}, headers=ready).status_code == 400


@pytest.mark.parametrize("bad", [
    {"weekly_hours": 0}, {"max_weekly_hours": 80}, {"free_days": []}, {"free_days": [7]},
    {"easy_row_meters": 1}, {"plan_start": "1500-01-01"},
])
def test_a_bad_training_week_is_refused(client, alice, bad):
    assert client.patch("/me", json=bad, headers=alice).status_code == 422


def test_the_training_week_is_saved(client, alice):
    saved = save_profile(client, alice, free_days=[4, 1, 1], plan_start=str(NEXT + 3 * DAY))
    assert saved["free_days"] == [1, 4] and saved["plan_start"] == str(NEXT)
    assert save_profile(client, alice, free_days=None)["free_days"] is None
    save_profile(client, alice, max_weekly_hours=5)
    assert client.patch("/me", json={"weekly_hours": 6}, headers=alice).status_code == 400
    assert client.get("/me", headers=alice).json()["weekly_hours"] is None


def test_team_practices(client, ready):
    sessions = add_team(client, ready, weeks=3, title="  Steady state ")
    assert [s["session_date"] for s in sessions] == [
        str(NEXT + DAY + n * plan.WEEK) for n in range(3)
    ]
    assert sessions[0]["title"] == "Steady state"
    week = make(client, ready).json()
    assert week["team_minutes"] == 90 and not week["out_of_date"]

    url = f"/plan/team/{sessions[0]['id']}"
    changed = {"session_date": str(NEXT + DAY), "workout_type": "rowing", "minutes": 60}
    assert client.put(url, json=changed, headers=ready).status_code == 200
    assert read(client, ready)["out_of_date"]
    assert client.delete(url, headers=ready).status_code == 200
    assert read(client, ready)["team"] == []
    assert not make(client, ready).json()["out_of_date"]


def test_a_day_off_stays_empty(client, ready):
    add_team(client, ready, session_date=str(NEXT + 5 * DAY), workout_type="off", minutes=None, rpe=None)
    week = make(client, ready).json()
    assert str(NEXT + 5 * DAY) not in {w["planned_date"] for w in week["workouts"]}
    assert week["team_minutes"] == 0


def test_changing_a_planned_workout(client, ready):
    save_profile(client, ready, plan_start=str(NEXT - plan.WEEK))
    week = make(client, ready, focus="rowing").json()
    hard_ones = [w for w in week["workouts"] if w["rpe"] >= 6]
    assert len(hard_ones) == 2
    url = f"/plan/workouts/{hard_ones[0]['id']}"
    moved = client.patch(url, json={"planned_date": hard_ones[1]["planned_date"]}, headers=ready)
    assert moved.json()["title"] == hard_ones[0]["title"]
    assert "back to back" in read(client, ready)["warnings"][0]
    assert client.patch(url, json={"planned_date": str(NEXT + 7 * DAY)}, headers=ready).status_code == 400

    easy = next(w for w in week["workouts"] if w["rpe"] == 3)
    swapped = client.patch(f"/plan/workouts/{easy['id']}", json={"workout_type": "running"}, headers=ready).json()
    assert (swapped["workout_type"], swapped["distance_meters"]) == ("running", None)
    assert swapped["minutes"] <= plan.FIRST_RUN_MINUTES
    lift = next(w for w in week["workouts"] if w["workout_type"] == "lifting")
    lift_url = f"/plan/workouts/{lift['id']}"
    assert client.patch(lift_url, json={"workout_type": "running"}, headers=ready).status_code == 400
    assert client.delete(lift_url, headers=ready).status_code == 200
    assert lift["id"] not in {w["id"] for w in read(client, ready)["workouts"]}

    assert client.delete(f"/plan/weeks/{NEXT}", headers=ready).status_code == 200
    assert not read(client, ready)["planned"]
    assert client.delete(f"/plan/weeks/{NEXT}", headers=ready).status_code == 404


def test_logged_workouts_tick_off_the_plan():
    from app.models.plan import PlannedWorkout
    from app.models.workout import Workout

    def logged(id, day, type="rowing", minutes=50):
        return Workout(id=id, workout_type=type, duration_minutes=minutes, workout_date=MONDAY + day * DAY)

    practice = team(0)
    practice.id = 1
    planned = [
        PlannedWorkout(id=n, workout_type=type, minutes=50, planned_date=MONDAY + day * DAY)
        for n, day, type in ((1, 0, "rowing"), (2, 2, "rowing"), (3, 3, "lifting"), (4, 4, "rowing"))
    ]
    done = [logged(10, 0, minutes=88), logged(11, 0), logged(12, 3), logged(13, 4), logged(14, 5, "running")]
    team_done, planned_done = plan.match(done, [practice], planned)
    assert team_done == {1: 10}
    assert planned_done == {1: 11, 2: 12, 4: 13}
    # Planned on Wednesday, so Monday's second row was already counted.
    _, planned_done = plan.match(done[:2], [practice], planned[1:], MONDAY + 2 * DAY)
    assert planned_done == {}
    # One from Monday itself can still be done on Wednesday.
    _, planned_done = plan.match([logged(15, 2)], [], planned[:1], MONDAY + 2 * DAY)
    assert planned_done == {1: 15}


def test_a_gap_in_the_log_is_asked_about(client, ready):
    assert read(client, ready)["question"] is None
    log(client, ready, TODAY - 20 * DAY)
    assert read(client, ready)["question"] == {"kind": "break", "last_logged": str(TODAY - 20 * DAY)}
    # Without a yes, nothing changes.
    assert make(client, ready).json()["kind"] == "easy"
    client.delete(f"/plan/weeks/{NEXT}", headers=ready)
    week = make(client, ready, answer=True).json()
    assert (week["kind"], week["share"]) == ("return", 0.5)
    assert client.get("/me", headers=ready).json()["plan_start"] == str(NEXT + 2 * plan.WEEK)
    later = read(client, ready, NEXT + plan.WEEK)
    assert (later["kind"], later["share"], later["question"]) == ("return", 0.7, None)
    assert read(client, ready, NEXT + 2 * plan.WEEK)["kind"] == "easy"


def test_training_today_starts_the_plan_tomorrow(client, ready):
    this_week = NEXT - plan.WEEK
    save_profile(client, ready, plan_start=str(this_week))
    log(client, ready, TODAY)
    week = make(client, ready, week=this_week).json()
    assert all(w["planned_date"] > str(TODAY) for w in week["workouts"])


def test_plans_are_private(client, ready, bob):
    [session] = add_team(client, ready)
    week = make(client, ready).json()
    planned = f"/plan/workouts/{week['workouts'][0]['id']}"
    practice = f"/plan/team/{session['id']}"
    assert read(client, bob)["team"] == [] and not read(client, bob)["planned"]
    body = {"session_date": str(NEXT), "workout_type": "rowing"}
    for res in (
        client.patch(planned, json={"planned_date": str(NEXT)}, headers=bob),
        client.delete(planned, headers=bob),
        client.put(practice, json=body, headers=bob),
        client.delete(practice, headers=bob),
        client.delete(f"/plan/weeks/{NEXT}", headers=bob),
    ):
        assert res.status_code == 404
    assert read(client, ready) == week
    assert client.get(f"/plan/weeks/{NEXT}", params={"today": str(TODAY)}).status_code == 401


def test_the_plan_is_in_the_download(client, ready):
    add_team(client, ready)
    week = make(client, ready).json()
    data = client.get("/me/export", headers=ready).json()
    assert len(data["team_sessions"]) == 1
    assert len(data["planned_workouts"]) == len(week["workouts"])


def test_adding_a_whole_schedule(client, ready, bob):
    row = {"session_date": str(NEXT), "workout_type": "rowing", "title": "Steady state"}
    test = {"session_date": str(NEXT + DAY), "workout_type": "rowing", "title": "Test", "rpe": 9}
    own = {"session_date": str(NEXT + 2 * DAY), "workout_type": "running", "minutes": 30, "is_own": True}

    def add(headers, *sessions):
        return client.post("/plan/team/schedule", json={"sessions": sessions}, headers=headers)

    # Two alike on one day are both kept, and pasting them again adds nothing.
    assert len(add(ready, row, row, test).json()) == 3
    assert add(ready, row, row, test).json() == []
    assert [s["is_own"] for s in add(ready, row, row, test, own).json()] == [True]
    assert len(read(client, ready)["team"]) == 4
    assert len(add(bob, row).json()) == 1
    assert add(ready).status_code == 422
    assert add(ready, {**row, "workout_type": "chess"}).status_code == 422


def test_reading_a_month(client, ready):
    add_team(client, ready, weeks=2)
    make(client, ready)
    res = client.get(
        "/plan/weeks", params={"start": str(NEXT + 2 * DAY), "count": 3, "today": str(TODAY)}, headers=ready
    )
    weeks = res.json()
    assert [w["week_start"] for w in weeks] == [str(NEXT + n * plan.WEEK) for n in range(3)]
    assert [len(w["team"]) for w in weeks] == [1, 1, 0]
    assert weeks[0] == read(client, ready)
    bad = {"start": str(NEXT), "count": 60, "today": str(TODAY)}
    assert client.get("/plan/weeks", params=bad, headers=ready).status_code == 422


# Races and events

def event(day, priority="main", sport="rowing", meters=2000, minutes=7.5):
    return Event(
        id=1, title="Race", event_date=MONDAY + day * DAY, sport=sport, priority=priority,
        distance_meters=meters, target_minutes=minutes,
    )


def phase_of(user, week, events):
    return plan.week_phase(user, MONDAY + week * plan.WEEK, events)


def plan_around(race, week, **changes):
    user = person(weekly_hours=9, **changes)
    phase = phase_of(user, week, [race])
    start = MONDAY + week * plan.WEEK
    found = plan.propose(
        user, start, start, phase.kind, phase.share, "rowing", targets(User(), [], MONDAY), phase=phase,
    )
    return phase, found


def test_a_main_event_changes_the_weeks_around_it():
    user = person()
    race = event(5 * 7 + 5)  # The Saturday of the sixth week.
    kinds = [phase_of(user, n, [race]).kind for n in range(8)]
    assert kinds == ["easy", "hard", "easy", "taper", "taper", "race", "recover", "medium"]
    taper = [
        share for n in range(3, 6)
        for day, share in phase_of(user, n, [race]).days.items()
        if 1 <= (race.event_date - day).days <= 14
    ]
    assert len(taper) == 14
    assert 0.4 <= sum(taper) / 14 <= 0.59


def test_a_smaller_event_changes_only_its_days():
    user = person()
    for priority, lighter in (("secondary", 3), ("fun", 0)):
        phase = phase_of(user, 1, [event(12, priority)])
        assert phase.kind == "hard"
        assert sum(0 < share < 1.15 for share in phase.days.values()) == lighter + (priority == "secondary")


@pytest.mark.parametrize("day", range(7))
@pytest.mark.parametrize("priority", ["main", "secondary", "fun"])
def test_nothing_is_planned_on_a_race_day_or_hard_next_to_it(day, priority):
    race = event(5 * 7 + day, priority)
    for week in (4, 5, 6):
        _, found = plan_around(race, week)
        assert race.event_date not in [w.planned_date for w in found.workouts]
        for workout in hard(found):
            assert abs((workout.planned_date - race.event_date).days) > 1
        for workout in lifts(found):
            before = (race.event_date - workout.planned_date).days
            assert not 0 < before <= plan.DAYS_WITHOUT_LIFTS[priority]
            assert before != -1 or priority == "fun"


def test_race_practice_is_at_the_pace_of_the_race():
    _, found = plan_around(event(5 * 7 + 5), 1)
    practice = next(w for w in found.workouts if w.slot == "race_pace")
    assert "5 x 1:50" in practice.detail  # A quarter of 7:30, to five seconds.
    assert practice.speed_low < 2000 / 7.5 < practice.speed_high
    _, taper = plan_around(event(5 * 7 + 5), 4)
    assert {w.slot for w in hard(taper)} == {"race_sharp"}


EVENT = {
    "title": " City sprints ", "event_date": str(NEXT + 5 * DAY), "sport": "rowing",
    "distance_meters": 2000, "target_minutes": 7.5, "priority": "main",
}


def test_an_event_in_the_plan(client, ready):
    url = f"/plan/weeks/{NEXT}"
    before = client.put(url, json={"today": str(TODAY)}, headers=ready).json()
    assert before["kind"] == "easy" and before["events"] == []

    response = client.post("/plan/events", json=EVENT, headers=ready)
    assert response.status_code == 201
    added = response.json()
    assert added["title"] == "City sprints"

    week = client.get(url, params={"today": str(TODAY)}, headers=ready).json()
    assert week["out_of_date"] and week["event_minutes"] == 37.5
    assert [e["id"] for e in week["events"]] == [added["id"]]
    week = client.put(url, json={"today": str(TODAY)}, headers=ready).json()
    assert week["kind"] == "race" and not week["out_of_date"]
    assert EVENT["event_date"] not in [w["planned_date"] for w in week["workouts"]]

    changed = client.put(f"/plan/events/{added['id']}", json={**EVENT, "priority": "fun"}, headers=ready)
    assert changed.json()["priority"] == "fun"
    assert client.get(url, params={"today": str(TODAY)}, headers=ready).json()["out_of_date"]
    assert client.get("/me/export", headers=ready).json()["events"][0]["priority"] == "fun"
    assert client.delete(f"/plan/events/{added['id']}", headers=ready).status_code == 200
    assert client.get("/plan/events", headers=ready).json() == []


@pytest.mark.parametrize("change", [
    {"title": "  "}, {"sport": "lifting"}, {"distance_meters": 0}, {"target_minutes": -1},
    {"priority": "huge"}, {"event_date": "1990-01-01"},
])
def test_events_are_checked(client, ready, change):
    assert client.post("/plan/events", json={**EVENT, **change}, headers=ready).status_code == 422


def test_a_logged_race_ticks_off_the_event(client, ready):
    race = {**EVENT, "event_date": str(TODAY)}
    client.post("/plan/events", json=race, headers=ready)
    logged = client.post("/workouts/", json={
        "workout_type": "rowing", "duration_minutes": 7.4, "distance_meters": 2000,
        "workout_date": str(TODAY),
    }, headers=ready).json()
    week = client.get(f"/plan/weeks/{TODAY}", params={"today": str(TODAY)}, headers=ready).json()
    assert week["events"][0]["workout_id"] == logged["id"]


def test_events_are_private(client, ready, bob):
    added = client.post("/plan/events", json=EVENT, headers=ready).json()
    url = f"/plan/events/{added['id']}"
    assert client.get("/plan/events", headers=bob).json() == []
    assert client.put(url, json=EVENT, headers=bob).status_code == 404
    assert client.delete(url, headers=bob).status_code == 404
    assert client.get("/plan/events").status_code == 401
