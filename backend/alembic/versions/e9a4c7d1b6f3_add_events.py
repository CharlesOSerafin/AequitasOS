"""add events

Revision ID: e9a4c7d1b6f3
Revises: a6d2f8c3e5b7
Create Date: 2026-12-29 01:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e9a4c7d1b6f3'
down_revision: Union[str, Sequence[str], None] = 'a6d2f8c3e5b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'events',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('event_date', sa.Date(), nullable=False),
        sa.Column('title', sa.String(length=100), nullable=False),
        sa.Column('sport', sa.String(length=50), nullable=False),
        sa.Column('distance_meters', sa.Float(), nullable=True),
        sa.Column('target_minutes', sa.Float(), nullable=True),
        sa.Column('priority', sa.String(length=10), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_events_user_id_event_date', 'events', ['user_id', 'event_date'])
    op.add_column('plan_weeks', sa.Column('events_key', sa.String(length=64), nullable=True))
    op.add_column('planned_workouts', sa.Column('detail', sa.String(length=300), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('planned_workouts', 'detail')
    op.drop_column('plan_weeks', 'events_key')
    op.drop_table('events')
