"""Shared, versioned product data; personal medications keep their own snapshot."""

from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class CatalogImport(Base):
    __tablename__ = "catalog_imports"

    id: Mapped[int] = mapped_column(primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64), unique=True)
    file_sha256: Mapped[str] = mapped_column(String(64))
    source_url: Mapped[str] = mapped_column(String(500))
    extracted_on: Mapped[date | None] = mapped_column(Date)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    row_count: Mapped[int]


class CatalogMedication(Base):
    __tablename__ = "catalog_medications"

    id: Mapped[int] = mapped_column(primary_key=True)
    # All seven source data fields identify a version. UI UUIDs never do.
    identity_key: Mapped[str] = mapped_column(String(64), unique=True)
    source_code: Mapped[str] = mapped_column(String(100))
    laboratory: Mapped[str] = mapped_column(String(200))
    name: Mapped[str] = mapped_column(String(150), index=True)
    pharmaceutical_form: Mapped[str] = mapped_column(String(200))
    presentation: Mapped[str] = mapped_column(String(1000))
    barcode: Mapped[str | None] = mapped_column(String(14), index=True)
    composition: Mapped[str] = mapped_column(String(2000))
    composition_is_truncated: Mapped[bool] = mapped_column(Boolean)
    search_text: Mapped[str] = mapped_column(Text)
    # Presence in an imported snapshot, never a claim about market availability.
    is_listed: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    import_batch_id: Mapped[int] = mapped_column(
        ForeignKey("catalog_imports.id", ondelete="RESTRICT"), index=True
    )
    import_batch: Mapped[CatalogImport] = relationship(lazy="raise")
