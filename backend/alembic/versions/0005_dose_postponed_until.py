"""postponed doses: time of the new reminder (HU13)

Revision ID: 0005
Revises: 0004
Create Date: 2026-10-15

Written by hand from ``app/models/dose.py`` and checked with ``alembic check``;
autogenerate does not compare CHECK constraints, so ``ck_dose_postponed_until`` was
added here. Every existing dose is ``not_registered`` or already has another status
with no reminder time, so the check holds on a database with data. The downgrade
drops the column and with it the reminder time of each postponed dose.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("doses") as batch_op:
        batch_op.add_column(sa.Column("postponed_until", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_check_constraint(
            "ck_dose_postponed_until",
            "(status = 'postponed' AND postponed_until IS NOT NULL) OR "
            "(status <> 'postponed' AND postponed_until IS NULL)",
        )


def downgrade() -> None:
    with op.batch_alter_table("doses") as batch_op:
        batch_op.drop_constraint("ck_dose_postponed_until", type_="check")
        batch_op.drop_column("postponed_until")
