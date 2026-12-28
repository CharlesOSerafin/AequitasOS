"""add own sessions

Revision ID: a6d2f8c3e5b7
Revises: d7b3e9f2a5c8
Create Date: 2026-12-29 02:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a6d2f8c3e5b7'
down_revision: Union[str, Sequence[str], None] = 'd7b3e9f2a5c8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('team_sessions', sa.Column(
        'is_own', sa.Boolean(), server_default=sa.false(), nullable=False
    ))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('team_sessions', 'is_own')
