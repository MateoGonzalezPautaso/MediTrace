"""Generated summaries (HU26) and, later, their shared links (HU27–HU29).

A generated summary is an immutable snapshot of what the person chose to include.
Generating it reads the account's current data and stores the resolved content, so
later changes to medications or treatments never alter a version that was already
generated. The row is kept until the person deletes the account (HU31); temporary
expiry belongs to the shared links of HU27, not to the snapshot itself.
"""

import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# Version of the stored JSON. Bump it if the shape of ``content`` changes, so an
# old snapshot can still be read with the rules it was written with.
SUMMARY_FORMAT_VERSION = 1


class GeneratedSummary(Base):
    """One immutable version of a summary, owned by an account.

    ``version`` counts from 1 per account and identifies the snapshot together with
    the UUID. ``selection`` is the normalized choice and ``content`` is the resolved
    snapshot (the sections, already ordered as they will be shown). Neither is ever
    updated: a new generation adds a new row.

    The foreign key cascades, and HU31 deletes the rows explicitly as well, so an
    account deletion leaves no generated health data behind.
    """

    __tablename__ = "generated_summaries"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "version", name="uq_generated_summaries_user_version"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    format_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=SUMMARY_FORMAT_VERSION, server_default="1"
    )
    # Set by the application: the generation instant, not the transaction start.
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    selection: Mapped[dict[str, object]] = mapped_column(JSON(none_as_null=True), nullable=False)
    content: Mapped[dict[str, object]] = mapped_column(JSON(none_as_null=True), nullable=False)
