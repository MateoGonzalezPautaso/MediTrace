"""Caregivers (HU21, HU22, HU24): a person invited to follow someone's treatment.

One row per person invited by one account. It starts as an invitation to an
email address, which may not have an account yet; the person who owns that
email accepts it from their own account (or declines it). The patient chooses
which categories of their data the caregiver can see (HU22) and changes them at
any time; taking the access away is HU23. One of them lets the caregiver get an
alert when a dose stays unregistered (HU24).
"""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

MAX_EMAIL_LENGTH = 255


class CaregiverLinkStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"
    REVOKED = "revoked"


class CaregiverPermission(StrEnum):
    """A category of the patient's data a caregiver may see (HU22).

    The value is the name of the field in the API; the column is ``share_<value>``.
    """

    ACTIVE_TREATMENTS = "active_treatments"
    UPCOMING_DOSES = "upcoming_doses"
    SKIPPED_DOSES = "skipped_doses"
    STOCK = "stock"
    # HU24: an alert when a dose stays unregistered. It sends, not just shows.
    DOSE_ALERTS = "dose_alerts"


class CaregiverLink(Base):
    """An invitation to be the caregiver of ``patient_id``, and the link once accepted.

    ``invited_email`` is the address the patient typed, lower case. The invited
    person sees the invitation when they sign in with that email, and only that
    account can accept it: ``caregiver_id`` is set on acceptance. Inviting the
    same email again reuses the row, so there is one per patient and email.

    The ``share_*`` columns are what the caregiver may see once they accept
    (HU22). They start false: nothing is shared until the patient chooses it,
    when inviting or later. They are read on every access of the caregiver, so a
    change applies from the next one.

    ``invitation_code_hash`` is the SHA-256 of the code in the invitation link,
    never the code itself. Account emails are not verified, so having an account
    with the invited email is not enough to accept: the code proves that whoever
    accepts got the link (from the email, or from the patient). It is new on every
    invitation and cleared once the invitation is answered.

    A cancelled invitation is deleted (nothing was shared yet). Both foreign keys
    cascade: deleting either account (HU31) removes the link.
    """

    __tablename__ = "caregiver_links"
    __table_args__ = (
        UniqueConstraint("patient_id", "invited_email", name="uq_caregiver_links_patient_email"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'revoked')",
            name="ck_caregiver_links_status",
        ),
        # Keep the former caregiver's identity after revocation.
        CheckConstraint(
            "(status IN ('accepted', 'revoked') AND caregiver_id IS NOT NULL) OR "
            "(status IN ('pending', 'declined') AND caregiver_id IS NULL)",
            name="ck_caregiver_links_caregiver",
        ),
        # A pending invitation has no answer yet.
        CheckConstraint(
            "(status = 'pending' AND responded_at IS NULL) OR "
            "(status <> 'pending' AND responded_at IS NOT NULL)",
            name="ck_caregiver_links_responded_at",
        ),
        CheckConstraint("caregiver_id <> patient_id", name="ck_caregiver_links_not_self"),
        CheckConstraint("generation > 0", name="ck_caregiver_links_generation"),
        CheckConstraint(
            "(status = 'revoked' AND revoked_at IS NOT NULL AND "
            "share_active_treatments = false AND share_upcoming_doses = false AND "
            "share_skipped_doses = false AND share_stock = false AND share_dose_alerts = false) OR "
            "(status <> 'revoked' AND revoked_at IS NULL)",
            name="ck_caregiver_links_revoked",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # No index of its own: the unique (patient_id, invited_email) starts with it.
    patient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE")
    )
    # "Personas que cuido": the invitations addressed to the email of an account.
    invited_email: Mapped[str] = mapped_column(String(MAX_EMAIL_LENGTH), index=True)
    caregiver_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(16), default=CaregiverLinkStatus.PENDING.value)
    # When the invitation was sent, or sent again after a decline. Set by the app.
    invited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    responded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    # HU22: the categories the patient shares with this caregiver.
    share_active_treatments: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    share_upcoming_doses: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    share_skipped_doses: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    share_stock: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    # HU24: the caregiver gets an alert when a dose stays unregistered.
    share_dose_alerts: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # A new invitation never inherits queued work or alerts from an earlier grant.
    generation: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    # SHA-256 of the code in the invitation link (see the class docstring).
    invitation_code_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)

    def shares(self, permission: CaregiverPermission) -> bool:
        return bool(getattr(self, f"share_{permission.value}"))

    def set_share(self, permission: CaregiverPermission, value: bool) -> None:
        setattr(self, f"share_{permission.value}", value)


class CaregiverAlert(Base):
    """One alert to a caregiver about a dose that stayed unregistered (HU24).

    ``due_at`` is when the dose was due: its time, or the time it was postponed
    to. The unique ``(link_id, generation, dose_id, due_at)`` is the claim, as in the
    reminders: whoever inserts the row sends that alert, so it goes out once.
    Postponing the dose again gives it a new ``due_at``, and so a new alert if it
    stays unregistered again.

    The row is what the caregiver sees in «Lo que te comparte», next to the
    current status of the dose: if the person registers it afterwards, the alert
    shows it. ``last_sync_at`` is the last time the person's MediTrace reached the
    server before the alert, kept as it was then. Both foreign keys cascade:
    removing the link or the dose removes its alerts.
    """

    __tablename__ = "caregiver_alerts"
    __table_args__ = (
        UniqueConstraint(
            "link_id", "generation", "dose_id", "due_at",
            name="uq_caregiver_alerts_link_generation_dose_due",
        ),
        CheckConstraint("generation > 0", name="ck_caregiver_alerts_generation"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # No index of its own: the unique (link_id, dose_id, due_at) starts with it.
    link_id: Mapped[int] = mapped_column(ForeignKey("caregiver_links.id", ondelete="CASCADE"))
    dose_id: Mapped[int] = mapped_column(
        ForeignKey("doses.id", ondelete="CASCADE"), index=True
    )
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    # Browsers of the caregiver that accepted the notification, and whether the
    # email went out.
    push_delivered: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    email_delivered: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    generation: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
