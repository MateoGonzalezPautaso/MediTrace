"""summary share access viewer name

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-15 02:37:28.530436

HU29. Generated with Alembic and reviewed: adds the name the reader types when
opening a shared summary. Nullable, because accesses recorded before HU29 have
no name; the check, added by hand (autogenerate does not detect it), rejects an
empty one.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0024"
down_revision: str | Sequence[str] | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("summary_share_accesses", schema=None) as batch_op:
        batch_op.add_column(sa.Column("viewer_name", sa.String(length=80), nullable=True))
        batch_op.create_check_constraint(
            "ck_summary_share_access_viewer_name",
            "viewer_name IS NULL OR length(viewer_name) > 0",
        )


def downgrade() -> None:
    with op.batch_alter_table("summary_share_accesses", schema=None) as batch_op:
        batch_op.drop_constraint("ck_summary_share_access_viewer_name", type_="check")
        batch_op.drop_column("viewer_name")
