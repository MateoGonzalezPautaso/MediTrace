"""Caregiver invitations (HU21): invite, cancel, accept and decline.

The patient invites an email address. The response is the same whether that
email has an account or not, so inviting cannot be used to find out who uses
MediTrace. The invited person sees the invitation in «Personas que cuido» when
they sign in with that email, and gets an email with a link when the server can
send mail. Only the account with the invited email can accept it.

Accepting links the two accounts; what the caregiver can see is HU22.
"""

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.errors import validation_error
from app.core.config import get_settings
from app.core.timezone import utc_now
from app.models.audit import AuditAction
from app.models.caregiver import CaregiverLink, CaregiverLinkStatus
from app.models.user import User
from app.schemas.caregiver import CaredPersonRead, CaregiverInvitationRead, CaregiverRead
from app.services import notifications
from app.services.audit_service import record_audit
from app.services.notifications import ReminderMessage

RESOURCE_TYPE = "caregiver_link"
CARED_PEOPLE_PATH = "/personas-que-cuido"

SELF_INVITATION_DETAIL = "Ese es tu propio correo. Ingresá el de la persona que querés invitar."
ALREADY_PENDING_DETAIL = "Ya invitaste a ese correo y la invitación sigue pendiente."
ALREADY_ACCEPTED_DETAIL = "Esa persona ya aceptó tu invitación: ya está entre tus cuidadores."
INVITATION_NOT_FOUND_DETAIL = "No encontramos esa invitación."
CANNOT_CANCEL_ACCEPTED_DETAIL = (
    "Esa persona ya aceptó la invitación, así que no se puede cancelar."
)
ALREADY_ANSWERED_DETAIL = "Ya respondiste esta invitación."


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=INVITATION_NOT_FOUND_DETAIL)


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _one_line(text: str) -> str:
    """A name as one line: an email header cannot carry line breaks."""
    return " ".join(text.split())


def _caregiver_read(link: CaregiverLink, full_name: str | None) -> CaregiverRead:
    return CaregiverRead(
        id=link.id,
        status=CaregiverLinkStatus(link.status),
        email=link.invited_email,
        full_name=full_name,
        invited_at=link.invited_at,
        responded_at=link.responded_at,
    )


def _cared_person_read(link: CaregiverLink, patient: User) -> CaredPersonRead:
    return CaredPersonRead(
        id=link.id,
        status=CaregiverLinkStatus(link.status),
        full_name=patient.full_name,
        email=patient.email,
        invited_at=link.invited_at,
        responded_at=link.responded_at,
    )


def build_invitation_message(patient: User, invited_email: str) -> ReminderMessage:
    """The email of an invitation. It names who invites; it carries no health data."""
    name = _one_line(patient.full_name)
    return ReminderMessage(
        title=f"{name} te invitó a ser su cuidador en MediTrace",
        body=f"{name} te invitó a ser su cuidador.",
        path=CARED_PEOPLE_PATH,
        tag="meditrace-invitacion-cuidador",
        email_subject=f"{name} te invitó a ser su cuidador en MediTrace",
        email_paragraphs=(
            f"{name} ({patient.email}) te invitó a ser su cuidador en MediTrace, para "
            "acompañar el seguimiento de su tratamiento.",
            "La invitación no te da acceso a nada hasta que la aceptes. Para verla, "
            f"entrá a MediTrace con este correo ({invited_email}). Si todavía no tenés "
            "cuenta, creala con este mismo correo y después aceptá la invitación.",
        ),
        email_link_text="Ver la invitación",
        email_footer=(
            f"Recibís este correo porque {name} escribió tu dirección en MediTrace. "
            "Si no conocés a esa persona, ignoralo: sin tu aceptación no se comparte nada."
        ),
    )


async def _send_invitation_email(patient: User, invited_email: str) -> bool:
    if not get_settings().email_configured:
        return False
    return await notifications.send_email(
        invited_email, build_invitation_message(patient, invited_email)
    )


async def invite(db: AsyncSession, patient: User, email: str) -> CaregiverInvitationRead:
    """Invite ``email`` to be the caregiver of ``patient``.

    Inviting again an email that declined sends the invitation again.

    Raises:
        BusinessValidationError: 422 at ``email`` when it is the patient's own email.
        HTTPException: 409 when that email already has a pending or accepted invitation.
    """
    invited_email = _normalize_email(email)
    if invited_email == _normalize_email(patient.email):
        raise validation_error(("email",), SELF_INVITATION_DETAIL)

    link = await db.scalar(
        select(CaregiverLink)
        .where(
            CaregiverLink.patient_id == patient.id,
            CaregiverLink.invited_email == invited_email,
        )
        .with_for_update()
    )
    now = utc_now()
    if link is None:
        link = CaregiverLink(
            patient_id=patient.id,
            invited_email=invited_email,
            status=CaregiverLinkStatus.PENDING.value,
            invited_at=now,
        )
        db.add(link)
        try:
            await db.flush()
        except IntegrityError:
            # The same email invited twice at the same time: the other one won.
            await db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail=ALREADY_PENDING_DETAIL
            ) from None
    elif link.status == CaregiverLinkStatus.PENDING:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_PENDING_DETAIL)
    elif link.status == CaregiverLinkStatus.ACCEPTED:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_ACCEPTED_DETAIL)
    else:
        link.status = CaregiverLinkStatus.PENDING.value
        link.invited_at = now
        link.responded_at = None

    record_audit(
        db,
        AuditAction.CAREGIVER_INVITED,
        user_id=patient.id,
        resource_type=RESOURCE_TYPE,
        resource_id=link.id,
    )
    await db.commit()

    # After the commit: a slow or broken mail server must not undo the invitation.
    email_sent = await _send_invitation_email(patient, invited_email)
    return CaregiverInvitationRead(
        **_caregiver_read(link, None).model_dump(), email_sent=email_sent
    )


