import json

from app.db.session import SessionLocal, engine
from app.models.concept2 import Concept2Connection
from app.models.goal import Goal
from app.models.login_session import LoginSession
from app.models.user import User
from app.models.workout import Workout
from tests.conftest import PASSWORD

NEW_PASSWORD = "a-different-password"


def log_in(client, email="alice@example.com", password=PASSWORD):
    res = client.post("/auth/login", data={"username": email, "password": password})
    client.cookies.clear()
    return res


def log_in_again(client):
    """Alice's login on a second device."""
    return {"Cookie": f"aequitas_session={log_in(client).cookies['aequitas_session']}"}


def add_training(client, headers, note):
    workout = {"workout_type": "rowing", "duration_minutes": 30, "distance_meters": 6000, "notes": note}
    goal = {"goal_type": "strength", "title": note, "target_value": 100, "unit": "kg"}
    assert client.post("/workouts/", json=workout, headers=headers).status_code == 200
    assert client.post("/goals/", json=goal, headers=headers).status_code == 201


def test_account_routes_require_login(client):
    for method, path in [
        ("GET", "/me"),
        ("PATCH", "/me"),
        ("PUT", "/me/email"),
        ("PUT", "/me/password"),
        ("POST", "/me/logout-others"),
        ("GET", "/me/export"),
        ("POST", "/me/delete"),
    ]:
        res = client.request(method, path, json={} if method != "GET" else None)
        assert res.status_code == 401, f"{method} {path}"


def test_account_never_shows_the_password_hash(client, alice):
    assert set(client.get("/me", headers=alice).json()) == {
        "email", "first_name", "last_name", "created_at",
        "rowing_unit", "running_unit", "biking_unit", "weight_unit", "rowing_display", "running_display",
        "week_start", "birth_year", "sex", "weight_kg", "fitness_level",
        "max_heart_rate", "resting_heart_rate", "garmin_resting_heart_rate",
        "weekly_hours", "max_weekly_hours", "easy_row_meters", "free_days", "plan_start",
    }


def test_update_name(client, alice):
    res = client.patch("/me", json={"last_name": "  Smith "}, headers=alice)

    assert res.status_code == 200
    assert res.json()["first_name"] == "Test"
    assert res.json()["last_name"] == "Smith"

    client.patch("/me", json={"last_name": " "}, headers=alice)
    assert client.get("/me", headers=alice).json()["last_name"] is None


def test_profile_update_cannot_change_the_email(client, alice):
    client.patch("/me", json={"email": "x@example.com"}, headers=alice)

    assert client.get("/me", headers=alice).json()["email"] == "alice@example.com"


def test_update_preferences(client, alice, bob):
    assert client.get("/me", headers=alice).json()["running_unit"] == "mi"

    chosen = {
        "rowing_unit": "km",
        "running_unit": "km",
        "biking_unit": "km",
        "weight_unit": "lb",
        "rowing_display": "watts",
        "running_display": "speed",
        "week_start": "sunday",
    }
    assert client.patch("/me", json=chosen, headers=alice).status_code == 200

    saved = client.get("/me", headers=alice).json()
    assert {name: saved[name] for name in chosen} == chosen
    assert saved["first_name"] == "Test"
    assert client.get("/me", headers=bob).json()["running_unit"] == "mi"


def test_changing_one_preference_keeps_the_others(client, alice):
    client.patch("/me", json={"running_unit": "km"}, headers=alice)
    client.patch("/me", json={"week_start": "sunday"}, headers=alice)

    assert client.get("/me", headers=alice).json()["running_unit"] == "km"


def test_unknown_preferences_are_rejected(client, alice):
    for bad in ({"running_unit": "m"}, {"biking_unit": "furlongs"}, {"week_start": None}):
        assert client.patch("/me", json=bad, headers=alice).status_code == 422


def test_change_email(client, alice):
    data = {"email": "Alice.New@example.com", "current_password": PASSWORD}
    res = client.put("/me/email", json=data, headers=alice)

    assert res.json()["email"] == "alice.new@example.com"
    assert log_in(client, "alice.new@example.com").status_code == 200
    assert log_in(client).status_code == 400


