from datetime import datetime, timedelta, timezone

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


# Workout dates

def days_ago(days):
    return (datetime.now(timezone.utc).date() - timedelta(days=days)).isoformat()


def test_workout_can_be_backdated(client, alice):
    assert create(client, alice, workout_date="2026-03-01")["workout_date"] == "2026-03-01"


def test_workout_date_defaults_to_today(client, alice):
    assert create(client, alice)["workout_date"] == days_ago(0)


def test_workouts_are_listed_by_workout_date(client, alice):
    recent = create(client, alice, workout_date=days_ago(1))
    old = create(client, alice, workout_date=days_ago(10))
    middle = create(client, alice, workout_date=days_ago(5))

    listed = client.get("/workouts/", headers=alice).json()
    assert [w["id"] for w in listed] == [recent["id"], middle["id"], old["id"]]


def test_edit_changes_date_or_keeps_it_when_left_out(client, alice):
    url = f"/workouts/{create(client, alice, workout_date=days_ago(3))['id']}"

    assert client.put(url, json=ROW, headers=alice).json()["workout_date"] == days_ago(3)

    moved = client.put(url, json={**ROW, "workout_date": days_ago(8)}, headers=alice)
    assert moved.json()["workout_date"] == days_ago(8)


@pytest.mark.parametrize("bad", [days_ago(-2), "0202-12-01", "yesterday"])
def test_invalid_workout_dates_are_rejected(client, alice, bad):
    res = client.post("/workouts/", json={**ROW, "workout_date": bad}, headers=alice)

    assert res.status_code == 422


def test_impossible_numbers_are_rejected(client, alice):
    headers = {**alice, "Content-Type": "application/json"}

    for value in ("1e999", "1e300", "NaN"):
        res = client.post(
            "/workouts/",
            headers=headers,
            content='{"workout_type": "rowing", "duration_minutes": 30, "distance_meters": %s}' % value,
        )
        assert res.status_code == 422, value

    assert client.get("/workouts/", headers=alice).json() == []


def test_id_too_large_for_the_database_is_rejected(client, alice):
    assert client.delete(f"/workouts/{10**20}", headers=alice).status_code == 422


# Distance

@pytest.mark.parametrize("kind", ["rowing", "running", " Biking "])
@pytest.mark.parametrize("distance", [None, 0])
def test_distance_is_required(client, alice, kind, distance):
    data = {**ROW, "workout_type": kind, "distance_meters": distance}
    res = client.post("/workouts/", json=data, headers=alice)

    assert res.status_code == 422
    assert "Enter a distance" in res.json()["detail"][0]["msg"]

    url = f"/workouts/{create(client, alice)['id']}"
    assert client.put(url, json=data, headers=alice).status_code == 422


@pytest.mark.parametrize("kind", ["lifting", "recovery"])
def test_other_types_need_no_distance(client, alice, kind):
    assert create(client, alice, workout_type=kind, distance_meters=None)["distance_meters"] is None
