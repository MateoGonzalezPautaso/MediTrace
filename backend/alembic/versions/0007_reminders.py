"""dose reminders (HU11): preferences, browser subscriptions and sent reminders

Revision ID: 0007
Revises: 0006
Create Date: 2026-10-18

Written from ``app/models/reminder.py`` and checked with ``alembic check`` against
PostgreSQL. Only new tables, so it runs on a database with data: every account
starts with the email reminders off and no browser subscribed. Doses already in
the past are never reminded (the scheduler only looks back
``REMINDER_GRACE_MINUTES``). A dose gets one ``dose_reminders`` row per instant
reminded: its time and each time it was postponed to (HU13). The downgrade drops
the three tables, with the preferences and the subscriptions of every account.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "reminder_preferences",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("email_enabled", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_reminder_preferences_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name="pk_reminder_preferences"),
    )

    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.String(length=255), nullable=False),
        sa.Column("auth", sa.String(length=255), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="fk_push_subscriptions_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_push_subscriptions"),
        sa.UniqueConstraint("endpoint", name="uq_push_subscriptions_endpoint"),
    )
    op.create_index(
        "ix_push_subscriptions_user_id", "push_subscriptions", ["user_id"], unique=False
    )

    op.create_table(
        "dose_reminders",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("dose_id", sa.Integer(), nullable=False),
        sa.Column("remind_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("push_delivered", sa.Integer(), server_default="0", nullable=False),
        sa.Column("email_delivered", sa.Boolean(), server_default="false", nullable=False),
        sa.ForeignKeyConstraint(
            ["dose_id"],
            ["doses.id"],
            name="fk_dose_reminders_dose_id_doses",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_dose_reminders"),
        sa.UniqueConstraint(
            "dose_id", "remind_at", name="uq_dose_reminders_dose_id_remind_at"
        ),
    )


def downgrade() -> None:
    op.drop_table("dose_reminders")
    op.drop_index("ix_push_subscriptions_user_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
    op.drop_table("reminder_preferences")
