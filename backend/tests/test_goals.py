import pytest

MANUAL = {
    "goal_type": "strength",
    "title": "Squat 140",
    "target_value": 140,
    "current_value": 100,
    "unit": "kg",
}


def create_goal(client, headers, **fields):
    res = client.post("/goals/", json=fields, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()


def log_workout(client, headers, **fields):
    payload = {"workout_type": "rowing", "duration_minutes": 30, "distance_meters": 5000, **fields}
    res = client.post("/workouts/", json=payload, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def get_goal(client, headers, goal_id):
    goals = client.get("/goals/", headers=headers).json()
    return next(g for g in goals if g["id"] == goal_id)


# Manual goals

def test_create_and_list_manual_goal(client, alice):
    goal = create_goal(client, alice, **MANUAL)

    assert goal["tracking"] == "manual"
    assert goal["current_value"] == 100
    assert client.get("/goals/", headers=alice).json() == [goal]


def test_edit_manual_goal(client, alice):
    goal = create_goal(client, alice, **MANUAL)

    res = client.patch(
        f"/goals/{goal['id']}",
        json={"title": "Squat 150", "target_value": 150, "current_value": 120},
        headers=alice,
    )

    assert res.status_code == 200
    body = res.json()
    assert (body["title"], body["target_value"], body["current_value"]) == (
        "Squat 150",
        150,
        120,
    )
    assert body["unit"] == "kg"


def test_partial_edit_keeps_other_fields(client, alice):
    goal = create_goal(client, alice, **MANUAL)

    res = client.patch(
        f"/goals/{goal['id']}", json={"current_value": 110}, headers=alice
    )

    assert res.json()["title"] == "Squat 140"
    assert res.json()["current_value"] == 110


def test_delete_goal(client, alice):
    goal = create_goal(client, alice, **MANUAL)

    assert client.delete(f"/goals/{goal['id']}", headers=alice).status_code == 200
    assert client.get("/goals/", headers=alice).json() == []


def test_missing_goal_returns_404(client, alice):
    assert client.patch("/goals/9999", json={"title": "x"}, headers=alice).status_code == 404
    assert client.delete("/goals/9999", headers=alice).status_code == 404


@pytest.mark.parametrize(
    "bad",
    [
        {"title": ""},
        {"title": "   "},
        {"target_value": 0},
        {"target_value": -5},
        {"current_value": -1},
        {"unit": ""},
        {"goal_type": "flexibility"},
        {"title": "x" * 256},
    ],
)
def test_invalid_goals_are_rejected(client, alice, bad):
    res = client.post("/goals/", json={**MANUAL, **bad}, headers=alice)

    assert res.status_code == 422


@pytest.mark.parametrize(
    "bad",
    [{"title": ""}, {"target_value": 0}, {"current_value": -1}, {"title": None}],
)
def test_invalid_edits_are_rejected(client, alice, bad):
    goal = create_goal(client, alice, **MANUAL)

    res = client.patch(f"/goals/{goal['id']}", json=bad, headers=alice)

    assert res.status_code == 422


# Auto-tracked goals

def test_auto_distance_goal_sums_matching_workouts(client, alice):
    goal = create_goal(
        client,
        alice,
        goal_type="distance",
        title="Row 10k",
        target_value=10000,
        tracking="auto",
        workout_type="rowing",
    )
    assert goal["unit"] == "meters"
    assert goal["current_value"] == 0

    log_workout(client, alice, distance_meters=6000)
    log_workout(client, alice, workout_type="running", distance_meters=4000)
    log_workout(client, alice, workout_type="lifting", distance_meters=None)

    assert get_goal(client, alice, goal["id"])["current_value"] == 6000


def test_auto_goal_without_filter_counts_all_types(client, alice):
    goal = create_goal(
        client, alice, goal_type="distance", title="Any 10k",
        target_value=10000, tracking="auto",
    )

    log_workout(client, alice, distance_meters=6000)
    log_workout(client, alice, workout_type="running", distance_meters=4000)

    assert get_goal(client, alice, goal["id"])["current_value"] == 10000


def test_auto_time_and_load_goals(client, alice):
    time_goal = create_goal(
        client, alice, goal_type="time", title="10 hours",
        target_value=600, tracking="auto",
    )
    load_goal = create_goal(
        client, alice, goal_type="load", title="Load",
        target_value=1000, tracking="auto",
    )
    assert time_goal["unit"] == "minutes"
    assert load_goal["unit"] == "load"

    log_workout(client, alice, duration_minutes=30, intensity_rpe=7)
    log_workout(client, alice, duration_minutes=20)

    assert get_goal(client, alice, time_goal["id"])["current_value"] == 50
    # 30 x 7 + 20 x 1 (missing RPE counts as 1, same as the dashboard)
    assert get_goal(client, alice, load_goal["id"])["current_value"] == 230


def test_auto_goal_follows_workout_edits_and_deletes(client, alice):
    goal = create_goal(
        client, alice, goal_type="distance", title="Row",
        target_value=10000, tracking="auto",
    )
    workout = log_workout(client, alice, distance_meters=6000)

    client.put(
        f"/workouts/{workout['id']}",
        json={"workout_type": "rowing", "duration_minutes": 30, "distance_meters": 8000},
        headers=alice,
    )
    assert get_goal(client, alice, goal["id"])["current_value"] == 8000

    client.delete(f"/workouts/{workout['id']}", headers=alice)
    assert get_goal(client, alice, goal["id"])["current_value"] == 0


def test_auto_goal_ignores_client_supplied_progress_and_unit(client, alice):
    goal = create_goal(
        client, alice, goal_type="distance", title="Row",
        target_value=10000, tracking="auto", current_value=9999, unit="km",
    )

    assert goal["current_value"] == 0
    assert goal["unit"] == "meters"


def test_auto_goal_progress_cannot_be_set_by_hand(client, alice):
    goal = create_goal(
        client, alice, goal_type="distance", title="Row",
        target_value=10000, tracking="auto",
    )

    assert client.patch(
        f"/goals/{goal['id']}", json={"current_value": 5000}, headers=alice
    ).status_code == 400
    assert client.patch(
        f"/goals/{goal['id']}", json={"unit": "km"}, headers=alice
    ).status_code == 400

    res = client.patch(
        f"/goals/{goal['id']}", json={"target_value": 20000}, headers=alice
    )
    assert res.status_code == 200
    assert res.json()["target_value"] == 20000


def test_strength_goal_cannot_be_auto_tracked(client, alice):
    res = client.post(
        "/goals/",
        json={**MANUAL, "tracking": "auto"},
        headers=alice,
    )

    assert res.status_code == 422


def test_auto_goal_counts_by_workout_date(client, alice):
    goal = create_goal(
        client, alice, goal_type="distance", title="Row",
        target_value=10000, tracking="auto", start_date="2026-03-10",
    )
    assert goal["start_date"] == "2026-03-10"

    log_workout(client, alice, distance_meters=1000, workout_date="2026-03-09")
    log_workout(client, alice, distance_meters=2000, workout_date="2026-03-10")
    log_workout(client, alice, distance_meters=4000, workout_date="2026-03-20")
    assert get_goal(client, alice, goal["id"])["current_value"] == 6000

    client.patch(
        f"/goals/{goal['id']}", json={"start_date": "2026-03-01"}, headers=alice
    )
    assert get_goal(client, alice, goal["id"])["current_value"] == 7000


def test_auto_goal_without_start_date_ignores_older_workouts(client, alice):
    goal = create_goal(
        client, alice, goal_type="distance", title="Row",
        target_value=10000, tracking="auto",
    )

    log_workout(client, alice, distance_meters=5000, workout_date="2026-03-01")
    log_workout(client, alice, distance_meters=3000)

    assert get_goal(client, alice, goal["id"])["current_value"] == 3000


def test_goal_list_takes_the_same_number_of_queries_at_any_size(client, alice):
    from sqlalchemy import event  # type: ignore

    from app.db.session import engine

    queries = []

    def record(conn, cursor, statement, *args):
        queries.append(statement)

    def add_goals(count):
        for _ in range(count):
            client.post(
                "/goals/",
                headers=alice,
                json={"goal_type": "distance", "title": "Row", "target_value": 5, "tracking": "auto"},
            )

    def count_queries():
        queries.clear()
        client.get("/goals/", headers=alice)
        return len(queries)

    event.listen(engine, "before_cursor_execute", record)
    try:
        add_goals(1)
        one = count_queries()
        add_goals(9)
        ten = count_queries()
    finally:
        event.remove(engine, "before_cursor_execute", record)

    assert one == ten


def test_each_goal_adds_up_only_its_own_workouts(client, alice, bob):
    def workout(headers, **data):
        client.post("/workouts/", headers=headers, json=data)

    workout(alice, workout_type="rowing", duration_minutes=30, distance_meters=5000, intensity_rpe=5, workout_date="2026-01-10")
    workout(alice, workout_type="running", duration_minutes=20, distance_meters=3000, workout_date="2026-01-20")
    workout(bob, workout_type="rowing", duration_minutes=99, distance_meters=99000, workout_date="2026-01-20")

    def goal(**data):
        client.post(
            "/goals/", headers=alice,
            json={"title": "g", "target_value": 5, "start_date": "2026-01-01", "tracking": "auto", **data},
        )

    goal(title="distance", goal_type="distance")
    goal(title="rowing time", goal_type="time", workout_type="rowing")
    goal(title="load", goal_type="load")
    goal(title="late", goal_type="distance", start_date="2026-01-15")
    goal(title="none", goal_type="distance", start_date="2026-02-01")
    goal(title="manual", goal_type="strength", tracking="manual", unit="kg", current_value=80)

    progress = {g["title"]: g["current_value"] for g in client.get("/goals/", headers=alice).json()}

    assert progress == {
        "distance": 8000,
        "rowing time": 30,
        "load": 170,
        "late": 3000,
        "none": 0,
        "manual": 80,
    }
