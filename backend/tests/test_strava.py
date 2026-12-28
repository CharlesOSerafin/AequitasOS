"""Importing a Strava file. Every activity here is made up."""
import csv
import io
from datetime import datetime

import pytest

from app.db.session import SessionLocal
from app.models.garmin import GarminActivity
from app.models.strava import StravaActivity
from tests.conftest import PASSWORD
from tests.test_concept2 import connect as connect_concept2
from tests.test_concept2 import day, log, log_without_distance, logbook, workouts  # noqa: F401
from tests.test_concept2 import sync as sync_concept2
from tests.test_garmin import connect as connect_garmin
from tests.test_garmin import sync as sync_garmin
from tests.test_garmin import watch  # noqa: F401

# Strava repeats some names. See app/strava.py.
HEADER = [
    "Activity ID", "Activity Date", "Activity Name", "Activity Type", "Activity Description",
    "Elapsed Time", "Distance", "Max Heart Rate", "Activity Private Note", "Filename",
    "Elapsed Time", "Moving Time", "Distance", "Max Heart Rate", "Average Heart Rate",
    "Perceived Exertion",
]


class StravaFile:
    def __init__(self):
        self.rows = []
        self.header = HEADER

    def add(self, id, ago=1, start="12:00:00", minutes=20, meters=5000, type="Rowing",
            name="Made-up row", description="", recorded=False, moving=None, heart_rate="",
            max_heart_rate="", rpe="", date=None):
        date = date or datetime.fromisoformat(f"{day(ago)}T{start}").strftime("%b %-d, %Y, %-I:%M:%S %p")
        self.rows.append([
            id, date, name, type, description,
            minutes * 60, "" if meters is None else meters / 1000, max_heart_rate, "Private words",
            f"activities/{id}.fit.gz" if recorded else "",
            minutes * 60.0, (moving or minutes) * 60.0, "" if meters is None else float(meters),
            max_heart_rate, heart_rate, rpe,
        ])

    @property
    def text(self):
        out = io.StringIO()
        csv.writer(out).writerows([self.header, *self.rows])
        return out.getvalue()


@pytest.fixture
def file():
    return StravaFile()


def body(file, zone="UTC", **more):
    return {"activities_csv": file.text, "time_zone": zone, **more}


