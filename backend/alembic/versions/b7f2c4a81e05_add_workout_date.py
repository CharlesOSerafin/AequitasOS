"""add workout date

Revision ID: b7f2c4a81e05
Revises: a3c1e7d29b40
Create Date: 2026-12-22 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7f2c4a81e05'
down_revision: Union[str, Sequence[str], None] = 'a3c1e7d29b40'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _copy_local_date(table: str, source: str, target: str) -> None:
    """Fill a date column from a timestamp column.

    Uses the time zone of the computer running the migration, so a workout
    saved at 8 PM local time keeps that day instead of moving to the next
    day in UTC.
    """
    connection = op.get_bind()
    rows = connection.execute(
        sa.text(f"SELECT id, {source} AS stamp FROM {table} WHERE {source} IS NOT NULL")
    ).all()
    for row in rows:
        connection.execute(
            sa.text(f"UPDATE {table} SET {target} = :day WHERE id = :id"),
            {"day": row.stamp.astimezone().date(), "id": row.id},
        )


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('workouts', sa.Column('workout_date', sa.Date(), nullable=True))
    _copy_local_date('workouts', 'created_at', 'workout_date')
    op.execute("UPDATE workouts SET workout_date = CURRENT_DATE WHERE workout_date IS NULL")
    op.alter_column('workouts', 'workout_date', nullable=False)
    op.create_index('ix_workouts_user_id_workout_date', 'workouts', ['user_id', 'workout_date'])

    # A goal's start becomes a calendar day, to match workout dates.
    op.alter_column('goals', 'start_date', new_column_name='start_time')
    op.add_column('goals', sa.Column('start_date', sa.Date(), nullable=True))
    _copy_local_date('goals', 'COALESCE(start_time, created_at)', 'start_date')
    op.drop_column('goals', 'start_time')


def downgrade() -> None:
    """Downgrade schema."""
    op.alter_column(
        'goals', 'start_date',
        type_=sa.DateTime(timezone=True),
        existing_type=sa.Date(),
        postgresql_using='start_date::timestamptz',
    )
    op.drop_index('ix_workouts_user_id_workout_date', table_name='workouts')
    op.drop_column('workouts', 'workout_date')
