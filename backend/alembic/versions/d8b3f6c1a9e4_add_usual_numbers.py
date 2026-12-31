"""add usual numbers

Revision ID: d8b3f6c1a9e4
Revises: c5a9e2d7b4f1
Create Date: 2026-12-31 04:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd8b3f6c1a9e4'
down_revision: Union[str, Sequence[str], None] = 'c5a9e2d7b4f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('users', sa.Column('usual_numbers', sa.JSON(none_as_null=True), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'usual_numbers')
