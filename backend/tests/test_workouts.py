import pytest

ROW = {
    "workout_type": "rowing",
    "duration_minutes": 30,
    "distance_meters": 6000,
    "intensity_rpe": 7,
    "notes": "Steady state",
}


def create(client, headers, **overrides):
    res = client.post("/workouts/", json={**ROW, **overrides}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def test_create_and_list_workout(client, alice):
    created = create(client, alice)

    assert created["workout_type"] == "rowing"
    assert created["distance_meters"] == 6000

    listed = client.get("/workouts/", headers=alice).json()
    assert [w["id"] for w in listed] == [created["id"]]


def test_workout_type_is_normalized(client, alice):
    created = create(client, alice, workout_type="  Rowing ")

    assert created["workout_type"] == "rowing"


def test_optional_fields_can_be_left_out(client, alice):
    res = client.post(
        "/workouts/",
        json={"workout_type": "lifting", "duration_minutes": 45},
        headers=alice,
    )

    assert res.status_code == 200
    assert res.json()["distance_meters"] is None
    assert res.json()["intensity_rpe"] is None


def test_update_workout(client, alice):
    created = create(client, alice)

    res = client.put(
        f"/workouts/{created['id']}",
        json={**ROW, "distance_meters": 8000},
        headers=alice,
    )

    assert res.status_code == 200
    assert res.json()["distance_meters"] == 8000


def test_delete_workout(client, alice):
    created = create(client, alice)

    res = client.delete(f"/workouts/{created['id']}", headers=alice)

    assert res.status_code == 200
    assert client.get("/workouts/", headers=alice).json() == []


def test_update_and_delete_missing_workout_return_404(client, alice):
    assert client.put("/workouts/9999", json=ROW, headers=alice).status_code == 404
    assert client.delete("/workouts/9999", headers=alice).status_code == 404


@pytest.mark.parametrize(
    "bad",
    [
        {"duration_minutes": 0},
        {"duration_minutes": -5},
        {"duration_minutes": 24 * 60 + 1},
        {"distance_meters": -1},
        {"intensity_rpe": 0},
        {"intensity_rpe": 11},
        {"workout_type": ""},
        {"workout_type": "x" * 51},
        {"notes": "x" * 1001},
    ],
)
def test_invalid_workouts_are_rejected(client, alice, bad):
    res = client.post("/workouts/", json={**ROW, **bad}, headers=alice)

    assert res.status_code == 422


def test_invalid_update_is_rejected(client, alice):
    created = create(client, alice)

    res = client.put(
        f"/workouts/{created['id']}",
        json={**ROW, "intensity_rpe": 55},
        headers=alice,
    )

    assert res.status_code == 422
