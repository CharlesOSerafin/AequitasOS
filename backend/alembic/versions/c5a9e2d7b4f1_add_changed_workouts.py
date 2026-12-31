"""add changed workouts

Revision ID: c5a9e2d7b4f1
Revises: b4e8d1a7c2f9
Create Date: 2026-12-31 03:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c5a9e2d7b4f1'
down_revision: Union[str, Sequence[str], None] = 'b4e8d1a7c2f9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('planned_workouts', sa.Column('title', sa.String(length=100), nullable=True))
    op.add_column('planned_workouts', sa.Column('sets', sa.JSON(none_as_null=True), nullable=True))
    op.add_column('planned_workouts', sa.Column('original', sa.JSON(none_as_null=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('planned_workouts', 'original')
    op.drop_column('planned_workouts', 'sets')
    op.drop_column('planned_workouts', 'title')
