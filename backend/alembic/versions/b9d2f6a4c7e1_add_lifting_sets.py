"""add lifting sets

Revision ID: b9d2f6a4c7e1
Revises: a7c4e9b1d358
Create Date: 2026-12-28 23:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b9d2f6a4c7e1'
down_revision: Union[str, Sequence[str], None] = 'a7c4e9b1d358'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'lifting_sets',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('workout_id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('exercise', sa.String(length=80), nullable=False),
        sa.Column('reps', sa.Integer(), nullable=False),
        sa.Column('weight_kg', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['workout_id'], ['workouts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_lifting_sets_workout_id', 'lifting_sets', ['workout_id'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_lifting_sets_workout_id', table_name='lifting_sets')
    op.drop_table('lifting_sets')
