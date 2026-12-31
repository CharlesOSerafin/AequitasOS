"""add planned from

Revision ID: b4e8d1a7c2f9
Revises: e9a4c7d1b6f3
Create Date: 2026-12-31 02:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4e8d1a7c2f9'
down_revision: Union[str, Sequence[str], None] = 'e9a4c7d1b6f3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('plan_weeks', sa.Column('planned_from', sa.Date(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('plan_weeks', 'planned_from')
