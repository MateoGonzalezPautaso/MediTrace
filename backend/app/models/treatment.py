import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ColumnElement,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Numeric,
    UniqueConstraint,
    Uuid,
    func,
    or_,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.medication import Medication


class Treatment(Base):
    __tablename__ = "treatments"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_treatment_quantity_positive"),
        CheckConstraint(
            "(schedule_type = 'fixed' AND frequency_hours IS NOT NULL "
            "AND frequency_hours > 0 AND frequency_hours <= 720) OR "
            "(schedule_type = 'as_needed' AND frequency_hours IS NULL)",
            name="ck_treatment_frequency_range",
        ),
        CheckConstraint(
            "(is_continuous = true AND end_date IS NULL) OR "
            "(is_continuous = false AND end_date IS NOT NULL AND end_date >= start_date)",
            name="ck_treatment_duration",
        ),
        # The medication has to belong to the same account as the treatment. The
        # service already checks it; this makes the database refuse it as well.
        ForeignKeyConstraint(
            ["medication_id", "user_id"],
            ["medications.id", "medications.user_id"],
            ondelete="RESTRICT",
            name="fk_treatments_medication_same_user",
        ),
        # Target of the composite foreign key of ``doses``.
        UniqueConstraint("id", "user_id", name="uq_treatments_id_user"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    medication_id: Mapped[int] = mapped_column(index=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    frequency_hours: Mapped[int | None]
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_continuous: Mapped[bool] = mapped_column(Boolean)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Doses are stored up to this instant (exclusive); later ones are generated
    # when they are needed (see dose_service). Null until the schedule is set.
    doses_generated_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    medication: Mapped[Medication] = relationship(lazy="raise")
    schedule_type: Mapped[str] = mapped_column(default="fixed", server_default="fixed")

    def is_active_on(self, today: date) -> bool:
        """Whether the treatment is still running on ``today``, the account's date.

        Same rule as ``active_treatment_clause``.
        """
        return self.is_continuous or (self.end_date is not None and self.end_date >= today)


def active_treatment_clause(today: date) -> ColumnElement[bool]:
    """``Treatment.is_active_on`` in SQL, with ``today`` read in the account's zone."""
    return or_(Treatment.is_continuous.is_(True), Treatment.end_date >= today)
