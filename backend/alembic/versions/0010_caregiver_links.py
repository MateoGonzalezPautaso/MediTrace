"""caregiver invitations and links (HU21)

Revision ID: 0010
Revises: 0009
Create Date: 2026-10-26

Written from ``app/models/caregiver.py`` and checked with ``alembic check`` against
PostgreSQL. Only a new table, so it runs on a database with data: no account
starts with caregivers. The downgrade drops the table with every invitation and
every accepted link.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0010"
down_revision: str | Sequence[str] | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "caregiver_links",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("patient_id", sa.Uuid(), nullable=False),
        sa.Column("invited_email", sa.String(length=255), nullable=False),
        sa.Column("caregiver_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("invited_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'declined')",
            name="ck_caregiver_links_status",
        ),
        sa.CheckConstraint(
            "(status = 'accepted' AND caregiver_id IS NOT NULL) OR "
            "(status <> 'accepted' AND caregiver_id IS NULL)",
            name="ck_caregiver_links_caregiver",
        ),
        sa.CheckConstraint(
            "(status = 'pending' AND responded_at IS NULL) OR "
            "(status <> 'pending' AND responded_at IS NOT NULL)",
            name="ck_caregiver_links_responded_at",
        ),
        sa.CheckConstraint("caregiver_id <> patient_id", name="ck_caregiver_links_not_self"),
        sa.ForeignKeyConstraint(
            ["patient_id"],
            ["users.id"],
            name="fk_caregiver_links_patient_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["caregiver_id"],
            ["users.id"],
            name="fk_caregiver_links_caregiver_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_caregiver_links"),
        sa.UniqueConstraint(
            "patient_id", "invited_email", name="uq_caregiver_links_patient_email"
        ),
    )
    op.create_index(
        "ix_caregiver_links_invited_email", "caregiver_links", ["invited_email"], unique=False
    )
    op.create_index(
        "ix_caregiver_links_caregiver_id", "caregiver_links", ["caregiver_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_caregiver_links_caregiver_id", table_name="caregiver_links")
    op.drop_index("ix_caregiver_links_invited_email", table_name="caregiver_links")
    op.drop_table("caregiver_links")
