"""App settings, read from environment variables or backend/.env.

Copy backend/.env.example to backend/.env and fill it in for local
development. In production, set these as real environment variables.
"""
import os
from dotenv import load_dotenv # type: ignore

load_dotenv()


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    # Matches the local docker-compose database. Override it anywhere else.
    "postgresql://aequitas:strongpassword@localhost:5432/aequitas"
)

# Name the installed driver. SQLAlchemy 2.1 looks for a different one if the URL
# doesn't, and it doesn't accept the postgres:// URLs that some hosts hand out.
for prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(prefix):
        DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len(prefix):]

# How long a login lasts. Logging out ends it sooner.
SESSION_DAYS = int(os.getenv("SESSION_DAYS", "30"))

# Send the login cookie over HTTPS only. Turn this on wherever the app has
# HTTPS. It's off by default because browsers drop such cookies on plain http,
# which is what local development and the home Wi-Fi setup use.
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"

# Comma-separated origins that may change data, besides the address the app is
# opened on. Only needed when a host in between hides that address.
TRUSTED_ORIGINS = {
    origin.strip()
    for origin in os.getenv("TRUSTED_ORIGINS", "").split(",")
    if origin.strip()
}

# Limits on login and registration attempts. Only turn off for tests.
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() == "true"

# Where the Concept2 Logbook is. Use https://log-dev.concept2.com to try the
# sync on Concept2's development server, which has its own accounts.
CONCEPT2_URL = os.getenv("CONCEPT2_URL", "https://log.concept2.com").rstrip("/")

# Let users send rows to Concept2. Concept2 asks developers to test sending on
# the development server, then get its approval before using the live one.
CONCEPT2_ALLOW_SENDING = os.getenv("CONCEPT2_ALLOW_SENDING", "false").lower() == "true"

# Turn off /docs, /redoc, and /openapi.json in production if you don't want
# the API's shape public.
ENABLE_API_DOCS = os.getenv("ENABLE_API_DOCS", "true").lower() == "true"
