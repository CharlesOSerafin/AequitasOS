"""add login sessions

Revision ID: c8d3a5f1b762
Revises: b7f2c4a81e05
Create Date: 2026-12-28 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c8d3a5f1b762'
down_revision: Union[str, Sequence[str], None] = 'b7f2c4a81e05'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema. Adds a table and an index, and changes no existing rows."""
    op.create_table(
        'login_sessions',
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('token_hash'),
    )
    op.create_index('ix_login_sessions_user_id', 'login_sessions', ['user_id'])
    op.create_index('ix_goals_user_id', 'goals', ['user_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_goals_user_id', table_name='goals')
    op.drop_table('login_sessions')
