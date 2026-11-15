"""HU27: expiring capabilities for immutable summaries and successful reads.

HU29: each successful read keeps the name the reader typed, so the owner can see
when, and by whom according to the reader, a shared summary was opened. The name
is self-declared and never verified; accesses are append-only for the owner.

HU28: a link can be revoked before it expires. Revoking only sets ``revoked_at``:
the link and its accesses stay, so the history of what was shared is kept.
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SummaryShareLink(Base):
    __tablename__ = "summary_share_links"
    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="ck_summary_share_expiry"),
        CheckConstraint(
            "revoked_at IS NULL OR revoked_at >= created_at",
            name="ck_summary_share_revoked_after_creation",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    summary_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("generated_summaries.id", ondelete="CASCADE"), index=True
    )
    # The bearer secret is returned once, never stored or put into audit events.
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # When the owner revoked it (HU28); null while it was never revoked.
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )


# Long enough for a name and surname, short enough to stay a name.
MAX_VIEWER_NAME_LENGTH = 80


class SummaryShareAccess(Base):
    __tablename__ = "summary_share_accesses"
    __table_args__ = (
        CheckConstraint(
            "viewer_name IS NULL OR length(viewer_name) > 0",
            name="ck_summary_share_access_viewer_name",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    link_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("summary_share_links.id", ondelete="CASCADE"), index=True
    )
    accessed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Null only for accesses recorded before HU29 asked for a name.
    viewer_name: Mapped[str | None] = mapped_column(
        String(MAX_VIEWER_NAME_LENGTH), nullable=True, default=None
    )
