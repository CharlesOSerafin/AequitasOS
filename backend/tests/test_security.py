import os
import subprocess
import sys
from pathlib import Path

from jose import jwt  # type: ignore

from tests.conftest import PASSWORD

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _start_app_with(env_overrides):
    """Import the app in a fresh process with the given environment."""
    env = {**os.environ, **env_overrides}
    return subprocess.run(
        [sys.executable, "-c", "import app.main"],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
    )


def test_app_refuses_to_start_without_secret_key():
    result = _start_app_with({"SECRET_KEY": ""})

    assert result.returncode != 0
    assert "SECRET_KEY is not set" in result.stderr


def test_app_refuses_short_or_placeholder_secret_key():
    short = _start_app_with({"SECRET_KEY": "too-short"})
    placeholder = _start_app_with({"SECRET_KEY": "CHANGE_THIS_LATER"})

    assert short.returncode != 0
    assert placeholder.returncode != 0


def test_app_refuses_wildcard_cors():
    result = _start_app_with({"CORS_ORIGINS": "*"})

    assert result.returncode != 0
    assert "CORS_ORIGINS" in result.stderr


def test_old_hardcoded_secret_no_longer_signs_valid_tokens(client, alice):
    forged = jwt.encode(
        {"sub": "alice@example.com", "exp": 9999999999},
        "CHANGE_THIS_LATER",
        algorithm="HS256",
    )

    res = client.get("/me", headers={"Authorization": f"Bearer {forged}"})

    assert res.status_code == 401


def test_unsigned_token_is_rejected(client, alice):
    header = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0"  # {"alg":"none","typ":"JWT"}
    payload = "eyJzdWIiOiJhbGljZUBleGFtcGxlLmNvbSIsImV4cCI6OTk5OTk5OTk5OX0"
    res = client.get("/me", headers={"Authorization": f"Bearer {header}.{payload}."})

    assert res.status_code == 401


def test_cors_allows_frontend_origin_only(client):
    allowed = client.options(
        "/workouts/",
        headers={
            "Origin": "http://localhost:3001",
            "Access-Control-Request-Method": "GET",
        },
    )
    blocked = client.options(
        "/workouts/",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3001"
    assert "access-control-allow-origin" not in blocked.headers


def test_inactive_user_cannot_log_in_or_use_token(client, alice):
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


def test_unauthorized_response_includes_bearer_challenge(client):
    res = client.get("/me")

    assert res.status_code == 401
    assert res.headers.get("www-authenticate") == "Bearer"


def test_health_endpoint(client):
    assert client.get("/health").json() == {"status": "ok", "database": "connected"}


def test_security_headers_on_api_responses(client, alice):
    res = client.get("/me", headers=alice)

    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["cache-control"] == "no-store"


def test_postgres_scheme_is_normalized(monkeypatch):
    import subprocess, sys, os
    from pathlib import Path

    out = subprocess.run(
        [sys.executable, "-c", "from app.core.config import DATABASE_URL; print(DATABASE_URL)"],
        cwd=Path(__file__).resolve().parents[1],
        env={**os.environ, "DATABASE_URL": "postgres://u:p@host:5432/db"},
        capture_output=True,
        text=True,
    )

    assert out.stdout.strip() == "postgresql://u:p@host:5432/db"
