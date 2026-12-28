"""App settings, read from environment variables or backend/.env.

Copy backend/.env.example to backend/.env and fill it in for local
development. In production, set these as real environment variables.
"""
import os
from dotenv import load_dotenv # type: ignore

load_dotenv()


def _required(name: str, hint: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} is not set. {hint}")
    return value


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    # Matches the local docker-compose database. Override it anywhere else.
    "postgresql://aequitas:strongpassword@localhost:5432/aequitas"
)

# Some hosts hand out postgres:// URLs, which SQLAlchemy 2 doesn't accept.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql://" + DATABASE_URL[len("postgres://"):]

SECRET_KEY = _required(
    "SECRET_KEY",
    "Add it to backend/.env. Generate one with: "
    "python -c \"import secrets; print(secrets.token_urlsafe(48))\"",
)

if len(SECRET_KEY) < 32:
    raise RuntimeError(
        "SECRET_KEY must be at least 32 characters. Generate one with: "
        "python -c \"import secrets; print(secrets.token_urlsafe(48))\""
    )

if SECRET_KEY in {"CHANGE_THIS_LATER", "change_this_to_a_secure_random_secret"}:
    raise RuntimeError(
        "SECRET_KEY is still the placeholder value. Generate a real one with: "
        "python -c \"import secrets; print(secrets.token_urlsafe(48))\""
    )

ALGORITHM = os.getenv("ALGORITHM", "HS256")

if ALGORITHM not in {"HS256", "HS384", "HS512"}:
    raise RuntimeError("ALGORITHM must be HS256, HS384, or HS512")

ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))

# Comma-separated list of frontend origins allowed to call the API.
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:3001,http://127.0.0.1:3001"
    ).split(",")
    if origin.strip()
]

if "*" in CORS_ORIGINS:
    raise RuntimeError("CORS_ORIGINS can't be *. List the frontend's origins.")

# Limits on login and registration attempts. Only turn off for tests.
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() == "true"

# Turn off /docs, /redoc, and /openapi.json in production if you don't want
# the API's shape public.
ENABLE_API_DOCS = os.getenv("ENABLE_API_DOCS", "true").lower() == "true"
