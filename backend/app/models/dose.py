import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    Uuid,
    func,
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
        # A dose has a reminder time exactly while it is postponed (HU13).
        CheckConstraint(
            "(status = 'postponed' AND postponed_until IS NOT NULL) OR "
            "(status <> 'postponed' AND postponed_until IS NULL)",
            name="ck_dose_postponed_until",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE")
    )
    treatment_id: Mapped[int] = mapped_column(ForeignKey("treatments.id", ondelete="CASCADE"))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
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