def test_change_email_rejects_wrong_password_and_taken_email(client, alice, bob):
    wrong = {"email": "new@example.com", "current_password": "wrong-password"}
    taken = {"email": "BOB@example.com", "current_password": PASSWORD}

    assert client.put("/me/email", json=wrong, headers=alice).status_code == 400
    assert client.put("/me/email", json=taken, headers=alice).status_code == 400
    assert client.get("/me", headers=alice).json()["email"] == "alice@example.com"


def test_change_password_logs_out_other_devices_only(client, alice, bob):
    phone = log_in_again(client)
    data = {"current_password": PASSWORD, "new_password": NEW_PASSWORD}

    assert client.put("/me/password", json=data, headers=alice).status_code == 200

    assert client.get("/me", headers=alice).status_code == 200
    assert client.get("/me", headers=phone).status_code == 401
    assert client.get("/me", headers=bob).status_code == 200
    assert log_in(client).status_code == 400
    assert log_in(client, password=NEW_PASSWORD).status_code == 200


def test_change_password_rejects_wrong_or_short_password(client, alice):
    wrong = {"current_password": "wrong-password", "new_password": NEW_PASSWORD}
    short = {"current_password": PASSWORD, "new_password": "short"}

    assert client.put("/me/password", json=wrong, headers=alice).status_code == 400
    assert client.put("/me/password", json=short, headers=alice).status_code == 422
    assert log_in(client).status_code == 200


def test_guessing_the_current_password_is_limited(client, alice, bob):
    guess = {"current_password": "wrong-password", "new_password": NEW_PASSWORD}
    for _ in range(10):
        assert client.put("/me/password", json=guess, headers=alice).status_code == 400

    right = {"current_password": PASSWORD}
    assert client.put("/me/password", json=guess, headers=alice).status_code == 429
    assert client.post("/me/delete", json=right, headers=alice).status_code == 429
    assert client.post("/me/delete", json=right, headers=bob).status_code == 200


def test_log_out_other_devices(client, alice, bob):
    phone = log_in_again(client)

    res = client.post("/me/logout-others", headers=alice)

    assert res.json() == {"ended": 1}
    assert client.get("/me", headers=alice).status_code == 200
    assert client.get("/me", headers=phone).status_code == 401
    assert client.get("/me", headers=bob).status_code == 200


def test_export_holds_only_your_own_data_and_no_secrets(client, alice, bob):
    add_training(client, alice, "from alice")
    add_training(client, bob, "from bob")

    res = client.get("/me/export", headers=alice)
    body = res.json()

    assert body["account"]["email"] == "alice@example.com"
    assert [w["notes"] for w in body["workouts"]] == ["from alice"]
    assert [g["title"] for g in body["goals"]] == ["from alice"]
    assert "bob" not in res.text
    assert "argon2" not in json.dumps(body)


def test_delete_account_needs_the_password(client, alice):
    res = client.post("/me/delete", json={"current_password": "wrong"}, headers=alice)

    assert res.status_code == 400
    assert client.get("/me", headers=alice).status_code == 200


def test_delete_account_removes_everything_of_yours_only(client, alice, bob):
    add_training(client, alice, "from alice")
    add_training(client, bob, "from bob")
    phone = log_in_again(client)

    res = client.post("/me/delete", json={"current_password": PASSWORD}, headers=alice)

    assert res.status_code == 200
    assert client.get("/me", headers=alice).status_code == 401
    assert client.get("/me", headers=phone).status_code == 401
    assert log_in(client).status_code == 400
    assert len(client.get("/workouts/", headers=bob).json()) == 1
    assert len(client.get("/goals/", headers=bob).json()) == 1

    db = SessionLocal()
    try:
        assert db.query(User).count() == 1
        assert db.query(Workout).count() == 1
        assert db.query(Goal).count() == 1
        # SQLite doesn't apply ON DELETE CASCADE unless asked to.
        if engine.dialect.name == "postgresql":
            assert db.query(LoginSession).count() == 1
    finally:
        db.close()


def test_delete_account_forgets_the_concept2_token(client, alice):
    if engine.dialect.name != "postgresql":
        return
    from datetime import date

    db = SessionLocal()
    try:
        user = db.query(User).one()
        db.add(Concept2Connection(user_id=user.id, token="t", start_date=date(2026, 1, 1)))
        db.commit()

        client.post("/me/delete", json={"current_password": PASSWORD}, headers=alice)

        assert db.query(Concept2Connection).count() == 0
    finally:
        db.close()
