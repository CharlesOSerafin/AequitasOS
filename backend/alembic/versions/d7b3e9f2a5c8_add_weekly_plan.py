"""add weekly plan

Revision ID: d7b3e9f2a5c8
Revises: c2f8b5d7a3e9
Create Date: 2026-12-29 00:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7b3e9f2a5c8'
down_revision: Union[str, Sequence[str], None] = 'c2f8b5d7a3e9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('users', sa.Column('weekly_hours', sa.Float(), nullable=True))
    op.add_column('users', sa.Column('max_weekly_hours', sa.Float(), nullable=True))
    op.add_column('users', sa.Column('easy_row_meters', sa.Float(), nullable=True))
    op.add_column('users', sa.Column('free_days', sa.JSON(), nullable=True))
    op.add_column('users', sa.Column('plan_start', sa.Date(), nullable=True))
    op.add_column('users', sa.Column(
        'plan_eases_in', sa.Boolean(), server_default=sa.false(), nullable=False
    ))

    op.create_table(
        'team_sessions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('session_date', sa.Date(), nullable=False),
        sa.Column('workout_type', sa.String(length=50), nullable=False),
        sa.Column('title', sa.String(length=100), nullable=True),
        sa.Column('minutes', sa.Float(), nullable=True),
        sa.Column('rpe', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_team_sessions_user_id_session_date', 'team_sessions', ['user_id', 'session_date']
    )

    op.create_table(
        'plan_weeks',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('week_start', sa.Date(), nullable=False),
        sa.Column('kind', sa.String(length=10), nullable=False),
        sa.Column('share', sa.Float(), nullable=False),
        sa.Column('focus', sa.String(length=20), nullable=True),
        sa.Column('note', sa.String(length=300), nullable=True),
        sa.Column('team_minutes', sa.Float(), nullable=False),
        sa.Column('team_load', sa.Float(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'week_start'),
    )

    op.create_table(
        'planned_workouts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('week_id', sa.Integer(), nullable=False),
        sa.Column('planned_date', sa.Date(), nullable=False),
        sa.Column('workout_type', sa.String(length=50), nullable=False),
        sa.Column('slot', sa.String(length=20), nullable=False),
        sa.Column('minutes', sa.Float(), nullable=False),
        sa.Column('distance_meters', sa.Float(), nullable=True),
        sa.Column('rpe', sa.Float(), nullable=False),
        sa.Column('speed_low', sa.Float(), nullable=True),
        sa.Column('speed_high', sa.Float(), nullable=True),
        sa.Column('heart_rate_low', sa.Float(), nullable=True),
        sa.Column('heart_rate_high', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['week_id'], ['plan_weeks.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_planned_workouts_week_id', 'planned_workouts', ['week_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('planned_workouts')
    op.drop_table('plan_weeks')
    op.drop_table('team_sessions')
    for name in (
        'plan_eases_in', 'plan_start', 'free_days',
        'easy_row_meters', 'max_weekly_hours', 'weekly_hours',
    ):
        op.drop_column('users', name)
