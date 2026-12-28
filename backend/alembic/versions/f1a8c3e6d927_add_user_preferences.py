"""add user preferences

Revision ID: f1a8c3e6d927
Revises: d4e6b8c2f093
Create Date: 2026-12-28 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f1a8c3e6d927'
down_revision: Union[str, Sequence[str], None] = 'd4e6b8c2f093'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = {
    'distance_unit': 'km',
    'weight_unit': 'kg',
    'rowing_display': 'pace',
    'running_display': 'pace',
    'week_start': 'monday',
}


def upgrade() -> None:
    """Upgrade schema. Existing users get the defaults, which match how the app worked before."""
    for name, default in COLUMNS.items():
        op.add_column('users', sa.Column(name, sa.String(length=10), server_default=default, nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    for name in COLUMNS:
        op.drop_column('users', name)
