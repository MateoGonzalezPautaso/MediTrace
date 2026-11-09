import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Numeric,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DoseStatus(StrEnum):
    """What the person registered about a dose.

    Every dose starts as ``not_registered`` and only the person changes it
    (HU12–HU14): the system never turns a dose it has no record of into
    ``skipped``.
    """

    NOT_REGISTERED = "not_registered"
    TAKEN = "taken"
    POSTPONED = "postponed"
    SKIPPED = "skipped"


class SkipReason(StrEnum):
    """Why the person skipped a dose (HU14), as they chose it.

    Optional and never inferred: a dose without a record is not skipped, and a
    skipped dose without a reason has none.
    """

    FORGOT = "forgot"
    NOT_AVAILABLE = "not_available"
    UNWANTED_EFFECT = "unwanted_effect"
    PROFESSIONAL_ADVICE = "professional_advice"
    OTHER = "other"


# Free text the person writes when the reason is ``other``.
MAX_SKIP_NOTE_LENGTH = 200


class Dose(Base):
    """One dose of a treatment, due at ``scheduled_at`` (HU08).

    Generated from the frequency, times and period of the treatment by
    ``dose_service``. ``scheduled_at`` is an exact instant (stored in UTC), worked
    out with the account's time zone, so reminders can fire with the page closed.
    """

    __tablename__ = "doses"
    __table_args__ = (
        # Generating the same window twice cannot duplicate a dose.
        UniqueConstraint("treatment_id", "scheduled_at", name="uq_doses_treatment_scheduled_at"),
        CheckConstraint(
            "status IN ('not_registered', 'taken', 'postponed', 'skipped')",
            name="ck_dose_status",
        ),
        # The agenda of one account for one day.
        Index("ix_doses_user_scheduled_at", "user_id", "scheduled_at"),
        # A dose has a registration time exactly when someone registered it.
        CheckConstraint(
            "(status = 'not_registered' AND registered_at IS NULL) OR "
            "(status <> 'not_registered' AND registered_at IS NOT NULL)",
            name="ck_dose_registered_at",
        ),
        # Only a skipped dose has a reason, and only the reason «other» has free text.
        CheckConstraint(
            "skip_reason IS NULL OR (status = 'skipped' AND skip_reason IN "
            "('forgot', 'not_available', 'unwanted_effect', 'professional_advice', 'other'))",
            name="ck_dose_skip_reason",
        ),
        CheckConstraint(
            "skip_note IS NULL OR skip_reason = 'other'",
            name="ck_dose_skip_note",
        ),
        # A dose has a reminder time exactly while it is postponed (HU13).
        CheckConstraint(
            "(status = 'postponed' AND postponed_until IS NOT NULL) OR "
            "(status <> 'postponed' AND postponed_until IS NULL)",
            name="ck_dose_postponed_until",
        ),
        # The medication and quantity of a past dose are fixed together, or not at all.
        CheckConstraint(
            "(medication_id IS NULL) = (quantity IS NULL)",
            name="ck_dose_fixed_medication",
        ),
        CheckConstraint("quantity IS NULL OR quantity > 0", name="ck_dose_quantity_positive"),
        CheckConstraint(
            "stock_deducted_quantity >= 0 AND "
            "(stock_deducted_quantity = 0 OR (status = 'taken' AND medication_id IS NOT NULL "
            "AND quantity IS NOT NULL AND stock_deducted_quantity <= quantity))",
            name="ck_dose_stock_deducted",
        ),
        UniqueConstraint("user_id", "client_request_id", name="uq_doses_user_client_request"),
        CheckConstraint(
            "(scheduled_at IS NOT NULL AND occurred_at IS NULL AND client_request_id IS NULL) OR "
            "(scheduled_at IS NULL AND occurred_at IS NOT NULL AND client_request_id IS NOT NULL "
            "AND status = 'taken' AND medication_id IS NOT NULL AND quantity IS NOT NULL)",
            name="ck_dose_origin",
        ),
        # Same account as the dose, like the medication of a treatment.
        ForeignKeyConstraint(
            ["medication_id", "user_id"],
            ["medications.id", "medications.user_id"],
            ondelete="RESTRICT",
            name="fk_doses_medication_same_user",
        ),
        # The dose belongs to the account of its treatment: ``user_id`` is a copy kept
        # for the agenda index, and the database refuses one that differs.
        ForeignKeyConstraint(
            ["treatment_id", "user_id"],
            ["treatments.id", "treatments.user_id"],
            ondelete="CASCADE",
            name="fk_doses_treatment_same_user",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE")
    )
    treatment_id: Mapped[int] = mapped_column()
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(
        String(16), default=DoseStatus.NOT_REGISTERED.value,
        server_default=DoseStatus.NOT_REGISTERED.value,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # When the person registered what happened (HU12), set by the server.
    registered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    # When to remind the person again while the dose is postponed (HU13). The
    # reminders (HU11) read it; it is cleared when the dose gets another status.
    postponed_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    # Why the person skipped it (HU14), optional; free text only for «other».
    skip_reason: Mapped[str | None] = mapped_column(String(32), nullable=True, default=None)
    skip_note: Mapped[str | None] = mapped_column(
        String(MAX_SKIP_NOTE_LENGTH), nullable=True, default=None
    )
    # The medication and quantity the dose had, fixed when the treatment changes
    # them (HU09) so the history does not change with it. Null while the dose
    # follows the treatment: future doses take the treatment's current values.
    medication_id: Mapped[int | None] = mapped_column(nullable=True, default=None)
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True, default=None)
    occurred_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    client_request_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True))
    # Actual units removed, including partial depletion. Existing doses start at
    # zero: HU19 never charges old registrations retroactively.
    stock_deducted_quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 3), default=Decimal("0"), server_default="0", nullable=False
    )


# The dispatcher looks every 30 s for pending doses whose reminder is due, across all
# accounts: without this index it reads the whole table, which grows forever.
PENDING_REMINDER_WHERE = text("status IN ('not_registered', 'postponed')")
Index(
    "ix_doses_pending_remind_at",
    func.coalesce(Dose.postponed_until, Dose.scheduled_at),
    postgresql_where=PENDING_REMINDER_WHERE,
    sqlite_where=PENDING_REMINDER_WHERE,
)

# Doses that fixed a medication: deleting a medication checks them (the RESTRICT
# foreign key and medication_service), which read the whole table without it.
FIXED_MEDICATION_WHERE = text("medication_id IS NOT NULL")
Index(
    "ix_doses_medication_user",
    Dose.medication_id,
    Dose.user_id,
    postgresql_where=FIXED_MEDICATION_WHERE,
    sqlite_where=FIXED_MEDICATION_WHERE,
)