def preview(client, headers, file, zone="UTC"):
    res = client.post("/strava/preview", json=body(file, zone), headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def statuses(client, headers, file):
    return {i["activity_id"]: (i["status"], i["reasons"]) for i in preview(client, headers, file)["items"]}


def load(client, headers, file, ids=None, zone="UTC"):
    """Import the new activities, or only these."""
    if ids is None:
        ids = [i["activity_id"] for i in preview(client, headers, file, zone)["items"] if i["status"] == "new"]
    res = client.post("/strava/import", json=body(file, zone, activity_ids=ids), headers=headers)
    assert res.status_code == 200, res.text
    return res.json()["added"]


# Reading the file

def test_import_adds_workouts(client, alice, file):
    file.add(1, ago=3, minutes=52, meters=12500, name="5 x 2500 easy", description="Felt fine", rpe="6")

    assert statuses(client, alice, file) == {1: ("new", [])}
    assert workouts(client, alice) == []  # A preview saves nothing.
    assert load(client, alice, file) == 1

    [row] = workouts(client, alice)
    assert (row["workout_type"], row["distance_meters"], row["duration_minutes"]) == ("rowing", 12500, 52)
    assert (row["workout_date"], row["notes"]) == (day(3), "5 x 2500 easy\nFelt fine")
    assert (row["strava_status"], row["intensity_rpe"]) == ("imported", 6)


def test_types_the_app_does_not_log_are_counted(client, alice, file):
    for id, type in enumerate(["Walk", "Walk", "Swim", "Trail Run", "Ride", "Weight Training", "Yoga"], 1):
        file.add(id, ago=id, type=type, meters=None)
    found = preview(client, alice, file)
    assert found["left_out"] == {"Walk": 2, "Swim": 1}
    assert [i["workout_type"] for i in found["items"]] == ["recovery", "lifting", "biking", "running"]


def test_strava_names_are_not_kept_as_notes(client, alice, file):
    file.add(1, name="Morning Run", type="Run", minutes=30)
    load(client, alice, file)
    assert workouts(client, alice)[0]["notes"] is None


@pytest.mark.parametrize("zone, expected", [("UTC", "2026-11-05"), ("America/Los_Angeles", "2026-11-04")])
@pytest.mark.parametrize("date", ["Nov 5, 2026, 3:30:00 AM", "Nov 5, 2026, 3:30:00\u202fAM", "5 Nov 2026, 03:30:00"])
def test_dates_are_in_the_users_time_zone(client, alice, file, zone, expected, date):
    file.add(1, date=date)
    load(client, alice, file, zone=zone)
    assert workouts(client, alice)[0]["workout_date"] == expected


def test_pauses_count_for_lifting_only(client, alice, file):
    file.add(1, type="Weight Training", minutes=60, moving=15, meters=None)
    file.add(2, type="Run", minutes=60, moving=50, meters=10000)
    load(client, alice, file)
    assert {w["workout_type"]: w["duration_minutes"] for w in workouts(client, alice)} == {
        "lifting": 60, "running": 50,
    }


def test_distance_falls_back_to_the_users_unit(client, alice, file):
    file.add(1, ago=1)
    file.add(2, ago=2)
    file.add(3, ago=3)
    for row in file.rows:
        row[6] = row[12] / 1609.344
    file.rows[2][12] = ""
    load(client, alice, file)
    assert [w["distance_meters"] for w in workouts(client, alice)] == [5000, 5000, 5000]


def test_unusable_entries_are_counted(client, alice, file):
    file.add(1, minutes=0)
    file.add(2, date="yesterday")
    file.add("x")
    file.add(4, ago=-5)
    file.add(5, minutes=2000)
    file.add(6)
    file.rows.append([7])  # Cut short, so it has no type.
    found = preview(client, alice, file)
    assert (found["unreadable"], [i["activity_id"] for i in found["items"]]) == (5, [6])


@pytest.mark.parametrize("text", ["hello", "\n", "a,b\n1,2", "ID de l'activité,Date de l'activité\n1,2", 'a"\x00,"' + "x" * 200_000])
def test_other_files_are_refused(client, alice, text):
    res = client.post("/strava/preview", json={"activities_csv": text, "time_zone": "UTC"}, headers=alice)
    assert res.status_code == 400


@pytest.mark.parametrize("zone", ["Nowhere/Land", "../../etc/passwd", "America"])
def test_unknown_time_zones_are_refused(client, alice, file, zone):
    file.add(1)
    assert client.post("/strava/preview", json=body(file, zone), headers=alice).status_code == 422


# What's already here

def test_importing_again_adds_nothing(client, alice, file):
    log(client, alice, workout_date=day(9))
    for id in range(1, 4):
        file.add(id, ago=id)
    file.add(4, ago=4)
    file.add(5, ago=4)  # The same as 4.
    file.add(6, ago=9, meters=9000, minutes=36)

    before = statuses(client, alice, file)
    assert (before[5], before[6]) == (("unclear", ["repeated"]), ("unclear", ["same_day"]))
    assert load(client, alice, file) == 4
    after = statuses(client, alice, file)
    assert [after[id][0] for id in range(1, 7)] == ["here"] * 4 + ["unclear"] * 2
    assert load(client, alice, file) == 0
    assert load(client, alice, file, ids=[1, 2, 3, 4]) == 0
    assert len(workouts(client, alice)) == 5


def test_unclear_ones_can_be_chosen(client, alice, file):
    file.add(1)
    file.add(2)
    assert load(client, alice, file, ids=[1, 2]) == 2
    assert {s for s, _ in statuses(client, alice, file).values()} == {"here"}


def test_deleted_workout_does_not_come_back(client, alice, file):
    file.add(1)
    load(client, alice, file)
    [row] = workouts(client, alice)
    client.delete(f"/workouts/{row['id']}", headers=alice)
    assert load(client, alice, file, ids=[1]) == 0
    assert workouts(client, alice) == []


def test_workout_logged_here_is_kept_as_typed(client, alice, file):
    log(client, alice, distance_meters=5000, duration_minutes=20, notes="Mine")
    file.add(1, meters=5020, minutes=20.3, name="Other words")
    assert statuses(client, alice, file) == {1: ("here", [])}
    load(client, alice, file)
    [row] = workouts(client, alice)
    assert (row["notes"], row["distance_meters"], row["strava_status"]) == ("Mine", 5000, "matched")


@pytest.mark.parametrize("typed, expected", [
    ({"distance_meters": 12500, "duration_minutes": 52}, "here"),
    ({"distance_meters": 12500, "duration_minutes": 55}, "here"),
    ({"distance_meters": None, "duration_minutes": 52}, "here"),
    ({"distance_meters": 12500, "duration_minutes": 70}, "unclear"),  # With rest.
    ({"distance_meters": 14500, "duration_minutes": 62}, "unclear"),  # With a warm-up.
])
def test_rows_typed_here_before_the_file_arrives(client, alice, file, typed, expected):
    save = log if typed["distance_meters"] else log_without_distance
    save(client, alice, workout_date=day(9), **{**typed, "distance_meters": typed["distance_meters"] or 12500})
    file.add(1, ago=9, meters=12500, minutes=52, name="5 x 2500 easy")
    assert statuses(client, alice, file)[1][0] == expected
    assert load(client, alice, file) == 0
    assert len(workouts(client, alice)) == 1


def test_only_older_workouts_are_new_once_a_year_was_typed_in(client, alice, file):
    # The last year is here by hand, some days twice. Before that, nothing is.
    types = [("Rowing", "rowing"), ("Run", "running"), ("Weight Training", "lifting")]
    for i in range(48):
        type, kind = types[i % 3]
        meters = None if kind == "lifting" else 5000 + 150 * i
        ago, minutes = 1 + 7 * (i // 4), 25.37 + i / 3
        log(client, alice, workout_type=kind, distance_meters=meters and round(meters, -2),
            duration_minutes=round(minutes, 1), workout_date=day(ago))
        file.add(100 + i, ago=ago, type=type, minutes=minutes, meters=meters, recorded=i % 2 == 0)
    for i in range(10):
        file.add(i + 1, ago=400 + i)

    found = statuses(client, alice, file)
    assert {id for id, (status, _) in found.items() if status == "new"} == set(range(1, 11))
    assert all(found[100 + i][0] == "here" for i in range(48))
    assert load(client, alice, file) == 10
    assert len(workouts(client, alice)) == 58


def test_two_workouts_in_a_day_each_match_their_own(client, alice, file):
    log(client, alice, distance_meters=5000, duration_minutes=20)
    log(client, alice, distance_meters=10000, duration_minutes=42)
    file.add(1, meters=10000, minutes=42)
    file.add(2, meters=5000, minutes=20)
    file.add(3, meters=2000, minutes=7)
    assert statuses(client, alice, file) == {1: ("here", []), 2: ("here", []), 3: ("new", [])}


def test_one_entry_for_pieces_that_are_here(client, alice, file):
    for minutes in (15.7, 15.8, 15.9):
        log(client, alice, distance_meters=4000, duration_minutes=minutes)
    file.add(1, meters=12000, minutes=47)
    assert statuses(client, alice, file) == {1: ("here", [])}


def test_same_workout_dated_a_day_off_is_unclear(client, alice, file):
    log(client, alice, distance_meters=8123, duration_minutes=33.1, workout_date=day(2))
    file.add(1, ago=1, meters=8123, minutes=33.1)
    file.add(2, ago=3, meters=7000, minutes=33.1)
    assert statuses(client, alice, file) == {1: ("unclear", ["next_day"]), 2: ("new", [])}


def test_devices_recording_together_are_the_same_session(client, alice, file, watch, logbook):  # noqa: F811
    # The watch counted rest and guessed the distance. The row ended at 18:30.
    watch.add(1, ago=2, start="09:00:00", minutes=70, distance=9000, type="rowing")
    logbook.add(1, ago=5, distance=6000, minutes=24)
    connect_garmin(client, alice)
    connect_concept2(client, alice)
    file.add(1, ago=2, start="09:01:00", minutes=55, meters=12000, recorded=True)
    file.add(2, ago=5, start="18:00:00", minutes=40, meters=9000, recorded=True)
    file.add(3, ago=2, start="09:01:00", minutes=55, meters=12000)  # Typed in, so its time may be a guess.
    assert statuses(client, alice, file) == {1: ("here", []), 2: ("here", []), 3: ("unclear", ["repeated"])}


def test_workout_deleted_here_does_not_come_back_through_strava(client, alice, file, watch):  # noqa: F811
    watch.add(1, ago=2, start="09:00:00")
    connect_garmin(client, alice)
    client.delete(f"/workouts/{workouts(client, alice)[0]['id']}", headers=alice)
    if engine_is_sqlite():  # It ignores ON DELETE SET NULL.
        with SessionLocal() as db:
            db.query(GarminActivity).update({"workout_id": None})
            db.commit()
    file.add(1, ago=2, start="09:00:00", type="Run", recorded=True)
    assert statuses(client, alice, file) == {1: ("here", [])}


def engine_is_sqlite():
    with SessionLocal() as db:
        return db.get_bind().dialect.name == "sqlite"


# Syncing afterwards

def test_later_syncs_do_not_repeat_an_import(client, alice, file, watch, logbook):  # noqa: F811
    connect_garmin(client, alice)
    connect_concept2(client, alice)
    file.add(1, ago=2, meters=12000, minutes=47)  # Typed in.
    file.add(2, ago=3, start="09:00:00", type="Run", meters=8000, minutes=40, recorded=True)
    file.add(3, ago=4, start="18:00:00", meters=9000, minutes=45, recorded=True)
    assert load(client, alice, file) == 3

    logbook.add(1, ago=2, distance=12000, minutes=47.2)
    watch.add(1, ago=3, start="09:00:30", minutes=60, distance=9500)
    # Two rows during one recording. The first takes over its numbers.
    logbook.add(2, ago=4, distance=3000, minutes=12)
    logbook.rows[-1]["date"] = f"{day(4)} 18:15:00"
    logbook.add(3, ago=4, distance=5000, minutes=20)
    logbook.rows[-1]["date"] = f"{day(4)} 18:44:00"
    sync_garmin(client, alice)
    sync_concept2(client, alice)

    found = {(w["workout_date"], w["distance_meters"], w["strava_status"]) for w in workouts(client, alice)}
    assert found == {
        (day(2), 12000, "imported"), (day(3), 8000, "imported"),
        (day(4), 3000, "imported"), (day(4), 5000, None),
    }


# Paces and estimates

def test_impossible_pace_is_unclear(client, alice, file):
    file.add(1, ago=1, meters=7000, minutes=14)  # 1:00 per 500 m.
    file.add(2, ago=2, meters=2000, minutes=6.2)  # Fast, but people do it.
    file.add(3, ago=3, meters=500, minutes=1.4)
    file.add(4, ago=4, type="Run", meters=10000, minutes=20)
    file.add(5, ago=5, type="Ride", meters=40000, minutes=62)
    unclear = {id for id, (status, _) in statuses(client, alice, file).items() if status == "unclear"}
    assert unclear == {1, 4}


def test_impossible_pace_does_not_affect_estimates(client, alice, file):
    client.patch("/me", json={"birth_year": 2005, "sex": "male", "weight_kg": 85, "fitness_level": "good"}, headers=alice)
    file.add(1, ago=1, meters=10000, minutes=41, name="Steady")
    load(client, alice, file)
    [steady] = workouts(client, alice)
    assert steady["estimated_rpe"]

    file.add(2, ago=2, meters=7000, minutes=14, name="Odd")
    load(client, alice, file, ids=[2])
    found = {w["notes"]: w["estimated_rpe"] for w in workouts(client, alice)}
    assert found == {"Steady": steady["estimated_rpe"], "Odd": 4}


def test_heart_rate_counts_in_estimates(client, alice, file):
    client.patch("/me", json={"birth_year": 1996, "sex": "male", "weight_kg": 80, "fitness_level": "good"}, headers=alice)
    file.add(1, ago=1, type="Run", meters=None, minutes=60, heart_rate="110", max_heart_rate="130")
    file.add(2, ago=2, type="Run", meters=None, minutes=60, heart_rate="180", max_heart_rate="195")
    load(client, alice, file)
    hard, easy = sorted((w["estimated_rpe"] for w in workouts(client, alice)), reverse=True)
    assert hard > 7 and easy < 3


# Privacy

def test_private_notes_are_not_kept(client, alice, file):
    file.add(1)
    load(client, alice, file)
    assert "Private words" not in client.get("/workouts/", headers=alice).text


def test_imports_are_private(client, alice, bob, file):
    file.add(1)
    load(client, alice, file)
    assert statuses(client, bob, file) == {1: ("new", [])}
    assert load(client, bob, file) == 1
    assert len(workouts(client, alice)) == len(workouts(client, bob)) == 1
    assert client.post("/strava/preview", json=body(file)).status_code == 401
    assert client.post("/strava/import", json=body(file, activity_ids=[1])).status_code == 401


def test_deleting_the_account_forgets_strava(client, alice, file):
    file.add(1)
    load(client, alice, file)
    if engine_is_sqlite():
        pytest.skip("SQLite ignores ON DELETE CASCADE here")
    assert client.post("/me/delete", json={"current_password": PASSWORD}, headers=alice).status_code == 200
    with SessionLocal() as db:
        assert db.query(StravaActivity).count() == 0
