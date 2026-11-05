import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Medication(Base):
    """A medication in the personal catalog of one account.

    Deleting a medication that finished treatments still point to only stamps
    ``deleted_at``: it disappears from the catalog but the treatment history keeps
    showing its name and presentation. One that no treatment uses is deleted for
    real, since nothing needs it any more (see ``medication_service``).

    ``stock_quantity`` is how many units the person says they have (HU18). It is
    optional: ``null`` means they did not say yet, which is not the same as zero
    (``0`` means none left). ``stock_updated_at`` is the instant the value was last
    changed manually or by a dose registration; both are cleared together when
    the person removes the stock. HU19 deducts only explicitly taken doses.
    """

    __tablename__ = "medications"
    __table_args__ = (
        # Target of the composite foreign key in ``treatments``, which makes the
        # database itself refuse a treatment pointing to another account's medication.
        UniqueConstraint("id", "user_id", name="uq_medications_id_user"),
        CheckConstraint(
            "stock_quantity IS NULL OR stock_quantity >= 0",
            name="ck_medications_stock_non_negative",
        ),
        # Stock is either fully informed (quantity and instant) or not informed at all.
        CheckConstraint(
            "(stock_quantity IS NULL AND stock_updated_at IS NULL) OR "
            "(stock_quantity IS NOT NULL AND stock_updated_at IS NOT NULL)",
            name="ck_medications_stock_updated_at",
        ),

        CheckConstraint(
            "low_stock_threshold IS NULL OR low_stock_threshold >= 1",
            name="ck_medications_low_stock_threshold_positive",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(150))
    presentation: Mapped[str] = mapped_column(String(4000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    catalog_medication_id: Mapped[int | None] = mapped_column(
        ForeignKey("catalog_medications.id", ondelete="RESTRICT"), index=True
    )
    catalog_snapshot: Mapped[dict[str, object] | None] = mapped_column(JSON(none_as_null=True))
    # Units the person has available (HU18); null until they say, zero means none.
    stock_quantity: Mapped[Decimal | None] = mapped_column(Numeric(12, 3), nullable=True)
    stock_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )

    # Alert when the stock covers this many doses or fewer (HU20); null = no alert.
    low_stock_threshold: Mapped[int | None] = mapped_column(Integer, nullable=True)


# Backs the duplicate check of the service against concurrent requests: one live
# medication per account with the same name and presentation, ignoring case.
# Soft-deleted rows are left out so the same medication can be added again.
Index(
    "uq_medications_user_name_presentation_live",
    Medication.user_id,
    func.lower(Medication.name),
    func.lower(Medication.presentation),
    unique=True,
    postgresql_where=Medication.deleted_at.is_(None) & Medication.catalog_medication_id.is_(None),
    sqlite_where=Medication.deleted_at.is_(None) & Medication.catalog_medication_id.is_(None),
)

Index(
    "uq_medications_user_catalog_live",
    Medication.user_id,
    Medication.catalog_medication_id,
    unique=True,
    postgresql_where=Medication.deleted_at.is_(None),
    sqlite_where=Medication.deleted_at.is_(None),
)
