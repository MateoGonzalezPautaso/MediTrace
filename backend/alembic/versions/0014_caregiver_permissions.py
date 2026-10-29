"""what each caregiver can see (HU22)

Revision ID: 0014
Revises: 0013
Create Date: 2026-10-29

Written from ``app/models/caregiver.py``. Four columns on ``caregiver_links``, one
per category the patient can share. They start false, also on the links accepted
before this migration: nothing is shared until the patient chooses it. The
downgrade drops them, and with them what each patient had chosen.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0014"
down_revision: str | Sequence[str] | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = (
    "share_active_treatments",
    "share_upcoming_doses",
    "share_skipped_doses",
    "share_stock",
)


def upgrade() -> None:
    with op.batch_alter_table("caregiver_links") as batch:
        for name in COLUMNS:
            batch.add_column(
                sa.Column(name, sa.Boolean(), server_default="false", nullable=False)
            )


def downgrade() -> None:
    with op.batch_alter_table("caregiver_links") as batch:
        for name in reversed(COLUMNS):
            batch.drop_column(name)
