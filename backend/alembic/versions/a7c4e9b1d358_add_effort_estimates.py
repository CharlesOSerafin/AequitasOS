"""add effort estimates

Revision ID: a7c4e9b1d358
Revises: f1a8c3e6d927
Create Date: 2026-12-28 22:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7c4e9b1d358'
down_revision: Union[str, Sequence[str], None] = 'f1a8c3e6d927'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

HEART_RATE_TABLES = ('concept2_results', 'garmin_activities')


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('users', sa.Column('birth_year', sa.Integer(), nullable=True))
    op.add_column('users', sa.Column('sex', sa.String(length=10), nullable=True))
    op.add_column('users', sa.Column('weight_kg', sa.Float(), nullable=True))
    op.add_column('users', sa.Column('fitness_level', sa.String(length=10), nullable=True))
    op.add_column('workouts', sa.Column('estimated_rpe', sa.Float(), nullable=True))
    for table in HEART_RATE_TABLES:
        op.add_column(table, sa.Column('average_heart_rate', sa.Float(), nullable=True))
        op.add_column(table, sa.Column('max_heart_rate', sa.Float(), nullable=True))
    op.add_column('concept2_results', sa.Column('is_interval', sa.Boolean(), server_default=sa.false(), nullable=False))

    # Makes the next sync read everything again, to fill in the heart rates of
    # workouts that are already here. It doesn't add or change workouts.
    op.execute('UPDATE concept2_connections SET last_synced_at = NULL')
    op.execute('UPDATE garmin_connections SET last_synced_at = NULL')


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('concept2_results', 'is_interval')
    for table in HEART_RATE_TABLES:
        op.drop_column(table, 'max_heart_rate')
        op.drop_column(table, 'average_heart_rate')
    op.drop_column('workouts', 'estimated_rpe')
    for name in ('fitness_level', 'weight_kg', 'sex', 'birth_year'):
        op.drop_column('users', name)
