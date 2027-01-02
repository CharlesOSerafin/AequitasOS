"""add stroke rate

Revision ID: f1c6e9b4d2a8
Revises: e5b8d3a7c2f1
Create Date: 2027-01-02 08:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f1c6e9b4d2a8'
down_revision: Union[str, Sequence[str], None] = 'e5b8d3a7c2f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('planned_workouts', sa.Column('stroke_rate', sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('planned_workouts', 'stroke_rate')
