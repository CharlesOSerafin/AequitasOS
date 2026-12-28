"""add goal tracking columns

Revision ID: a3c1e7d29b40
Revises: f6fd9ae5b18a
Create Date: 2026-12-14 05:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a3c1e7d29b40'
down_revision: Union[str, Sequence[str], None] = 'f6fd9ae5b18a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('goals', sa.Column('tracking', sa.String(length=10), server_default='manual', nullable=False))
    op.add_column('goals', sa.Column('workout_type', sa.String(length=50), nullable=True))
    op.add_column('goals', sa.Column('start_date', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('goals', 'start_date')
    op.drop_column('goals', 'workout_type')
    op.drop_column('goals', 'tracking')
