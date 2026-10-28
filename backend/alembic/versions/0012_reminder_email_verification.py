"""confirm the mailbox of the email reminders (HU11)

Revision ID: 0012
Revises: 0011
Create Date: 2026-10-28

Written from ``app/models/reminder.py`` and checked with ``alembic check`` against
PostgreSQL. Adds the confirmed mailbox and the pending confirmation link to
``reminder_preferences``. It runs on a database with data, but no mailbox saved
before is taken as confirmed: an account that had the email reminders on keeps
the setting and gets them again once the person opens the confirmation link
(Configuración y privacidad offers to send it). The downgrade drops the three
columns, so every saved mailbox is used again without confirmation.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0012"
down_revision: str | Sequence[str] | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("reminder_preferences", schema=None) as batch_op:
        batch_op.add_column(sa.Column("verified_email", sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column("email_token_hash", sa.String(length=64), nullable=True))
        batch_op.add_column(
            sa.Column("email_token_expires_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_unique_constraint(
            "uq_reminder_preferences_email_token_hash", ["email_token_hash"]
        )


def downgrade() -> None:
    with op.batch_alter_table("reminder_preferences", schema=None) as batch_op:
        batch_op.drop_constraint("uq_reminder_preferences_email_token_hash", type_="unique")
        batch_op.drop_column("email_token_expires_at")
        batch_op.drop_column("email_token_hash")
        batch_op.drop_column("verified_email")
