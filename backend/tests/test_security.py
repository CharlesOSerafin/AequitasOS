import os
import subprocess
import sys
from pathlib import Path

import pytest

from tests.conftest import PASSWORD

ORIGIN = "http://testserver"
WORKOUT = {"workout_type": "rowing", "duration_minutes": 30, "distance_meters": 6000}


@pytest.mark.parametrize("origin", ["https://evil.example.com", "http://testserver:9999", "null"])
def test_other_sites_cannot_change_data(client, alice, origin):
    headers = {**alice, "Origin": origin}

    assert client.post("/workouts/", headers=headers, json=WORKOUT).status_code == 403
    assert client.post(
        "/auth/login",
        headers={"Origin": origin},
        data={"username": "alice@example.com", "password": PASSWORD},
    ).status_code == 403
    assert client.get("/workouts/", headers=alice).json() == []


def test_the_apps_own_pages_can_change_data(client, alice):
    direct = client.post("/workouts/", headers={**alice, "Origin": ORIGIN}, json=WORKOUT)
    through_frontend = client.post(
        "/workouts/",
        headers={
            **alice,
            "Origin": "http://my-mac.local:3002",
            "X-Forwarded-Host": "My-Mac.local:3002",
        },
        json=WORKOUT,
    )

    assert direct.status_code == 200
    assert through_frontend.status_code == 200


def test_other_sites_cannot_read_responses(client, alice):
    res = client.get("/workouts/", headers={**alice, "Origin": "https://evil.example.com"})

    assert "access-control-allow-origin" not in res.headers


def test_rejected_input_is_not_repeated_back(client):
    res = client.post(
        "/auth/register", json={"email": "a@example.com", "password": "short"}
    )

    assert res.status_code == 422
    assert "short" not in res.text.replace("too_short", "")


def test_inactive_user_cannot_log_in_or_use_session(client, alice):
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "alice@example.com").one()
        user.is_active = False
        db.commit()
    finally:
        db.close()

    login = client.post(
        "/auth/login", data={"username": "alice@example.com", "password": PASSWORD}
    )

    assert login.status_code == 400
    assert client.get("/me", headers=alice).status_code == 401


def test_overlong_password_is_rejected(client):
    res = client.post(
        "/auth/register",
        json={"email": "long@example.com", "password": "x" * 129},
    )

    assert res.status_code == 422


def test_health_endpoint(client):
    assert client.get("/health").json() == {"status": "ok", "database": "connected"}


def test_security_headers_on_api_responses(client, alice):
    res = client.get("/me", headers=alice)

    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["cache-control"] == "no-store"


def test_postgres_scheme_is_normalized():
    out = subprocess.run(
        [sys.executable, "-c", "from app.core.config import DATABASE_URL; print(DATABASE_URL)"],
        cwd=Path(__file__).resolve().parents[1],
        env={**os.environ, "DATABASE_URL": "postgres://u:p@host:5432/db"},
        capture_output=True,
        text=True,
    )

    assert out.stdout.strip() == "postgresql+psycopg2://u:p@host:5432/db"
