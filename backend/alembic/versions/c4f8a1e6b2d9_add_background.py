"""add heart rates and answers about estimates

Revision ID: c4f8a1e6b2d9
Revises: b9d2f6a4c7e1
Create Date: 2026-12-28 23:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c4f8a1e6b2d9'
down_revision: Union[str, Sequence[str], None] = 'b9d2f6a4c7e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

HEART_RATES = ('max_heart_rate', 'resting_heart_rate', 'garmin_resting_heart_rate')


def upgrade() -> None:
    """Upgrade schema."""
    for name in HEART_RATES:
        op.add_column('users', sa.Column(name, sa.Float(), nullable=True))
    op.add_column('workouts', sa.Column('estimated_from', sa.String(length=20), nullable=True))
    op.add_column('workouts', sa.Column('estimate_answer', sa.String(length=10), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('workouts', 'estimate_answer')
    op.drop_column('workouts', 'estimated_from')
    for name in reversed(HEART_RATES):
        op.drop_column('users', name)
