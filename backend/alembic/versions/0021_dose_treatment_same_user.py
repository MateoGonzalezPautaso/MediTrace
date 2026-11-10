"""dose tied to the account of its treatment

Revision ID: 0021
Revises: 0020
Create Date: 2026-11-09 22:00:00.000000

Written from ``app/models/dose.py`` and ``app/models/treatment.py``. ``doses.user_id``
repeats the account of the treatment for the agenda index, and nothing stopped a
dose from naming another account. The single foreign key to ``treatments`` becomes
the composite ``(treatment_id, user_id)``, with the same ``ON DELETE CASCADE``.

No code path writes such a dose, but the upgrade first checks for one and stops
if it finds any, instead of deleting or changing data. The downgrade restores the
single foreign key.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0021"
down_revision: str | Sequence[str] | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CROSSED_DOSES = sa.text(
    "SELECT count(*) FROM doses JOIN treatments ON treatments.id = doses.treatment_id "
    "WHERE doses.user_id <> treatments.user_id"
)


def upgrade() -> None:
    crossed = op.get_bind().scalar(CROSSED_DOSES)
    if crossed:
        raise RuntimeError(
            f"{crossed} doses belong to another account than their treatment; "
            "fix them before upgrading."
        )
    with op.batch_alter_table("treatments", schema=None) as batch_op:
        batch_op.create_unique_constraint("uq_treatments_id_user", ["id", "user_id"])

    op.drop_index("ix_doses_pending_remind_at", table_name="doses")
    with op.batch_alter_table("doses", schema=None) as batch_op:
        batch_op.drop_constraint("fk_doses_treatment_id_treatments", type_="foreignkey")
        batch_op.create_foreign_key(
            "fk_doses_treatment_same_user",
            "treatments",
            ["treatment_id", "user_id"],
            ["id", "user_id"],
            ondelete="CASCADE",
        )
    _restore_reminder_index()


def downgrade() -> None:
    op.drop_index("ix_doses_pending_remind_at", table_name="doses")
    with op.batch_alter_table("doses", schema=None) as batch_op:
        batch_op.drop_constraint("fk_doses_treatment_same_user", type_="foreignkey")
        batch_op.create_foreign_key(
            "fk_doses_treatment_id_treatments",
            "treatments",
            ["treatment_id"],
            ["id"],
            ondelete="CASCADE",
        )
    _restore_reminder_index()

    with op.batch_alter_table("treatments", schema=None) as batch_op:
        batch_op.drop_constraint("uq_treatments_id_user", type_="unique")


def _restore_reminder_index() -> None:
    # SQLite batch table copies cannot reflect expression indexes (see 0018).
    pending = sa.text("status IN ('not_registered', 'postponed')")
    op.create_index(
        "ix_doses_pending_remind_at",
        "doses",
        [sa.text("coalesce(postponed_until, scheduled_at)")],
        postgresql_where=pending,
        sqlite_where=pending,
    )
