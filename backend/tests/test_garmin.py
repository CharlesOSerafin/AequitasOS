"""Garmin sync, against a stand-in for Garmin's server."""
import base64
import json
import time

import httpx
import pytest

from app import garmin
from app.db.session import SessionLocal, engine
from app.models.concept2 import Concept2Connection, Concept2Result
from app.models.garmin import GarminActivity, GarminConnection
from tests.conftest import PASSWORD
from tests.test_concept2 import connect as connect_concept2
from tests.test_concept2 import day, log, logbook, workouts  # noqa: F401
from tests.test_concept2 import sync as sync_concept2

CONNECT = {"api_key": "good-key", "start_date": day(365)}


class FakeGarmin:
    def __init__(self):
        self.activities = []
        self.requests = []
        self.tokens = []
        self.down = False
        self.heart_rate = httpx.Response(404)
        self.status = None

    def add(self, id, ago=1, start="18:00:00", minutes=30, distance=5000, type="running",
            parent=17, elapsed=None, description=None):
        self.activities.append({
            "activityId": id, "description": description,
            "activityType": {"typeId": 0, "typeKey": type, "parentTypeId": parent},
            "startTimeLocal": f"{day(ago)} {start}", "duration": minutes * 60 + 0.004,
            "elapsedDuration": (elapsed or minutes) * 60, "distance": distance,
        })

    def handle(self, request):
        self.requests.append(request)
        if self.down:
            raise httpx.ConnectError("down")
        auth = request.headers["Authorization"]
        if request.method == "POST":
            if auth != "ApiKey good-key":
                return httpx.Response(401)
            payload = json.dumps({"exp": time.time() + 86400, "n": len(self.tokens)}).encode()
            token = "x." + base64.urlsafe_b64encode(payload).decode().rstrip("=") + ".x"
            self.tokens.append(token)
            return httpx.Response(200, text=token)
        if self.status:
            return httpx.Response(self.status)
        if auth != f"Bearer {self.tokens[-1]}":
            return httpx.Response(401)
        if request.url.path == garmin.HEART_RATE_PATH:
            if callable(self.heart_rate):
                return httpx.Response(200, json=self.heart_rate(request.url.params["date"]))
            return self.heart_rate
        params = request.url.params
        found = [a for a in self.activities if a["startTimeLocal"][:10] >= params["startDate"]]
        start = int(params["start"])
        return httpx.Response(200, json=found[start:start + int(params["limit"])])


@pytest.fixture
def watch(monkeypatch):
    fake = FakeGarmin()
    garmin._tokens.clear()
    garmin._resting_checked.clear()
    monkeypatch.setattr(garmin, "open_client", lambda: httpx.Client(
        base_url="https://garmin.test", transport=httpx.MockTransport(fake.handle),
    ))
    return fake


