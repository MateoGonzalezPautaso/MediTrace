"""indexes for the reminder dispatcher and fixed medications; drop two redundant ones

Revision ID: 0013
Revises: 0012
Create Date: 2026-10-28

Written from ``app/models/dose.py``, ``refresh_token.py`` and ``treatment_schedule.py``
and checked against PostgreSQL. Only indexes change, so it runs on a database with
data and the downgrade restores the previous indexes without losing anything.

* ``ix_doses_pending_remind_at``: the dispatcher's query (every 30 s, all accounts)
  filters pending doses by ``coalesce(postponed_until, scheduled_at)``.
* ``ix_doses_medication_user``: deleting a medication looks for doses that fixed it.
* ``ix_refresh_tokens_user_id`` and ``ix_treatment_schedules_treatment_id`` are
  covered by indexes that start with the same column.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0013"
down_revision: str | Sequence[str] | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

PENDING = sa.text("status IN ('not_registered', 'postponed')")
FIXED = sa.text("medication_id IS NOT NULL")


def upgrade() -> None:
    op.create_index(
        "ix_doses_pending_remind_at",
        "doses",
        [sa.text("coalesce(postponed_until, scheduled_at)")],
        postgresql_where=PENDING,
        sqlite_where=PENDING,
    )
    op.create_index(
        "ix_doses_medication_user",
        "doses",
        ["medication_id", "user_id"],
        postgresql_where=FIXED,
        sqlite_where=FIXED,
    )
    op.drop_index("ix_refresh_tokens_user_id", table_name="refresh_tokens")
    op.drop_index("ix_treatment_schedules_treatment_id", table_name="treatment_schedules")


def downgrade() -> None:
    op.create_index(
        "ix_treatment_schedules_treatment_id", "treatment_schedules", ["treatment_id"]
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.drop_index("ix_doses_medication_user", table_name="doses")
    op.drop_index("ix_doses_pending_remind_at", table_name="doses")
