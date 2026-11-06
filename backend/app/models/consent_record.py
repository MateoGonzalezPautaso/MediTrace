import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ConsentEvent(StrEnum):
    """The two things that can be written to the consent ledger."""

    GRANTED = "granted"
    REVOKED = "revoked"


class ConsentRecord(Base):
    """Append-only ledger of the informed consent decisions of an account.

    One row per decision, never updated; HU31 physically deletes the entire ledger.
    The account created
    during registration writes its first ``granted`` row, a revocation writes a
    ``revoked`` row that points at the grant it cancels, and accepting newer
    conditions appends a new ``granted`` row. Nothing is overwritten, so the whole
    sequence of acceptances and withdrawals stays on record.

    The current state is the last row, which is what
    :func:`app.services.consent_service.get_consent_status` reads. A row is only ever
    inserted once per request, and ``created_at`` is set by the application instead of
    by ``server_default`` because Postgres resolves ``now()`` to the start of the
    transaction and would give two rows written in the same transaction the same
    timestamp.

    ``policy_version`` records the version that was on record at that moment, so a
    past row keeps the version that was current back then. ``created_at`` and
    ``policy_version`` are written by the server: the client only declares which
    version it accepted, so it cannot backdate or forge an acceptance.
    """

    __tablename__ = "consent_records"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event: Mapped[str] = mapped_column(String(16), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    revoked_record_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("consent_records.id", ondelete="CASCADE"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