def connect(client, headers, **changes):
    res = client.put("/garmin/", json={**CONNECT, **changes}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def sync(client, headers):
    res = client.post("/garmin/sync", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


# Bringing workouts in

def test_connecting_brings_in_workouts(client, alice, watch):
    watch.add(1, ago=2, minutes=30.5, distance=5012.4, description="Easy")

    status = connect(client, alice)

    assert status["connected"] and status["changed"] and status["error"] is None
    [run] = workouts(client, alice)
    assert (run["workout_type"], run["distance_meters"], run["duration_minutes"]) == ("running", 5012, 30.5)
    assert (run["workout_date"], run["notes"], run["garmin_status"]) == (day(2), "Easy", "imported")


@pytest.mark.parametrize("type, parent, expected", [
    ("trail_running", 1, "running"),
    ("cycling", 17, "biking"),
    ("road_biking", 2, "biking"),
    ("indoor_rowing", 29, "rowing"),
    ("strength_training", 29, "lifting"),
    ("yoga", 29, "recovery"),
    ("walking", 17, None),
    ("multi_sport", 17, None),
])
def test_activity_types(client, alice, watch, type, parent, expected):
    watch.add(1, type=type, parent=parent, distance=None)
    connect(client, alice)
    assert [w["workout_type"] for w in workouts(client, alice)] == ([expected] if expected else [])


def test_all_pages_are_read_and_unusable_ones_skipped(client, alice, watch):
    for id in range(1, 121):
        watch.add(id, ago=id)
    watch.activities[3]["duration"] = None
    connect(client, alice)
    assert len(workouts(client, alice)) == 119


def test_syncing_again_adds_only_new_workouts(client, alice, watch):
    watch.add(1, ago=100)
    connect(client, alice)
    assert sync(client, alice)["changed"] is False
    assert watch.requests[-1].url.params["startDate"] >= day(15)

    watch.add(2, ago=5)
    assert sync(client, alice)["changed"] is True
    assert sync(client, alice)["changed"] is False
    assert len(workouts(client, alice)) == 2
    assert len(watch.tokens) == 1


def test_workouts_before_the_start_date_are_left_out(client, alice, watch):
    watch.add(1, ago=30)
    watch.add(2, ago=3)
    connect(client, alice, start_date=day(10))
    assert [w["workout_date"] for w in workouts(client, alice)] == [day(3)]


def test_deleted_workout_does_not_come_back(client, alice, watch):
    watch.add(1)
    connect(client, alice)
    client.delete(f"/workouts/{workouts(client, alice)[0]['id']}", headers=alice)
    sync(client, alice)
    client.delete("/garmin/", headers=alice)
    connect(client, alice)
    assert workouts(client, alice) == []


# The same workout from two places

def test_workout_logged_by_hand_is_matched_and_kept_as_typed(client, alice, watch):
    log(client, alice, workout_type="running", duration_minutes=30, distance_meters=5000, intensity_rpe=7)
    watch.add(1, minutes=31.2, distance=5120)
    connect(client, alice)
    [only] = workouts(client, alice)
    assert (only["duration_minutes"], only["intensity_rpe"], only["garmin_status"]) == (30, 7, "matched")


@pytest.mark.parametrize("other", [
    {"workout_date": day(2)}, {"distance_meters": 6000}, {"duration_minutes": 45},
    {"workout_type": "biking"},
])
def test_different_workouts_are_not_matched(client, alice, watch, other):
    log(client, alice, **{"workout_type": "running", "duration_minutes": 30, **other})
    watch.add(1)
    connect(client, alice)
    assert len(workouts(client, alice)) == 2


def test_rows_already_here_from_one_watch_session(client, alice, logbook, watch):  # noqa: F811
    """Two rows, with rest between, that the watch recorded as one session."""
    logbook.add(1, distance=2000, minutes=8)
    logbook.add(2, distance=5000, minutes=20)
    logbook.rows[0]["date"] = f"{day(1)} 18:10:00"
    logbook.rows[1]["date"] = f"{day(1)} 18:35:00"
    connect_concept2(client, alice)

    watch.add(1, minutes=34, distance=6100, type="indoor_rowing", parent=29)
    connect(client, alice)

    found = {w["distance_meters"]: w["garmin_status"] for w in workouts(client, alice)}
    assert found == {2000: None, 5000: "matched"}


def test_rows_arriving_after_the_watch_session(client, alice, logbook, watch):  # noqa: F811
    connect_concept2(client, alice)
    watch.add(1, minutes=34, distance=6100, type="indoor_rowing", parent=29)
    connect(client, alice)
    logbook.add(1, distance=2000, minutes=8)
    logbook.add(2, distance=5000, minutes=20)
    logbook.rows[0]["date"] = f"{day(1)} 18:10:00"
    logbook.rows[1]["date"] = f"{day(1)} 18:35:00"

    sync_concept2(client, alice)
    sync(client, alice)

    rows = workouts(client, alice)
    assert sorted((w["distance_meters"], w["duration_minutes"]) for w in rows) == [(2000, 8), (5000, 20)]


def test_edited_numbers_survive_a_later_row(client, alice, logbook, watch):  # noqa: F811
    connect_concept2(client, alice)
    watch.add(1, minutes=34, distance=6100, type="indoor_rowing", parent=29)
    connect(client, alice)
    [row] = workouts(client, alice)
    client.put(f"/workouts/{row['id']}", headers=alice, json={
        "workout_type": "rowing", "duration_minutes": 25, "distance_meters": 6000, "intensity_rpe": 8,
    })
    logbook.add(1, distance=5000, minutes=20)

    sync_concept2(client, alice)

    [only] = workouts(client, alice)
    assert (only["duration_minutes"], only["distance_meters"], only["concept2_status"]) == (25, 6000, "matched")


def test_rows_at_another_time_of_day_are_separate(client, alice, logbook, watch):  # noqa: F811
    logbook.add(1, distance=5000, minutes=20)
    connect_concept2(client, alice)
    watch.add(1, start="06:00:00", minutes=50, distance=11000, type="indoor_rowing", parent=29)
    connect(client, alice)
    assert len(workouts(client, alice)) == 2


def test_older_rows_get_their_end_time(client, alice, logbook, watch):  # noqa: F811
    """Rows from before the app kept end times are filled in by a full sync."""
    logbook.add(1, distance=5000, minutes=20)
    connect_concept2(client, alice)
    with SessionLocal() as db:
        db.query(Concept2Result).update({"ended_at": None})
        db.query(Concept2Connection).update({"last_synced_at": None})
        db.commit()

    assert sync_concept2(client, alice)["changed"] is False
    watch.add(1, minutes=34, distance=6100, type="indoor_rowing", parent=29)
    connect(client, alice)

    assert len(workouts(client, alice)) == 1


# Problems

def test_rejected_key_is_not_saved(client, alice, watch):
    res = client.put("/garmin/", json={**CONNECT, "api_key": "bad"}, headers=alice)
    assert res.status_code == 400
    assert client.get("/garmin/", headers=alice).json()["connected"] is False


def test_failed_sync_is_reported_and_recovers(client, alice, watch):
    connect(client, alice)
    watch.add(1)
    watch.down = True
    assert "Couldn't reach Garmin" in sync(client, alice)["error"]
    watch.down = False
    watch.status = 429
    assert "slow down" in sync(client, alice)["error"]
    watch.status = 401
    assert "didn't let the app" in sync(client, alice)["error"]
    watch.status = None
    assert sync(client, alice)["error"] is None
    assert len(workouts(client, alice)) == 1


def test_a_token_that_stops_working_is_replaced(client, alice, watch):
    connect(client, alice)
    watch.tokens.append("newer")
    assert sync(client, alice)["error"] is None


def test_key_is_never_returned(client, alice, watch):
    responses = [
        client.put("/garmin/", json=CONNECT, headers=alice),
        client.get("/garmin/", headers=alice),
        client.post("/garmin/sync", headers=alice),
        client.put("/garmin/", json={**CONNECT, "api_key": "has space"}, headers=alice),
    ]
    assert all("good-key" not in r.text and "has space" not in r.text for r in responses)


def test_connections_are_private(client, alice, bob, watch):
    watch.add(1)
    connect(client, alice)
    assert client.get("/garmin/", headers=bob).json()["connected"] is False
    assert client.post("/garmin/sync", headers=bob).status_code == 404
    assert workouts(client, bob) == []
    assert client.get("/garmin/").status_code == 401


@pytest.mark.skipif(
    engine.dialect.name != "postgresql",
    reason="SQLite doesn't apply ON DELETE CASCADE unless asked to",
)
def test_deleting_the_account_forgets_garmin(client, alice, watch):
    watch.add(1)
    connect(client, alice)
    res = client.post("/me/delete", json={"current_password": PASSWORD}, headers=alice)
    assert res.status_code == 200, res.text
    with SessionLocal() as db:
        assert db.query(GarminConnection).count() == 0
        assert db.query(GarminActivity).count() == 0


def test_a_missing_distance_can_be_added_and_stays(client, alice, logbook, watch):  # noqa: F811
    connect_concept2(client, alice)
    watch.add(1, minutes=30, distance=None, type="indoor_rowing", parent=29)
    connect(client, alice)
    [row] = workouts(client, alice)
    assert row["distance_meters"] is None

    res = client.put(f"/workouts/{row['id']}", headers=alice, json={
        "workout_type": "rowing", "duration_minutes": row["duration_minutes"], "distance_meters": 7000,
    })
    assert res.status_code == 200, res.text
    watch.activities[0]["distance"] = 6500
    sync(client, alice)
    logbook.add(1, distance=6900, minutes=30)
    sync_concept2(client, alice)

    [only] = workouts(client, alice)
    assert (only["distance_meters"], only["concept2_status"]) == (7000, "matched")
