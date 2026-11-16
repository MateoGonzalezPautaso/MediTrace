import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, ForeignKey, Index, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AuditAction(StrEnum):
    """What happened. Stored as text, so adding a member needs no migration."""

    ACCOUNT_REGISTERED = "account_registered"
    LOGIN = "login"
    LOGOUT = "logout"
    SESSION_REUSE_DETECTED = "session_reuse_detected"
    ACCOUNT_UPDATED = "account_updated"
    PASSWORD_CHANGED = "password_changed"
    OTHER_SESSIONS_CLOSED = "other_sessions_closed"
    CONSENT_GRANTED = "consent_granted"
    CONSENT_REVOKED = "consent_revoked"
    MEDICATION_CREATED = "medication_created"
    MEDICATION_UPDATED = "medication_updated"
    MEDICATION_STOCK_UPDATED = "medication_stock_updated"
    MEDICATION_STOCK_ADJUSTED = "medication_stock_adjusted"
    MEDICATION_DELETED = "medication_deleted"
    TREATMENT_CREATED = "treatment_created"
    TREATMENT_UPDATED = "treatment_updated"
    SCHEDULE_UPDATED = "schedule_updated"
    DOSE_TAKEN = "dose_taken"
    DOSE_AS_NEEDED = "dose_as_needed"
    DOSE_SKIPPED = "dose_skipped"
    DOSE_POSTPONED = "dose_postponed"
    REMINDER_SETTINGS_UPDATED = "reminder_settings_updated"
    REMINDER_EMAIL_CONFIRMATION_SENT = "reminder_email_confirmation_sent"
    REMINDER_EMAIL_CONFIRMED = "reminder_email_confirmed"
    PUSH_SUBSCRIPTION_ADDED = "push_subscription_added"
    PUSH_SUBSCRIPTION_REMOVED = "push_subscription_removed"
    CAREGIVER_INVITED = "caregiver_invited"
    CAREGIVER_INVITATION_CANCELLED = "caregiver_invitation_cancelled"
    CAREGIVER_INVITATION_ACCEPTED = "caregiver_invitation_accepted"
    CAREGIVER_INVITATION_DECLINED = "caregiver_invitation_declined"
    CAREGIVER_ADDED = "caregiver_added"
    CAREGIVER_PERMISSIONS_UPDATED = "caregiver_permissions_updated"
    CAREGIVER_ACCESS_REVOKED = "caregiver_access_revoked"
    CAREGIVER_DATA_VIEWED = "caregiver_data_viewed"
    CAREGIVER_ALERT_SENT = "caregiver_alert_sent"
    SUMMARY_GENERATED = "summary_generated"
    SUMMARY_LINK_CREATED = "summary_link_created"
    SUMMARY_LINK_EMAILED = "summary_link_emailed"
    SUMMARY_LINK_REVOKED = "summary_link_revoked"
    DATA_EXPORTED = "data_exported"


class AuditOutcome(StrEnum):
    SUCCESS = "success"
    FAILURE = "failure"


class AuditEvent(Base):
    """Append-only record of the logins and the relevant actions on an account.

    It backs the "Datos de acceso y auditoría" category of the privacy notice: the
    date and time of each login and of each change to the account's data, so the
    person can spot access that was not theirs. Normal operations only insert rows;
    nothing updates them; retention and HU31 hard deletion may delete them
    (``app.tasks.expiration_cleaner.purge_expired_audit_events``).

    A row never carries content: no medication names, emails, passwords, tokens or
    IP addresses. ``resource_type`` and ``resource_id`` point at the affected row
    and ``reason`` is a short code such as ``invalid_credentials``.

    ``user_id`` is ``SET NULL`` for raw maintenance deletes. HU31 explicitly erases
    the account's events and identifiable references (including peer-side events)
    before deleting the account; it never relies on SET NULL for anonymisation.
    ``created_at`` is set by the application so events do not all inherit the
    transaction start time.
    """

    __tablename__ = "audit_events"
    __table_args__ = (
        # "Activity of the account", newest first.
        Index("ix_audit_events_user_created", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    outcome: Mapped[str] = mapped_column(String(16), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(48), nullable=True)
    resource_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    resource_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Indexed for the retention purge, which deletes by age across every account.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
