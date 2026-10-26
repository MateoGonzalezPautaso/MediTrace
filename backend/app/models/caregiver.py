"""Caregivers (HU21): the invitation of a person to follow someone's treatment.

One row per person invited by one account. It starts as an invitation to an
email address, which may not have an account yet; the person who owns that
email accepts it from their own account (or declines it). What an accepted
caregiver can see is HU22, and taking the access away is HU23.
"""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

MAX_EMAIL_LENGTH = 255


class CaregiverLinkStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    DECLINED = "declined"


class CaregiverLink(Base):
    """An invitation to be the caregiver of ``patient_id``, and the link once accepted.

    ``invited_email`` is the address the patient typed, lower case. The invited
    person sees the invitation when they sign in with that email, and only that
    account can accept it: ``caregiver_id`` is set on acceptance. Inviting the
    same email again reuses the row, so there is one per patient and email.

    A cancelled invitation is deleted (nothing was shared yet). Both foreign keys
    cascade: deleting either account (HU31) removes the link.
    """

    __tablename__ = "caregiver_links"
    __table_args__ = (
        UniqueConstraint("patient_id", "invited_email", name="uq_caregiver_links_patient_email"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'declined')",
            name="ck_caregiver_links_status",
        ),
        # The caregiver's account is known exactly when the invitation was accepted.
        CheckConstraint(
            "(status = 'accepted' AND caregiver_id IS NOT NULL) OR "
            "(status <> 'accepted' AND caregiver_id IS NULL)",
            name="ck_caregiver_links_caregiver",
        ),
        # A pending invitation has no answer yet.
        CheckConstraint(
            "(status = 'pending' AND responded_at IS NULL) OR "
            "(status <> 'pending' AND responded_at IS NOT NULL)",
            name="ck_caregiver_links_responded_at",
        ),
        CheckConstraint("caregiver_id <> patient_id", name="ck_caregiver_links_not_self"),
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
