"""postponed doses: time of the new reminder (HU13)

Revision ID: 0005
Revises: 0004
Create Date: 2026-10-15

Written by hand from ``app/models/dose.py`` and checked with ``alembic check``;
autogenerate does not compare CHECK constraints, so ``ck_dose_postponed_until`` was
added here. A database that never went past 0004 has no postponed doses. One that
came back down from a later revision can have postponed doses whose reminder time
the downgrade dropped: with no time to remind them, they go back to «no
registrada», so the check holds and the next ``upgrade head`` does not get stuck.
The downgrade drops the column and with it the reminder time of each postponed dose.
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
    # Postponing only moves the reminder: without its time, the dose is unregistered.
    op.execute(
        "UPDATE doses SET status = 'not_registered', registered_at = NULL "
        "WHERE status = 'postponed' AND postponed_until IS NULL"
    )
    with op.batch_alter_table("doses") as batch_op:
        batch_op.create_check_constraint(
            "ck_dose_postponed_until",
            "(status = 'postponed' AND postponed_until IS NOT NULL) OR "
            "(status <> 'postponed' AND postponed_until IS NULL)",
        )


def downgrade() -> None:
    with op.batch_alter_table("doses") as batch_op:
        batch_op.drop_constraint("ck_dose_postponed_until", type_="check")
        batch_op.drop_column("postponed_until")
