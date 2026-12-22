from datetime import datetime, timedelta, timezone

from jose import jwt  # type: ignore

from app.security.jwt import ALGORITHM, SECRET_KEY
from tests.conftest import PASSWORD


def test_register_returns_user_without_password(client):
    res = client.post(
        "/auth/register",
        json={"email": "new@example.com", "password": PASSWORD},
    )

    assert res.status_code == 201
    body = res.json()
    assert body["email"] == "new@example.com"
    assert "password" not in body
    assert "password_hash" not in body


def test_register_rejects_duplicate_email(client):
    payload = {"email": "dup@example.com", "password": PASSWORD}
    client.post("/auth/register", json=payload)

    res = client.post("/auth/register", json=payload)

    assert res.status_code == 400


def test_register_rejects_short_password_and_bad_email(client):
    assert client.post(
        "/auth/register", json={"email": "a@example.com", "password": "short"}
    ).status_code == 422
    assert client.post(
        "/auth/register", json={"email": "not-an-email", "password": PASSWORD}
    ).status_code == 422


def test_password_is_hashed_in_database(client):
    from app.db.session import SessionLocal
    from app.models.user import User

    client.post(
        "/auth/register", json={"email": "hash@example.com", "password": PASSWORD}
    )

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "hash@example.com").one()
        assert user.password_hash != PASSWORD
        assert user.password_hash.startswith("$argon2")
    finally:
        db.close()


def test_login_with_wrong_password_fails(client, alice):
    res = client.post(
        "/auth/login",
        data={"username": "alice@example.com", "password": "wrong-password"},
    )

    assert res.status_code == 400
    assert "access_token" not in res.json()


def test_login_with_unknown_email_fails(client):
    res = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": PASSWORD},
    )

    assert res.status_code == 400


def test_me_returns_current_user(client, alice):
    res = client.get("/me", headers=alice)

    assert res.status_code == 200
    assert res.json()["email"] == "alice@example.com"


def test_protected_routes_require_token(client):
    for method, path in [
        ("get", "/me"),
        ("get", "/workouts/"),
        ("post", "/workouts/"),
        ("get", "/goals/"),
        ("post", "/goals/"),
    ]:
        res = getattr(client, method)(path)
        assert res.status_code == 401, f"{method.upper()} {path}"


def test_garbage_token_is_rejected(client):
    res = client.get("/me", headers={"Authorization": "Bearer not-a-real-token"})

    assert res.status_code == 401


def test_expired_token_is_rejected(client, alice):
    expired = jwt.encode(
        {
            "sub": "alice@example.com",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )

    res = client.get("/me", headers={"Authorization": f"Bearer {expired}"})

    assert res.status_code == 401


def test_token_signed_with_other_key_is_rejected(client, alice):
    forged = jwt.encode(
        {
            "sub": "alice@example.com",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "some-other-secret",
        algorithm=ALGORITHM,
    )

    res = client.get("/me", headers={"Authorization": f"Bearer {forged}"})

    assert res.status_code == 401


def test_token_for_deleted_user_is_rejected(client, alice):
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        db.query(User).filter(User.email == "alice@example.com").delete()
        db.commit()
    finally:
        db.close()

    assert client.get("/me", headers=alice).status_code == 401
