"""generated summaries (HU26)

Revision ID: 0022
Revises: 0021
Create Date: 2026-11-09 23:00:00.000000

Stores each version the person generates: the normalized selection and the resolved
content, already ordered, as an immutable snapshot. The version counts from 1 per
account, so ``(user_id, version)`` is unique; the UUID is the stable identifier.
Deleting an account cascades these rows, and HU31 deletes them explicitly too.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0022"
down_revision: str | Sequence[str] | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "generated_summaries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("format_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("selection", sa.JSON(), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_generated_summaries_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_generated_summaries"),
        sa.UniqueConstraint(
            "user_id", "version", name="uq_generated_summaries_user_version"
        ),
    )


def downgrade() -> None:
    op.drop_table("generated_summaries")
