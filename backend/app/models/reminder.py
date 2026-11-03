"""Dose reminders (HU11): where they are sent and which doses were already sent.

A reminder only tells the person a dose is due. It never changes the dose: the
person still registers what happened (HU12–HU14).
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

MAX_EMAIL_LENGTH = 255
# Browser subscription keys are base64url: 87 characters for p256dh, 22 for auth.
MAX_PUSH_KEY_LENGTH = 255


class ReminderPreference(Base):
    """How one account wants its reminders, besides the browser notifications.

    A row exists once the person saved the settings; before that the email
    reminder is off. The email reminder is opt-in because it carries the name of
    the medication out of the app, to a mailbox the person chooses.
    """

    __tablename__ = "reminder_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    email_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # Mailbox for the email reminders. Not the account's login email on purpose:
    # the person may prefer another one (it is prefilled with the account's).
    email: Mapped[str | None] = mapped_column(String(MAX_EMAIL_LENGTH), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
    # The mailbox whose owner opened the confirmation link. Reminders, which name
    # the medication, are emailed only while ``email`` is this one: a typo must
    # never send someone's medication to a stranger.
    verified_email: Mapped[str | None] = mapped_column(String(MAX_EMAIL_LENGTH), nullable=True)
    # SHA-256 of the pending confirmation link for ``email``, and until when it works.
    email_token_hash: Mapped[str | None] = mapped_column(
        String(64), nullable=True, unique=True
    )
    email_token_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class PushSubscription(Base):
    """A browser where the person allowed notifications (Web Push).

    ``endpoint`` identifies the browser at its push service. The keys encrypt the
    payload so only that browser can read it. When the push service answers that
    the subscription is gone, the row is deleted.
    """

    __tablename__ = "push_subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    endpoint: Mapped[str] = mapped_column(Text, unique=True)
    p256dh: Mapped[str] = mapped_column(String(MAX_PUSH_KEY_LENGTH))
    auth: Mapped[str] = mapped_column(String(MAX_PUSH_KEY_LENGTH))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DoseReminder(Base):
    """One reminder of one dose, sent once.

    A dose is reminded at its time and again at each new time the person postpones
    it to (HU13). The unique ``(dose_id, remind_at)`` is the claim: whoever inserts
    the row sends that reminder, so two scheduler runs (or two processes) never
    send it twice.
    """

    __tablename__ = "dose_reminders"
    __table_args__ = (UniqueConstraint("dose_id", "remind_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    dose_id: Mapped[int] = mapped_column(ForeignKey("doses.id", ondelete="CASCADE"))
    # The instant reminded: the dose's time, or the time it was postponed to.
    remind_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Browsers that accepted the notification, and whether the email went out.
    push_delivered: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    email_delivered: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
