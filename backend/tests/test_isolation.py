"""One user must never be able to see or change another user's data."""

WORKOUT = {"workout_type": "rowing", "duration_minutes": 30, "distance_meters": 5000}
GOAL = {
    "goal_type": "strength",
    "title": "Bench 100",
    "target_value": 100,
    "current_value": 80,
    "unit": "kg",
}


def test_users_only_see_their_own_workouts(client, alice, bob):
    client.post("/workouts/", json=WORKOUT, headers=alice)

    assert len(client.get("/workouts/", headers=alice).json()) == 1
    assert client.get("/workouts/", headers=bob).json() == []


def test_user_cannot_edit_or_delete_another_users_workout(client, alice, bob):
    workout = client.post("/workouts/", json=WORKOUT, headers=alice).json()

    edit = client.put(
        f"/workouts/{workout['id']}",
        json={**WORKOUT, "distance_meters": 1},
        headers=bob,
    )
    delete = client.delete(f"/workouts/{workout['id']}", headers=bob)

    assert edit.status_code == 404
    assert delete.status_code == 404
    assert client.get("/workouts/", headers=alice).json()[0]["distance_meters"] == 5000


def test_users_only_see_their_own_goals(client, alice, bob):
    client.post("/goals/", json=GOAL, headers=alice)

    assert len(client.get("/goals/", headers=alice).json()) == 1
    assert client.get("/goals/", headers=bob).json() == []


def test_user_cannot_edit_or_delete_another_users_goal(client, alice, bob):
    goal = client.post("/goals/", json=GOAL, headers=alice).json()

    edit = client.patch(f"/goals/{goal['id']}", json={"title": "hacked"}, headers=bob)
    delete = client.delete(f"/goals/{goal['id']}", headers=bob)

    assert edit.status_code == 404
    assert delete.status_code == 404
    assert client.get("/goals/", headers=alice).json()[0]["title"] == "Bench 100"


def test_auto_goal_never_counts_another_users_workouts(client, alice, bob):
    goal = client.post(
        "/goals/",
        json={
            "goal_type": "distance",
            "title": "Row",
            "target_value": 10000,
            "tracking": "auto",
        },
        headers=alice,
    ).json()

    client.post("/workouts/", json=WORKOUT, headers=bob)

    assert client.get("/goals/", headers=alice).json()[0]["current_value"] == 0
    assert goal["id"]
