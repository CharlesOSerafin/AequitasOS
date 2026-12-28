"""Concept2 sync, against a stand-in for Concept2's server."""
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app import concept2
from app.api import concept2 as concept2_api
from app.db.session import SessionLocal
from app.effort import refresh_estimates
from app.models.workout import Workout

TODAY = datetime.now(timezone.utc).date()
CONNECT = {"token": "good-token", "start_date": (TODAY - timedelta(days=365)).isoformat()}


def day(ago):
    return (TODAY - timedelta(days=ago)).isoformat()


class FakeLogbook:
    def __init__(self):
        self.rows = []
        self.requests = []
        self.posted = []
        self.down = False
        self.post_status = None
        self.page_size = 250

    def add(self, id, ago=1, distance=5000, minutes=20, type="rower", comments=None):
        self.rows.append({
            "id": id, "type": type, "date": f"{day(ago)} 18:30:00", "distance": distance,
            "time": round(minutes * 600), "comments": comments, "workout_type": "JustRow",
        })

    def handle(self, request):
        self.requests.append(request)
        if self.down:
            raise httpx.ConnectError("down")
        if request.headers["Authorization"] != "Bearer good-token":
            return httpx.Response(401, json={"message": "Unauthorized"})
        if request.method == "POST":
            if self.post_status:
                return httpx.Response(self.post_status, json={"message": "no"})
            row = json.loads(request.content)
            key = (row["date"], row["time"], row["distance"])
            if key in {(r["date"], r["time"], r["distance"]) for r in self.rows}:
                return httpx.Response(409, json={"message": "Duplicate result"})
            row = {**row, "id": 9000 + len(self.posted)}
            self.posted.append(row)
            self.rows.append(row)
            return httpx.Response(201, json={"data": row})
        page = int(request.url.params["page"])
        start = (page - 1) * self.page_size
        pages = max(1, -(-len(self.rows) // self.page_size))
        return httpx.Response(200, json={
            "data": self.rows[start:start + self.page_size],
            "meta": {"pagination": {"total_pages": pages, "current_page": page}},
        })


@pytest.fixture
def logbook(monkeypatch):
    fake = FakeLogbook()
    monkeypatch.setattr(concept2, "open_client", lambda token: httpx.Client(
        base_url="https://concept2.test",
        transport=httpx.MockTransport(fake.handle),
        headers={"Authorization": f"Bearer {token}"},
    ))
    return fake


@pytest.fixture
def sending(monkeypatch):
    monkeypatch.setattr(concept2, "CONCEPT2_ALLOW_SENDING", True)
    monkeypatch.setattr(concept2_api, "CONCEPT2_ALLOW_SENDING", True)


def connect(client, headers, **changes):
    res = client.put("/concept2/", json={**CONNECT, **changes}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def sync(client, headers):
    res = client.post("/concept2/sync", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def workouts(client, headers):
    return client.get("/workouts/", headers=headers).json()


def log_without_distance(client, headers, **changes):
    """A workout saved before a distance was required."""
    id = log(client, headers, **changes)["id"]
    with SessionLocal() as db:
        workout = db.get(Workout, id)
        workout.distance_meters = None
        refresh_estimates(db, workout.user_id)
        db.commit()
    return next(w for w in workouts(client, headers) if w["id"] == id)


def log(client, headers, **changes):
    data = {"workout_type": "rowing", "duration_minutes": 20, "distance_meters": 5000,
            "workout_date": day(1), **changes}
    res = client.post("/workouts/", json=data, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def age_workouts(hours):
    """Pretend every workout was logged this long ago."""
    with SessionLocal() as db:
        db.query(Workout).update(
            {"created_at": datetime.now(timezone.utc) - timedelta(hours=hours)}
        )
        db.commit()


# Bringing rows in

def test_connecting_brings_in_rows(client, alice, logbook):
    logbook.add(1, ago=2, distance=5012, minutes=19.755, comments="Steady")
    logbook.add(2, type="bike")
    logbook.add(3, type="skierg")

    status = connect(client, alice)

    assert status["connected"] and status["changed"] and status["error"] is None
    bike, row = workouts(client, alice)
    assert bike["workout_type"] == "biking"
    assert (row["workout_type"], row["distance_meters"], row["duration_minutes"]) == ("rowing", 5012, 19.75)
    assert (row["workout_date"], row["notes"], row["concept2_status"]) == (day(2), "Steady", "imported")


def test_syncing_again_adds_only_new_rows(client, alice, logbook):
    logbook.add(1)
    connect(client, alice)
    assert sync(client, alice)["changed"] is False
    assert "updated_after" in logbook.requests[-1].url.params

    logbook.add(2, distance=2000, minutes=7.5)
    assert sync(client, alice)["changed"] is True
    assert sync(client, alice)["changed"] is False
    assert len(workouts(client, alice)) == 2


def test_all_pages_are_read(client, alice, logbook):
    logbook.page_size = 2
    for id in range(1, 6):
        logbook.add(id, ago=id)

    connect(client, alice)

    assert len(workouts(client, alice)) == 5


def test_rows_before_the_start_date_are_left_out(client, alice, logbook):
    logbook.add(1, ago=30)
    logbook.add(2, ago=3)

    connect(client, alice, start_date=day(10))

    assert [w["workout_date"] for w in workouts(client, alice)] == [day(3)]


def test_row_logged_by_hand_is_matched_and_kept_as_typed(client, alice, logbook):
    log(client, alice, distance_meters=5000, duration_minutes=20, intensity_rpe=7)
    logbook.add(1, distance=5012, minutes=19.8)

    connect(client, alice)

    [only] = workouts(client, alice)
    assert (only["distance_meters"], only["intensity_rpe"]) == (5000, 7)
    assert only["concept2_status"] == "matched"


@pytest.mark.parametrize("other", [
    {"workout_date": day(2)},
    {"distance_meters": 6000},
    {"duration_minutes": 30},
    {"workout_type": "running"},
])
def test_different_workouts_are_not_matched(client, alice, logbook, other):
    log(client, alice, **other)
    logbook.add(1)

    connect(client, alice)

    assert len(workouts(client, alice)) == 2


def test_two_equal_rows_match_only_one_workout(client, alice, logbook):
    log(client, alice)
    logbook.add(1)
    logbook.add(2)

    connect(client, alice)

    assert sorted(w["concept2_status"] for w in workouts(client, alice)) == ["imported", "matched"]


def test_edits_and_deletes_here_survive_a_sync(client, alice, logbook):
    logbook.add(1, ago=1)
    logbook.add(2, ago=2)
    connect(client, alice)
    kept, removed = workouts(client, alice)
    client.put(f"/workouts/{kept['id']}", headers=alice, json={
        "workout_type": "rowing", "duration_minutes": 21, "distance_meters": 5000, "intensity_rpe": 8,
    })
    client.delete(f"/workouts/{removed['id']}", headers=alice)

    sync(client, alice)

    [only] = workouts(client, alice)
    assert (only["duration_minutes"], only["intensity_rpe"]) == (21, 8)


def test_reconnecting_does_not_duplicate(client, alice, logbook):
    logbook.add(1)
    connect(client, alice)
    assert client.delete("/concept2/", headers=alice).json()["connected"] is False
    assert len(workouts(client, alice)) == 1

    connect(client, alice)

    assert len(workouts(client, alice)) == 1


# Problems

def test_rejected_token_is_not_saved(client, alice, logbook):
    res = client.put("/concept2/", json={**CONNECT, "token": "bad"}, headers=alice)

    assert res.status_code == 400
    assert client.get("/concept2/", headers=alice).json()["connected"] is False


def test_failed_sync_is_reported_and_recovers(client, alice, logbook):
    connect(client, alice)
    logbook.add(1)
    logbook.down = True
    assert "Couldn't reach Concept2" in sync(client, alice)["error"]

    logbook.down = False
    assert sync(client, alice)["error"] is None
    assert len(workouts(client, alice)) == 1


def test_token_is_never_returned(client, alice, logbook):
    responses = [
        client.put("/concept2/", json=CONNECT, headers=alice),
        client.get("/concept2/", headers=alice),
        client.post("/concept2/sync", headers=alice),
        client.put("/concept2/", json={**CONNECT, "token": "has space"}, headers=alice),
    ]
    assert all("good-token" not in r.text and "has space" not in r.text for r in responses)


def test_connections_are_private(client, alice, bob, logbook):
    logbook.add(1)
    connect(client, alice)

    assert client.get("/concept2/", headers=bob).json()["connected"] is False
    assert client.post("/concept2/sync", headers=bob).status_code == 404
    assert workouts(client, bob) == []
    assert client.get("/concept2/").status_code == 401


# Sending rows

def turn_on_sending(client, headers):
    connect(client, headers)
    res = client.patch("/concept2/", json={"weight_class": "H"}, headers=headers)
    assert res.json()["weight_class"] == "H"


def test_row_is_sent_after_a_day_and_never_comes_back(client, alice, logbook, sending):
    turn_on_sending(client, alice)
    log(client, alice, distance_meters=6000, duration_minutes=25.5, notes="Hard", send_to_concept2=True)
    sync(client, alice)
    assert logbook.posted == []
    assert workouts(client, alice)[0]["concept2_status"] == "queued"

    age_workouts(hours=25)
    sync(client, alice)
    sync(client, alice)

    [posted] = logbook.posted
    assert {k: posted[k] for k in ("type", "date", "distance", "time", "weight_class", "comments")} == {
        "type": "rower", "date": f"{day(1)} 12:00:00", "distance": 6000,
        "time": 15300, "weight_class": "H", "comments": "Hard",
    }
    [only] = workouts(client, alice)
    assert only["concept2_status"] == "sent"


def test_row_already_in_concept2_is_not_sent(client, alice, logbook, sending):
    turn_on_sending(client, alice)
    log(client, alice, send_to_concept2=True)
    logbook.add(1, distance=5003, minutes=19.9)
    age_workouts(hours=25)

    sync(client, alice)

    assert logbook.posted == []
    assert [w["concept2_status"] for w in workouts(client, alice)] == ["matched"]


def test_only_chosen_rows_are_sent(client, alice, logbook, sending):
    log(client, alice, workout_date=day(5))  # from before connecting
    logbook.add(1, ago=3)
    turn_on_sending(client, alice)
    log(client, alice, distance_meters=7000)  # sending not ticked
    log(client, alice, workout_type="running", send_to_concept2=True)
    age_workouts(hours=25)

    sync(client, alice)

    assert logbook.posted == []


@pytest.mark.parametrize("status, expected", [(422, "refused"), (409, "matched")])
def test_row_concept2_turns_down_is_not_retried(client, alice, logbook, sending, status, expected):
    turn_on_sending(client, alice)
    log(client, alice, send_to_concept2=True)
    age_workouts(hours=25)
    logbook.post_status = status

    sync(client, alice)
    sync(client, alice)

    assert workouts(client, alice)[0]["concept2_status"] == expected
    assert sum(r.method == "POST" for r in logbook.requests) == 1


def test_row_stays_queued_when_the_token_cannot_send(client, alice, logbook, sending):
    turn_on_sending(client, alice)
    log(client, alice, send_to_concept2=True)
    age_workouts(hours=25)
    logbook.post_status = 403
    logbook.add(1, ago=4, distance=10000, minutes=40)

    status = sync(client, alice)

    assert "doesn't let this token send" in status["error"]
    assert {w["concept2_status"] for w in workouts(client, alice)} == {"queued", "imported"}


def test_nothing_is_sent_until_the_server_allows_it(client, alice, logbook):
    turn_on_sending(client, alice)
    log(client, alice, send_to_concept2=True)
    age_workouts(hours=25)

    assert sync(client, alice)["sending_allowed"] is False
    assert logbook.posted == []


def test_deleting_here_never_deletes_in_concept2(client, alice, logbook, sending):
    logbook.add(1)
    turn_on_sending(client, alice)
    client.delete(f"/workouts/{workouts(client, alice)[0]['id']}", headers=alice)
    sync(client, alice)

    assert {r.method for r in logbook.requests} == {"GET"}
    assert len(logbook.rows) == 1
