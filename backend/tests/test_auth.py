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
    assert "set-cookie" not in res.headers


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


def test_protected_routes_require_login(client):
    for method, path in [
        ("get", "/me"),
        ("get", "/workouts/"),
        ("post", "/workouts/"),
        ("get", "/goals/"),
        ("post", "/goals/"),
    ]:
        res = getattr(client, method)(path)
        assert res.status_code == 401, f"{method.upper()} {path}"


def test_session_for_deleted_user_is_rejected(client, alice):
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        db.query(User).filter(User.email == "alice@example.com").delete()
        db.commit()
    finally:
        db.close()

    assert client.get("/me", headers=alice).status_code == 401


def test_email_capitals_do_not_matter(client, alice):
    login = client.post(
        "/auth/login", data={"username": "Alice@Example.com", "password": PASSWORD}
    )
    second = client.post(
        "/auth/register", json={"email": "ALICE@example.com", "password": PASSWORD}
    )

    assert login.status_code == 200
    assert second.status_code == 400


def test_older_account_saved_with_capitals_can_log_in(client):
    from app.db.session import SessionLocal
    from app.models.user import User
    from app.security.passwords import hash_password

    db = SessionLocal()
    try:
        db.add(User(email="Old@example.com", password_hash=hash_password(PASSWORD)))
        db.commit()
    finally:
        db.close()

    for typed in ("Old@example.com", "old@example.com"):
        res = client.post("/auth/login", data={"username": typed, "password": PASSWORD})
        assert res.status_code == 200, typed


def test_passwords_hashed_by_the_old_library_still_work():
    from app.security.passwords import verify_password

    # Made with passlib, which the app used until December 2026.
    old = (
        "$argon2id$v=19$m=65536,t=3,p=4$cQ4hJCRESOlda611bo3Reg"
        "$iZfINTJ7AHh7Zxd6B7lWAWKhEKIHLQYQYGIaarzO9sI"
    )

    assert verify_password("correct-horse-battery", old)
    assert not verify_password("wrong-password", old)
