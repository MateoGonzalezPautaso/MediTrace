"""summary share link revoked at

Revision ID: 0025
Revises: 0024
Create Date: 2026-11-15 15:51:22.389055

HU28. Generated with Alembic and reviewed: adds when the owner revoked a link.
Nullable, because a link that was never revoked has no date, and every existing
link keeps working. The check, added by hand (autogenerate does not detect it),
rejects a revocation earlier than the link itself. Nothing is deleted on revoke,
so the downgrade only loses which links were revoked: they become available
again until they expire.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0025"
down_revision: str | Sequence[str] | None = "0024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("summary_share_links", schema=None) as batch_op:
        batch_op.add_column(sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_check_constraint(
            "ck_summary_share_revoked_after_creation",
            "revoked_at IS NULL OR revoked_at >= created_at",
        )


def downgrade() -> None:
    with op.batch_alter_table("summary_share_links", schema=None) as batch_op:
        batch_op.drop_constraint("ck_summary_share_revoked_after_creation", type_="check")
        batch_op.drop_column("revoked_at")
