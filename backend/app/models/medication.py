import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Index, String, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Medication(Base):
    """A medication in the personal catalog of one account.

    Deleting a medication that finished treatments still point to only stamps
    ``deleted_at``: it disappears from the catalog but the treatment history keeps
    showing its name and presentation. One that no treatment uses is deleted for
    real, since nothing needs it any more (see ``medication_service``).
    """

    __tablename__ = "medications"
    __table_args__ = (
        # Target of the composite foreign key in ``treatments``, which makes the
        # database itself refuse a treatment pointing to another account's medication.
        UniqueConstraint("id", "user_id", name="uq_medications_id_user"),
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
