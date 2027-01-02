"""add rowing tests

Revision ID: e5b8d3a7c2f1
Revises: c9f2a6b1e7d4
Create Date: 2027-01-02 07:00:00.000000

"""
from datetime import date
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5b8d3a7c2f1'
down_revision: Union[str, Sequence[str], None] = 'c9f2a6b1e7d4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

users = sa.table(
    'users', sa.column('id', sa.Integer), sa.column('usual_numbers', sa.JSON(none_as_null=True))
)
tests = sa.table(
    'rowing_tests', sa.column('user_id', sa.Integer), sa.column('key', sa.String),
    sa.column('day', sa.Date), sa.column('minutes', sa.Float),
)
KEYS = ('test_500', 'test_2000', 'test_5000')


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'rowing_tests',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('key', sa.String(length=20), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('minutes', sa.Float(), nullable=False),
        sa.Column('rest_minutes', sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'key', 'day'),
    )
    # Typed tests were kept with the other typed numbers, only the latest of each.
    db = op.get_bind()
    for user in db.execute(sa.select(users).where(users.c.usual_numbers.isnot(None))).all():
        numbers = dict(user.usual_numbers or {})
        typed = {key: numbers.pop(key) for key in KEYS if key in numbers}
        if not typed:
            continue
        db.execute(tests.insert(), [
            {
                'user_id': user.id, 'key': key, 'day': date.fromisoformat(test['day']),
                'minutes': test['minutes'],
            } for key, test in typed.items()
        ])
        db.execute(users.update().where(users.c.id == user.id).values(usual_numbers=numbers or None))


def downgrade() -> None:
    """Downgrade schema."""
    db = op.get_bind()
    for user in db.execute(sa.select(users)).all():
        rows = db.execute(
            sa.select(tests).where(tests.c.user_id == user.id, tests.c.key.in_(KEYS))
            .order_by(tests.c.day)
        ).all()
        if rows:
            numbers = dict(user.usual_numbers or {})
            numbers.update({
                row.key: {'minutes': row.minutes, 'day': row.day.isoformat()} for row in rows
            })
            db.execute(users.update().where(users.c.id == user.id).values(usual_numbers=numbers))
    op.drop_table('rowing_tests')
