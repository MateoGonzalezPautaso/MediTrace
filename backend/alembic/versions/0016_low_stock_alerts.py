"""low-stock alerts (HU20)

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-03

Written from ``app/models/medication.py`` and ``app/models/stock_alert.py``.
Adds the per-medication threshold (in remaining doses; null = no alert) and the
``stock_alerts`` table. The downgrade refuses to run while a threshold is set, so
no data is discarded silently.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0016"
down_revision: str | Sequence[str] | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _create_live_unique_index() -> None:
    """Recreate the expression index SQLite loses when ``medications`` is rebuilt."""
    op.create_index(
        "uq_medications_user_name_presentation_live",
        "medications",
        ["user_id", sa.text("lower(name)"), sa.text("lower(presentation)")],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL AND catalog_medication_id IS NULL"),
        sqlite_where=sa.text("deleted_at IS NULL AND catalog_medication_id IS NULL"),
    )


def upgrade() -> None:
    op.drop_index("uq_medications_user_name_presentation_live", table_name="medications")
    with op.batch_alter_table("medications", schema=None) as batch_op:
        batch_op.add_column(sa.Column("low_stock_threshold", sa.Integer(), nullable=True))
        batch_op.create_check_constraint(
            "ck_medications_low_stock_threshold_positive",
            "low_stock_threshold IS NULL OR low_stock_threshold >= 1",
        )
    _create_live_unique_index()

    op.create_table(
        "stock_alerts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("medication_id", sa.Integer(), nullable=False),
        sa.Column("remaining_doses", sa.Integer(), nullable=False),
        sa.Column("threshold_doses", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("push_delivered", sa.Integer(), server_default="0", nullable=False),
        sa.Column("email_delivered", sa.Boolean(), server_default="false", nullable=False),
        sa.CheckConstraint(
            "remaining_doses >= 0", name="ck_stock_alerts_remaining_non_negative"
        ),
        sa.CheckConstraint("threshold_doses >= 1", name="ck_stock_alerts_threshold_positive"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_stock_alerts_user_id_users", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["medication_id", "user_id"],
            ["medications.id", "medications.user_id"],
            name="fk_stock_alerts_medication_same_user",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_stock_alerts"),
    )
    op.create_index("ix_stock_alerts_user_id", "stock_alerts", ["user_id"], unique=False)
    op.create_index(
        "uq_stock_alerts_open_per_medication",
        "stock_alerts",
        ["medication_id"],
        unique=True,
        postgresql_where=sa.text("resolved_at IS NULL"),
        sqlite_where=sa.text("resolved_at IS NULL"),
    )


def downgrade() -> None:
    connection = op.get_bind()
    if connection.scalar(
        sa.text("SELECT count(*) " \
        "FROM medications WHERE low_stock_threshold IS NOT NULL")
    ):
        raise RuntimeError
    ("Remove the low-stock thresholds before downgrading; no data is discarded.")
    op.drop_index("uq_stock_alerts_open_per_medication", table_name="stock_alerts")
    op.drop_index("ix_stock_alerts_user_id", table_name="stock_alerts")
    op.drop_table("stock_alerts")
    op.drop_index("uq_medications_user_name_presentation_live", table_name="medications")
    with op.batch_alter_table("medications", schema=None) as batch_op:
        batch_op.drop_constraint("ck_medications_low_stock_threshold_positive", type_="check")
        batch_op.drop_column("low_stock_threshold")
    _create_live_unique_index()
