"""add week reviews

Revision ID: c9f2a6b1e7d4
Revises: b4e7c1d8a3f6
Create Date: 2027-01-02 06:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c9f2a6b1e7d4'
down_revision: Union[str, Sequence[str], None] = 'b4e7c1d8a3f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'week_reviews',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('week_start', sa.Date(), nullable=False),
        sa.Column('reason', sa.String(length=10), nullable=False),
        sa.Column('hours_before', sa.Float(), nullable=False),
        sa.Column('hours_after', sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id', 'week_start'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('week_reviews')
