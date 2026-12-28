from app.security import rate_limit
from tests.conftest import PASSWORD


def login(client, email, password):
    return client.post("/auth/login", data={"username": email, "password": password})


def test_failed_logins_lock_the_account_temporarily(client, alice):
    limit = rate_limit.login_failure_limiter.limit

    for _ in range(limit):
        assert login(client, "alice@example.com", "wrong-password").status_code == 400

    blocked = login(client, "alice@example.com", PASSWORD)

    assert blocked.status_code == 429
    assert "Too many failed logins" in blocked.json()["detail"]
    assert int(blocked.headers["retry-after"]) > 0


def test_failure_limit_is_per_account(client, alice, bob):
    for _ in range(rate_limit.login_failure_limiter.limit):
        login(client, "alice@example.com", "wrong-password")

    assert login(client, "bob@example.com", PASSWORD).status_code == 200


def test_failure_limit_ignores_email_case(client, alice):
    for _ in range(rate_limit.login_failure_limiter.limit):
        login(client, "ALICE@example.com", "wrong-password")

    assert login(client, "alice@example.com", PASSWORD).status_code == 429


def test_successful_login_clears_failures(client, alice, monkeypatch):
    # Raise the per-IP cap so only the per-account limit is under test.
    monkeypatch.setattr(rate_limit.login_ip_limiter, "limit", 1000)
    limit = rate_limit.login_failure_limiter.limit

    for _ in range(limit - 1):
        login(client, "alice@example.com", "wrong-password")
    assert login(client, "alice@example.com", PASSWORD).status_code == 200

    for _ in range(limit - 1):
        login(client, "alice@example.com", "wrong-password")
    assert login(client, "alice@example.com", PASSWORD).status_code == 200


def test_unknown_emails_are_limited_too(client):
    for _ in range(rate_limit.login_failure_limiter.limit):
        login(client, "ghost@example.com", "whatever-password")

    assert login(client, "ghost@example.com", "whatever-password").status_code == 429


def test_login_attempts_per_ip_are_limited(client, alice):
    limit = rate_limit.login_ip_limiter.limit

    # Spread across different emails so only the IP limit applies.
    for i in range(limit):
        login(client, f"user{i}@example.com", "wrong-password")

    blocked = login(client, "alice@example.com", PASSWORD)

    assert blocked.status_code == 429
    assert "Too many login attempts" in blocked.json()["detail"]


def test_registrations_per_ip_are_limited(client):
    limit = rate_limit.register_ip_limiter.limit

    for i in range(limit):
        res = client.post(
            "/auth/register", json={"email": f"new{i}@example.com", "password": PASSWORD}
        )
        assert res.status_code == 201

    blocked = client.post(
        "/auth/register", json={"email": "onemore@example.com", "password": PASSWORD}
    )

    assert blocked.status_code == 429


def test_rejected_registrations_dont_count(client):
    # A duplicate email shouldn't use up the allowance.
    client.post("/auth/register", json={"email": "dup@example.com", "password": PASSWORD})
    for _ in range(rate_limit.register_ip_limiter.limit + 2):
        res = client.post(
            "/auth/register", json={"email": "dup@example.com", "password": PASSWORD}
        )
        assert res.status_code == 400


def test_window_expires(monkeypatch):
    limiter = rate_limit.RateLimiter(limit=2, window_seconds=60, message="Slow down.")
    now = [1000.0]
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: now[0])

    limiter.check_and_hit("k")
    limiter.check_and_hit("k")
    try:
        limiter.check("k")
        raise AssertionError("expected 429")
    except Exception as exc:  # HTTPException
        assert getattr(exc, "status_code", None) == 429

    now[0] += 61
    limiter.check("k")
