"""add start times

Revision ID: b4e7c1d8a3f6
Revises: a7d2c9e4f1b8
Create Date: 2026-12-31 23:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4e7c1d8a3f6'
down_revision: Union[str, Sequence[str], None] = 'a7d2c9e4f1b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    for table in ('team_sessions', 'planned_workouts'):
        op.add_column(table, sa.Column('start_time', sa.String(length=5), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    for table in ('team_sessions', 'planned_workouts'):
        op.drop_column(table, 'start_time')
