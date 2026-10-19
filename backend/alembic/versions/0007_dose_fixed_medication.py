"""medication and quantity fixed on past doses (HU09)

Revision ID: 0007
Revises: 0006
Create Date: 2026-10-19

Written from ``app/models/dose.py``. Only nullable columns, so it runs on a
database with data: existing doses keep following their treatment, as before.
The doses already recorded before this migration were never fixed, so a treatment
edited earlier still shows its new medication on them; nothing can recover the
old one. The downgrade drops the columns, and the past doses go back to showing
the treatment's current medication and quantity.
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
    with op.batch_alter_table("doses") as batch_op:
        batch_op.add_column(sa.Column("medication_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("quantity", sa.Numeric(12, 3), nullable=True))
        batch_op.create_check_constraint(
            "ck_dose_fixed_medication", "(medication_id IS NULL) = (quantity IS NULL)"
        )
        batch_op.create_check_constraint(
            "ck_dose_quantity_positive", "quantity IS NULL OR quantity > 0"
        )
        batch_op.create_foreign_key(
            "fk_doses_medication_same_user",
            "medications",
            ["medication_id", "user_id"],
            ["id", "user_id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    with op.batch_alter_table("doses") as batch_op:
        batch_op.drop_constraint("fk_doses_medication_same_user", type_="foreignkey")
        batch_op.drop_constraint("ck_dose_quantity_positive", type_="check")
        batch_op.drop_constraint("ck_dose_fixed_medication", type_="check")
        batch_op.drop_column("quantity")
        batch_op.drop_column("medication_id")
