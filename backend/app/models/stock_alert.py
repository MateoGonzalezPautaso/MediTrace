"""Low-stock alerts (HU20): the stock of a medication fell to its threshold.

An alert only tells the person it is time to restock. It never buys anything and
never changes the stock: replenishing is up to the person (HU18).

There is at most one open alert (``resolved_at`` null) per medication, so a stock
that stays low is announced once, not on every check. The alert closes by itself
when the stock is back above the threshold, and a new drop opens a new alert.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class StockAlert(Base):
    __tablename__ = "stock_alerts"
    __table_args__ = (
        CheckConstraint("remaining_doses >= 0", name="ck_stock_alerts_remaining_non_negative"),
        CheckConstraint("threshold_doses >= 1", name="ck_stock_alerts_threshold_positive"),
        # The medication has to belong to the same account as the alert, like the
        # medication of a treatment. Deleting the medication deletes its alerts.
        ForeignKeyConstraint(
            ["medication_id", "user_id"],
            ["medications.id", "medications.user_id"],
            ondelete="CASCADE",
            name="fk_stock_alerts_medication_same_user",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # No index of its own: uq_stock_alerts_open_per_medication starts with it.
    medication_id: Mapped[int] = mapped_column(Integer)
    # Doses the stock covers (stock / quantity of a dose, rounded down) the last
    # time it was checked, and the threshold the person had set when it opened.
    remaining_doses: Mapped[int] = mapped_column(Integer)
    threshold_doses: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Null while the stock is still low; set when it is no longer (refilled, threshold
    # changed, treatment finished...).
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    # When it was sent to the person's channels (claimed before sending, like the
    # dose reminders), and what got through.
    sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    push_delivered: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    email_delivered: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )


# Backs the "one open alert per medication" rule against concurrent checks: whoever
# inserts the row owns the alert. Resolved alerts are left out so a later drop can
# open a new one.
Index(
    "uq_stock_alerts_open_per_medication",
    StockAlert.medication_id,
    unique=True,
    postgresql_where=StockAlert.resolved_at.is_(None),
    sqlite_where=StockAlert.resolved_at.is_(None),
)
