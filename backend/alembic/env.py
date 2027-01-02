from logging.config import fileConfig

from sqlalchemy import engine_from_config # type: ignore
from sqlalchemy import pool # type: ignore

from alembic import context

from app.core.config import DATABASE_URL
from app.db.session import Base

# Import every model so its table is registered on Base.metadata.
from app.models.user import User  # noqa: F401
from app.models.workout import Workout  # noqa: F401
from app.models.daily import DailyCheck, Pause, WeekReview  # noqa: F401
from app.models.goal import Goal  # noqa: F401
from app.models.concept2 import Concept2Connection, Concept2Result  # noqa: F401
from app.models.garmin import GarminActivity, GarminConnection  # noqa: F401
from app.models.strava import StravaActivity  # noqa: F401
from app.models.rowing_test import RowingTest  # noqa: F401
from app.models.login_session import LoginSession  # noqa: F401
from app.models.plan import Event, PlannedWorkout, PlanWeek, TeamSession  # noqa: F401

target_metadata = Base.metadata

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Use the same database as the app (DATABASE_URL from the environment or
# backend/.env) instead of a URL written into alembic.ini.
config.set_main_option("sqlalchemy.url", DATABASE_URL.replace("%", "%%"))

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
