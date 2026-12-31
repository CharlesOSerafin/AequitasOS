"""add lift stage

Revision ID: f3b8d2e6a1c5
Revises: e1c4a7f9b2d6
Create Date: 2026-12-31 22:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f3b8d2e6a1c5'
down_revision: Union[str, Sequence[str], None] = 'e1c4a7f9b2d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('plan_weeks', sa.Column('lift_stage', sa.String(length=10), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('plan_weeks', 'lift_stage')
