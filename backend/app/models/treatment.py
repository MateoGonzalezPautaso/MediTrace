import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Numeric, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.medication import Medication


class Treatment(Base):
    __tablename__ = "treatments"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_treatment_quantity_positive"),
        CheckConstraint("frequency_hours > 0", name="ck_treatment_frequency_positive"),
        CheckConstraint(
            "(is_continuous = true AND end_date IS NULL) OR "
            "(is_continuous = false AND end_date IS NOT NULL AND end_date >= start_date)",
            name="ck_treatment_duration",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    medication_id: Mapped[int] = mapped_column(
        ForeignKey("medications.id", ondelete="RESTRICT"), index=True
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    frequency_hours: Mapped[int]
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_continuous: Mapped[bool] = mapped_column(Boolean)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    medication: Mapped[Medication] = relationship(lazy="raise")

    @property
    def is_active(self) -> bool:
        """Misma regla que medication_service._has_active_treatment."""
        return self.is_continuous or (self.end_date is not None and self.end_date >= date.today())
