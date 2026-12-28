"""add strava import

Revision ID: c2f8b5d7a3e9
Revises: b9d2f6a4c7e1
Create Date: 2026-12-28 23:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c2f8b5d7a3e9'
down_revision: Union[str, Sequence[str], None] = 'b9d2f6a4c7e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('workouts', sa.Column('strava_status', sa.String(length=10), nullable=True))
    op.create_table(
        'strava_activities',
        sa.Column('user_id', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('activity_id', sa.BigInteger(), autoincrement=False, nullable=False),
        sa.Column('workout_id', sa.Integer(), nullable=True),
        sa.Column('started_at', sa.DateTime(), nullable=True),
        sa.Column('ended_at', sa.DateTime(), nullable=True),
        sa.Column('duration_minutes', sa.Float(), nullable=False),
        sa.Column('distance_meters', sa.Float(), nullable=True),
        sa.Column('average_heart_rate', sa.Float(), nullable=True),
        sa.Column('max_heart_rate', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['workout_id'], ['workouts.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('user_id', 'activity_id'),
    )
    op.create_index('ix_strava_activities_workout_id', 'strava_activities', ['workout_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_strava_activities_workout_id', table_name='strava_activities')
    op.drop_table('strava_activities')
    op.drop_column('workouts', 'strava_status')
