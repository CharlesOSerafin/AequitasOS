"""Shared test setup.

By default the tests run against a throwaway SQLite file, so `pytest` works
with no database running. Set TEST_DATABASE_URL to run them against
PostgreSQL instead (CI does this). Never point it at a database you care
about: every table is emptied between tests.
"""
import os
import tempfile

_sqlite_path = os.path.join(tempfile.mkdtemp(), "aequitas_test.db")
os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", f"sqlite:///{_sqlite_path}"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # type: ignore # noqa: E402

from app.db.session import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.concept2 import Concept2Connection  # noqa: E402,F401
from app.models.garmin import GarminConnection  # noqa: E402,F401
from app.models.goal import Goal  # noqa: E402,F401
from app.models.login_session import LoginSession  # noqa: E402,F401
from app.models.plan import Event, PlannedWorkout, PlanWeek, TeamSession  # noqa: E402,F401
from app.models.strava import StravaActivity  # noqa: E402,F401
from app.models.user import User  # noqa: E402,F401
from app.models.workout import Workout  # noqa: E402,F401

PASSWORD = "correct-horse-battery"


@pytest.fixture(scope="session", autouse=True)
def create_tables():
    Base.metadata.create_all(bind=engine)
    yield
    if os.environ["DATABASE_URL"].startswith("sqlite"):
        Base.metadata.drop_all(bind=engine)


@pytest.fixture(autouse=True)
def clean_tables():
    yield
    from app.security.rate_limit import ALL_LIMITERS
    for limiter in ALL_LIMITERS:
        limiter.reset()
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())


@pytest.fixture
def client():
    return TestClient(app)


def register_and_login(client, email):
    """Return headers that make a request as this user.

    The cookie jar is emptied so that one client can act as several users.
    """
    res = client.post(
        "/auth/register",
        json={"email": email, "password": PASSWORD, "first_name": "Test"},
    )
    assert res.status_code == 201, res.text

    res = client.post(
        "/auth/login", data={"username": email, "password": PASSWORD}
    )
    assert res.status_code == 200, res.text
    token = res.cookies["aequitas_session"]
    client.cookies.clear()
    return {"Cookie": f"aequitas_session={token}"}


@pytest.fixture
def alice(client):
    return register_and_login(client, "alice@example.com")


@pytest.fixture
def bob(client):
    return register_and_login(client, "bob@example.com")
