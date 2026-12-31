"""add daily checks and pauses

Revision ID: e1c4a7f9b2d6
Revises: d8b3f6c1a9e4
Create Date: 2026-12-31 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e1c4a7f9b2d6'
down_revision: Union[str, Sequence[str], None] = 'd8b3f6c1a9e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'daily_checks',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('feel', sa.String(length=10), nullable=True),
        sa.Column('settled', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id', 'day'),
    )
    op.create_table(
        'pauses',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('reason', sa.String(length=10), nullable=False),
        sa.Column('sport', sa.String(length=50), nullable=True),
        sa.Column('started', sa.Date(), nullable=False),
        sa.Column('ended', sa.Date(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_pauses_user_id', 'pauses', ['user_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_pauses_user_id', table_name='pauses')
    op.drop_table('pauses')
    op.drop_table('daily_checks')
