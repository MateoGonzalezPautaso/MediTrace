"""caregiver invitation code

Revision ID: 0020
Revises: 0019
Create Date: 2026-11-09 21:00:00.000000

Accepting an invitation needs the code of its link. Invitations pending before
this revision have no code: the patient cancels them and invites again, which
sends a new link. Nothing already accepted changes.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0020"
down_revision: str | Sequence[str] | None = "0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("caregiver_links", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("invitation_code_hash", sa.String(length=64), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("caregiver_links", schema=None) as batch_op:
        batch_op.drop_column("invitation_code_hash")
