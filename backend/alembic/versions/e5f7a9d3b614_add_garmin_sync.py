"""add garmin sync

Revision ID: e5f7a9d3b614
Revises: d4e6b8c2f093
Create Date: 2026-12-28 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5f7a9d3b614'
down_revision: Union[str, Sequence[str], None] = 'd4e6b8c2f093'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema. Adds two tables and two empty columns. No workout changes."""
    op.add_column('workouts', sa.Column('garmin_status', sa.String(length=10), nullable=True))
    op.add_column('concept2_results', sa.Column('ended_at', sa.DateTime(), nullable=True))
    # Makes the next Concept2 sync read every row again, to fill in ended_at.
    op.execute("UPDATE concept2_connections SET last_synced_at = NULL")
    op.create_table(
        'garmin_connections',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('api_key', sa.String(length=4000), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('last_synced_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_error', sa.String(length=500), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
    )
    op.create_table(
        'garmin_activities',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('activity_id', sa.BigInteger(), nullable=False),
        sa.Column('workout_id', sa.Integer(), nullable=True),
        sa.Column('started_at', sa.DateTime(), nullable=False),
        sa.Column('ended_at', sa.DateTime(), nullable=False),
        sa.Column('duration_minutes', sa.Float(), nullable=False),
        sa.Column('distance_meters', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['workout_id'], ['workouts.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('user_id', 'activity_id'),
    )
    op.create_index('ix_garmin_activities_workout_id', 'garmin_activities', ['workout_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('garmin_activities')
    op.drop_table('garmin_connections')
    op.drop_column('concept2_results', 'ended_at')
    op.drop_column('workouts', 'garmin_status')
