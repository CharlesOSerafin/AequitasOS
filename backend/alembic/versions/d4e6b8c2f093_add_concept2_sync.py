"""add concept2 sync

Revision ID: d4e6b8c2f093
Revises: c8d3a5f1b762
Create Date: 2026-12-28 20:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4e6b8c2f093'
down_revision: Union[str, Sequence[str], None] = 'c8d3a5f1b762'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema. Adds two tables and an empty column, and changes no existing rows."""
    op.add_column('workouts', sa.Column('concept2_status', sa.String(length=10), nullable=True))
    op.create_table(
        'concept2_connections',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('token', sa.String(length=4000), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('weight_class', sa.String(length=1), nullable=True),
        sa.Column('last_synced_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_error', sa.String(length=500), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
    )
    op.create_table(
        'concept2_results',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('result_id', sa.BigInteger(), nullable=False),
        sa.Column('workout_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['workout_id'], ['workouts.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('user_id', 'result_id'),
    )
    op.create_index('ix_concept2_results_workout_id', 'concept2_results', ['workout_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('concept2_results')
    op.drop_table('concept2_connections')
    op.drop_column('workouts', 'concept2_status')
