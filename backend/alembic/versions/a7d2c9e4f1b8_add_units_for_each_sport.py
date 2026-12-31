"""add units for each sport

Revision ID: a7d2c9e4f1b8
Revises: f3b8d2e6a1c5
Create Date: 2026-12-31 23:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7d2c9e4f1b8'
down_revision: Union[str, Sequence[str], None] = 'f3b8d2e6a1c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    for sport, unit in (('rowing', 'm'), ('running', 'mi'), ('biking', 'mi')):
        op.add_column('users', sa.Column(
            f'{sport}_unit', sa.String(length=10), server_default=unit, nullable=False
        ))
    # Kilometers were the default, so who had them may never have chosen them.
    # Everyone starts with the new defaults.
    op.drop_column('users', 'distance_unit')


def downgrade() -> None:
    """Downgrade schema."""
    op.add_column('users', sa.Column(
        'distance_unit', sa.String(length=10), server_default='km', nullable=False
    ))
    op.execute("UPDATE users SET distance_unit = running_unit")
    for sport in ('rowing', 'running', 'biking'):
        op.drop_column('users', f'{sport}_unit')
