from datetime import datetime, timedelta, timezone

from app.db.session import SessionLocal
from app.models.login_session import LoginSession
from tests.conftest import PASSWORD


def login(client, email="alice@example.com"):
    return client.post("/auth/login", data={"username": email, "password": PASSWORD})


def test_login_cookie_is_hidden_from_scripts_and_other_sites(client, alice):
    res = login(client)
    cookie = res.headers["set-cookie"].lower()

    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert res.cookies["aequitas_session"] not in res.text


def test_logout_ends_the_session_on_the_server(client, alice):
    assert client.get("/me", headers=alice).status_code == 200

    res = client.post("/auth/logout", headers=alice)

    assert res.status_code == 200
    # The same cookie, replayed as if someone had copied it.
    assert client.get("/me", headers=alice).status_code == 401


def test_logout_leaves_other_devices_logged_in(client, alice):
    phone = {"Cookie": f"aequitas_session={login(client).cookies['aequitas_session']}"}
    client.cookies.clear()

    client.post("/auth/logout", headers=alice)

    assert client.get("/me", headers=phone).status_code == 200


def test_logout_without_a_session_is_fine(client):
    assert client.post("/auth/logout").status_code == 200


def test_expired_session_is_rejected_and_cleaned_up(client, alice):
    db = SessionLocal()
    try:
        db.query(LoginSession).update(
            {"expires_at": datetime.now(timezone.utc) - timedelta(minutes=1)}
        )
        db.commit()

        assert client.get("/me", headers=alice).status_code == 401

        login(client)
        assert db.query(LoginSession).count() == 1
    finally:
        db.close()


def test_made_up_session_is_rejected(client, alice):
    res = client.get("/me", headers={"Cookie": "aequitas_session=not-a-real-token"})

    assert res.status_code == 401


def test_database_copy_cannot_be_used_to_log_in(client, alice):
    token = alice["Cookie"].split("=", 1)[1]
    db = SessionLocal()
    try:
        stored = db.query(LoginSession).one().token_hash
    finally:
        db.close()

    assert stored != token
    res = client.get("/me", headers={"Cookie": f"aequitas_session={stored}"})
    assert res.status_code == 401