async def list_caregivers(db: AsyncSession, patient: User) -> list[CaregiverRead]:
    """«Mis cuidadores»: everyone the patient invited, newest first."""
    caregiver = aliased(User)
    rows = await db.execute(
        select(CaregiverLink, caregiver.full_name)
        .outerjoin(caregiver, caregiver.id == CaregiverLink.caregiver_id)
        .where(CaregiverLink.patient_id == patient.id)
        .order_by(CaregiverLink.invited_at.desc(), CaregiverLink.id.desc())
    )
    return [_caregiver_read(link, full_name) for link, full_name in rows]


async def cancel(db: AsyncSession, patient: User, link_id: int) -> None:
    """Cancel a pending invitation, or remove a declined one from the list.

    Raises:
        HTTPException: 404 when it does not exist or belongs to another account;
            409 when it was already accepted.
    """
    link = await db.scalar(
        select(CaregiverLink)
        .where(CaregiverLink.id == link_id, CaregiverLink.patient_id == patient.id)
        .with_for_update()
    )
    if link is None:
        raise _not_found()
    if link.status == CaregiverLinkStatus.ACCEPTED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=CANNOT_CANCEL_ACCEPTED_DETAIL
        )
    record_audit(
        db,
        AuditAction.CAREGIVER_INVITATION_CANCELLED,
        user_id=patient.id,
        resource_type=RESOURCE_TYPE,
        resource_id=link.id,
    )
    await db.delete(link)
    await db.commit()


async def list_cared_people(db: AsyncSession, user: User) -> list[CaredPersonRead]:
    """«Personas que cuido»: invitations waiting for an answer and accepted ones."""
    patient = aliased(User)
    rows = await db.execute(
        select(CaregiverLink, patient)
        .join(patient, patient.id == CaregiverLink.patient_id)
        .where(
            or_(
                and_(
                    CaregiverLink.caregiver_id == user.id,
                    CaregiverLink.status == CaregiverLinkStatus.ACCEPTED.value,
                ),
                and_(
                    CaregiverLink.invited_email == _normalize_email(user.email),
                    CaregiverLink.status == CaregiverLinkStatus.PENDING.value,
                ),
            )
        )
        .order_by(CaregiverLink.invited_at.desc(), CaregiverLink.id.desc())
    )
    return [_cared_person_read(link, person) for link, person in rows]


async def _received_invitation(
    db: AsyncSession, user: User, link_id: int
) -> tuple[CaregiverLink, User]:
    """The invitation ``link_id`` addressed to the email of ``user``, locked.

    Raises:
        HTTPException: 404 when it does not exist or is for another email (also
            after the patient cancelled it); 409 when it was already answered.
    """
    patient = aliased(User)
    row = (
        await db.execute(
            select(CaregiverLink, patient)
            .join(patient, patient.id == CaregiverLink.patient_id)
            .where(
                CaregiverLink.id == link_id,
                CaregiverLink.invited_email == _normalize_email(user.email),
            )
            .with_for_update(of=CaregiverLink)
        )
    ).first()
    if row is None:
        raise _not_found()
    link, inviter = row
    if link.status != CaregiverLinkStatus.PENDING:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_ANSWERED_DETAIL)
    return link, inviter


async def accept(db: AsyncSession, user: User, link_id: int) -> CaredPersonRead:
    """Accept an invitation: ``user`` becomes a caregiver of whoever invited them.

    The event goes to both accounts' activity: the patient can see that someone
    now has a link to their data.
    """
    link, patient = await _received_invitation(db, user, link_id)
    link.status = CaregiverLinkStatus.ACCEPTED.value
    link.caregiver_id = user.id
    link.responded_at = utc_now()
    record_audit(
        db,
        AuditAction.CAREGIVER_INVITATION_ACCEPTED,
        user_id=user.id,
        resource_type=RESOURCE_TYPE,
        resource_id=link.id,
    )
    record_audit(
        db,
        AuditAction.CAREGIVER_ADDED,
        user_id=link.patient_id,
        resource_type=RESOURCE_TYPE,
        resource_id=link.id,
    )
    await db.commit()
    return _cared_person_read(link, patient)


async def decline(db: AsyncSession, user: User, link_id: int) -> None:
    """Decline an invitation. The patient sees it as not accepted and may invite again."""
    link, _ = await _received_invitation(db, user, link_id)
    link.status = CaregiverLinkStatus.DECLINED.value
    link.responded_at = utc_now()
    record_audit(
        db,
        AuditAction.CAREGIVER_INVITATION_DECLINED,
        user_id=user.id,
        resource_type=RESOURCE_TYPE,
        resource_id=link.id,
    )
    await db.commit()
