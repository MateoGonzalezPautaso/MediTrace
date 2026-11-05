"""alerts to the caregiver about unregistered doses (HU24)

Revision ID: 0015
Revises: 0014
Create Date: 2026-10-29

Written from ``app/models/caregiver.py``. A new category on ``caregiver_links``,
``share_dose_alerts``, false also on the links accepted before: no caregiver gets
alerts until the patient chooses it. And a new table with the alerts sent, so each
one goes out once. The downgrade drops both, with every alert sent.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0015"
down_revision: str | Sequence[str] | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("caregiver_links") as batch:
        batch.add_column(
            sa.Column("share_dose_alerts", sa.Boolean(), server_default="false", nullable=False)
        )
    op.create_table(
        "caregiver_alerts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("link_id", sa.Integer(), nullable=False),
        sa.Column("dose_id", sa.Integer(), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("push_delivered", sa.Integer(), server_default="0", nullable=False),
        sa.Column("email_delivered", sa.Boolean(), server_default="false", nullable=False),
        sa.ForeignKeyConstraint(
            ["link_id"],
            ["caregiver_links.id"],
            name="fk_caregiver_alerts_link_id_caregiver_links",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["dose_id"],
            ["doses.id"],
            name="fk_caregiver_alerts_dose_id_doses",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_caregiver_alerts"),
        sa.UniqueConstraint(
            "link_id", "dose_id", "due_at", name="uq_caregiver_alerts_link_id_dose_id_due_at"
        ),
    )
    op.create_index(
        "ix_caregiver_alerts_dose_id", "caregiver_alerts", ["dose_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_caregiver_alerts_dose_id", table_name="caregiver_alerts")
    op.drop_table("caregiver_alerts")
    with op.batch_alter_table("caregiver_links") as batch:
        batch.drop_column("share_dose_alerts")
