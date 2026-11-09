"""Caregivers: invitations (HU21) and what each caregiver can see (HU22).

The patient invites an email address. The response is the same whether that
email has an account or not, so inviting cannot be used to find out who uses
MediTrace. The invited person sees the invitation in «Personas que cuido» when
they sign in with that email, and gets an email with a link when the server can
send mail. Only the account with the invited email can accept it, and only
with the code of the invitation link: account emails are not verified, so the
code is what shows that whoever accepts got the link.

Accepting links the two accounts. The patient chooses which categories the
caregiver sees (``CaregiverPermission``) when inviting and changes them at any
time. They are read on every access, so a change applies from the next one, and
the server only reads the categories that are shared.
"""

import secrets
import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime, time, timedelta
from typing import Any
from urllib.parse import quote
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.errors import CodedHTTPException, validation_error
from app.core.config import get_settings
from app.core.security import hash_refresh_token as hash_code
from app.core.timezone import account_zone, as_utc, local_today, utc_now
from app.models.audit import AuditAction
from app.models.caregiver import CaregiverLink, CaregiverLinkStatus, CaregiverPermission
from app.models.dose import Dose, DoseStatus, SkipReason
from app.models.medication import Medication
from app.models.treatment import Treatment, active_treatment_clause
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.caregiver import (
    CaredPersonOverview,
    CaredPersonRead,
    CaregiverInvitationRead,
    CaregiverPermissions,
    CaregiverRead,
    SharedDose,
    SharedStock,
    SharedTreatment,
)
from app.schemas.dose import SKIP_REASON_LABELS, STATUS_LABELS
from app.services import caregiver_alert_service, dose_service, notifications
from app.services.audit_service import record_audit
from app.services.consent_service import get_consent_status
from app.services.dose_service import DOSE_MEDICATION_ID, AgendaDose
from app.services.notifications import ReminderMessage

RESOURCE_TYPE = "caregiver_link"
# The link of the invitation email. The page signs out an account with another
# email and opens the login with the invited one.
INVITATION_PATH = "/invitacion-cuidador"

SELF_INVITATION_DETAIL = "Ese es tu propio correo. Ingresá el de la persona que querés invitar."
ALREADY_PENDING_DETAIL = "Ya invitaste a ese correo y la invitación sigue pendiente."
ALREADY_ACCEPTED_DETAIL = "Esa persona ya aceptó tu invitación: ya está entre tus cuidadores."
INVITATION_NOT_FOUND_DETAIL = "No encontramos esa invitación."
CANNOT_CANCEL_ACCEPTED_DETAIL = (
    "Esa persona ya aceptó la invitación, así que no se puede cancelar."
)
ALREADY_ANSWERED_DETAIL = "Ya respondiste esta invitación."
INVALID_CODE_CODE = "invitation_code_invalid"
INVALID_CODE_DETAIL = (
    "Para aceptar la invitación, abrí el enlace del último correo de invitación o el "
    "que te pasó la persona que te invitó."
)
DECLINED_PERMISSIONS_DETAIL = (
    "Esa persona no aceptó la invitación. Invitala de nuevo para elegir qué puede ver."
)
REVOKED_PERMISSIONS_DETAIL = (
    "Revocaste ese acceso. Volvé a invitar a la persona para compartir información."
)
NOT_ACCEPTED_DETAIL = "Solo podés revocar el acceso de un cuidador que aceptó la invitación."
# Same code as the other writes that need a consent (app/api/deps.py).
CONSENT_REQUIRED_CODE = "consent_required"
SHARE_MORE_CONSENT_DETAIL = (
    "Para compartir más información con un cuidador necesitás aceptar las condiciones "
    "de privacidad vigentes. Dejar de compartir sí podés en cualquier momento."
)
CARED_PERSON_NOT_FOUND_DETAIL = "No encontramos a esa persona entre las que cuidás."

# What the caregiver sees of the doses (HU22).
UPCOMING_DOSES_DAYS = 7
SKIPPED_DOSES_DAYS = 30
MAX_SHARED_DOSES = 50
MAX_SHARED_MEDICATIONS = 100
PENDING_STATUSES = (DoseStatus.NOT_REGISTERED.value, DoseStatus.POSTPONED.value)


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
        revoked_at=as_utc(link.revoked_at) if link.revoked_at else None,
        permissions=CaregiverPermissions.of(link),
    )


def _apply_permissions(link: CaregiverLink, permissions: CaregiverPermissions) -> bool:
    """Store ``permissions`` on ``link``. Returns whether anything changed."""
    changed = False
    for permission in CaregiverPermission:
        value = getattr(permissions, permission.value)
        if link.shares(permission) != value:
            link.set_share(permission, value)
            changed = True
    return changed


def _cared_person_read(link: CaregiverLink, patient: User) -> CaredPersonRead:
    return CaredPersonRead(
        id=link.id,
        status=CaregiverLinkStatus(link.status),
        full_name=patient.full_name,
        email=patient.email,
        invited_at=link.invited_at,
        responded_at=link.responded_at,
        permissions=CaregiverPermissions.of(link),
    )


def invitation_path(link_id: int, code: str, invited_email: str) -> str:
    """The path of the invitation link, with its code.

    Everything goes after "#": the browser never sends it to a server, so neither
    the code nor the email end up in an access log.
    """
    return (
        f"{INVITATION_PATH}#invitacion={link_id}&codigo={quote(code, safe='')}"
        f"&correo={quote(invited_email, safe='@')}"
    )


INVITATION_SUBJECT = "Te invitaron a ser cuidador en MediTrace"


def build_invitation_message(patient: User, invited_email: str, path: str) -> ReminderMessage:
    """The email of an invitation. It names who invites; it carries no health data.

    The name is whatever the patient wrote in their account, and it goes to any
    address: it never goes in the subject or the notification, which the reader
    sees before opening anything, only in the body, quoted and said to be theirs.
    """
    name = _one_line(patient.full_name)
    return ReminderMessage(
        title=INVITATION_SUBJECT,
        body="Abrí MediTrace para ver quién te invitó.",
        path=path,
        tag="meditrace-invitacion-cuidador",
        email_subject=INVITATION_SUBJECT,
        email_paragraphs=(
            f"La cuenta «{name}» ({patient.email}) te invitó a ser su cuidador en "
            "MediTrace, para acompañar el seguimiento de su tratamiento. El nombre y el "
            "correo los escribió esa persona al crear su cuenta.",
            "La invitación no te da acceso a nada hasta que la aceptes. Para aceptarla, "
            "abrí el enlace de este correo y entrá a MediTrace con esta dirección "
            f"({invited_email}). Si todavía no tenés cuenta, creala con esta misma "
            "dirección. El enlace es personal: no lo reenvíes.",
        ),
        email_link_text="Ver la invitación",
        email_footer=(
            "Recibís este correo porque alguien escribió tu dirección en MediTrace. Si no "
            "conocés a esa persona, ignoralo: sin tu aceptación no se comparte nada. "
            "MediTrace nunca te pide contraseñas, datos bancarios ni llamadas por correo."
        ),
    )


async def _send_invitation_email(patient: User, invited_email: str, path: str) -> bool:
    if not get_settings().email_configured:
        return False
    return await notifications.send_email(
        invited_email, build_invitation_message(patient, invited_email, path)
    )


async def invite(
    db: AsyncSession,
    patient: User,
    email: str,
    permissions: CaregiverPermissions | None = None,
) -> CaregiverInvitationRead:
    """Invite ``email`` to be the caregiver of ``patient``, sharing ``permissions``.

    Inviting again an email that declined sends the invitation again, with the
    categories chosen this time and a new link: the old one stops working.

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
        link.caregiver_id = None
        link.revoked_at = None
        link.generation += 1
    _apply_permissions(link, permissions or CaregiverPermissions())
    code = secrets.token_urlsafe(32)
    link.invitation_code_hash = hash_code(code)

    record_audit(
        db,
        AuditAction.CAREGIVER_INVITED,
        user_id=patient.id,
        resource_type=RESOURCE_TYPE,
        resource_id=link.id,
    )
    await db.commit()

    # After the commit: a slow or broken mail server must not undo the invitation.
    path = invitation_path(link.id, code, invited_email)
    email_sent = await _send_invitation_email(patient, invited_email, path)
    return CaregiverInvitationRead(
        **_caregiver_read(link, None).model_dump(),
        email_sent=email_sent,
        invitation_link=notifications.app_link(path),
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
    if link.status not in (CaregiverLinkStatus.PENDING, CaregiverLinkStatus.DECLINED):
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


async def revoke(db: AsyncSession, patient: User, link_id: int) -> CaregiverRead:
    """Revoke one accepted grant atomically, also with no standing consent.

    The dispatcher holds a conflicting row lock through delivery. Once this
    transaction commits, no later delivery can start for this grant.
    """
    caregiver = aliased(User)
    row = (await db.execute(
        select(CaregiverLink, caregiver.full_name)
        .outerjoin(caregiver, caregiver.id == CaregiverLink.caregiver_id)
        .where(CaregiverLink.id == link_id, CaregiverLink.patient_id == patient.id)
        .with_for_update(of=CaregiverLink)
        .execution_options(populate_existing=True)
    )).first()
    if row is None:
        raise _not_found()
    link, full_name = row
    if link.status == CaregiverLinkStatus.REVOKED:
        result = _caregiver_read(link, full_name)
        await db.commit()
        return result
    if link.status != CaregiverLinkStatus.ACCEPTED:
        raise HTTPException(status_code=409, detail=NOT_ACCEPTED_DETAIL)
    link.status = CaregiverLinkStatus.REVOKED.value
    link.revoked_at = utc_now()
    _apply_permissions(link, CaregiverPermissions())
    record_audit(
        db, AuditAction.CAREGIVER_ACCESS_REVOKED, user_id=patient.id,
        resource_type=RESOURCE_TYPE, resource_id=link.id,
    )
    await db.commit()
    return _caregiver_read(link, full_name)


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


async def accept(db: AsyncSession, user: User, link_id: int, code: str) -> CaredPersonRead:
    """Accept an invitation: ``user`` becomes a caregiver of whoever invited them.

    ``code`` is the one of the invitation link. The email of an account is not
    verified, so without it anyone who signs up first with the invited email could
    take the patient's data. The event goes to both accounts' activity: the
    patient can see that someone now has a link to their data.

    Raises:
        CodedHTTPException: 403 (``invitation_code_invalid``) when the code is not
            the one of the current link.
    """
    link, patient = await _received_invitation(db, user, link_id)
    if link.invitation_code_hash is None or not secrets.compare_digest(
        link.invitation_code_hash, hash_code(code)
    ):
        raise CodedHTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=INVALID_CODE_DETAIL,
            code=INVALID_CODE_CODE,
        )
    link.invitation_code_hash = None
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
    link.invitation_code_hash = None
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


async def update_permissions(
    db: AsyncSession, patient: User, link_id: int, permissions: CaregiverPermissions
) -> CaregiverRead:
    """Change what a caregiver of ``patient`` can see (HU22).

    Works on a pending invitation too: it is what they will see if they accept.
    Sharing less is always possible; sharing more needs a current consent, like
    every other choice to process health data.

    Raises:
        HTTPException: 404 when it does not exist or belongs to another account;
            409 when the person declined the invitation.
        CodedHTTPException: 403 ``consent_required`` when a category is added
            without a current consent.
    """
    caregiver = aliased(User)
    row = (
        await db.execute(
            select(CaregiverLink, caregiver.full_name)
            .outerjoin(caregiver, caregiver.id == CaregiverLink.caregiver_id)
            .where(CaregiverLink.id == link_id, CaregiverLink.patient_id == patient.id)
            .with_for_update(of=CaregiverLink)
            .execution_options(populate_existing=True)
        )
    ).first()
    if row is None:
        raise _not_found()
    link, full_name = row
    if link.status == CaregiverLinkStatus.REVOKED:
        raise HTTPException(status_code=409, detail=REVOKED_PERMISSIONS_DETAIL)
    if link.status == CaregiverLinkStatus.DECLINED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=DECLINED_PERMISSIONS_DETAIL
        )

    shares_more = any(
        getattr(permissions, permission.value) and not link.shares(permission)
        for permission in CaregiverPermission
    )
    if shares_more:
        consent = await get_consent_status(db, patient.id)
        if not (consent.granted and consent.is_current_version):
            raise CodedHTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=SHARE_MORE_CONSENT_DETAIL,
                code=CONSENT_REQUIRED_CODE,
            )

    if _apply_permissions(link, permissions):
        record_audit(
            db,
            AuditAction.CAREGIVER_PERMISSIONS_UPDATED,
            user_id=patient.id,
            resource_type=RESOURCE_TYPE,
            resource_id=link.id,
        )
    await db.commit()
    return _caregiver_read(link, full_name)


def _local(instant: datetime, zone: ZoneInfo) -> datetime:
    return as_utc(instant).astimezone(zone)


def _shared_dose(item: AgendaDose, zone: ZoneInfo) -> SharedDose:
    dose = item.dose
    assert dose.scheduled_at is not None  # Only scheduled doses are shared.
    local = _local(dose.scheduled_at, zone)
    status_ = DoseStatus(dose.status)
    return SharedDose(
        scheduled_at=as_utc(dose.scheduled_at),
        local_date=local.date(),
        local_time=local.strftime("%H:%M"),
        medication_name=item.medication.name,
        presentation=item.medication.presentation,
        quantity=item.quantity,
        status=status_,
        status_label=STATUS_LABELS[status_],
        remind_at=as_utc(dose.postponed_until) if dose.postponed_until is not None else None,
        # The reason, never the free text of «Otro»: it may say more than the person
        # meant to share.
        skip_reason_label=(
            SKIP_REASON_LABELS[SkipReason(dose.skip_reason)] if dose.skip_reason else None
        ),
    )


async def _shared_treatments(
    db: AsyncSession, patient_id: uuid.UUID, zone: ZoneInfo, now: datetime
) -> list[SharedTreatment]:
    rows = (
        await db.execute(
            select(Treatment, Medication)
            .join(Medication, Medication.id == Treatment.medication_id)
            .where(
                Treatment.user_id == patient_id,
                active_treatment_clause(local_today(zone, now)),
            )
            .order_by(Medication.name, Treatment.id)
        )
    ).all()
    times_of: defaultdict[int, list[time]] = defaultdict(list)
    if rows:
        schedule = await db.execute(
            select(TreatmentSchedule.treatment_id, TreatmentSchedule.time_of_day)
            .where(TreatmentSchedule.treatment_id.in_([treatment.id for treatment, _ in rows]))
            .order_by(TreatmentSchedule.time_of_day)
        )
        for treatment_id, time_of_day in schedule:
            times_of[treatment_id].append(time_of_day)
    return [
        SharedTreatment(
            medication_name=medication.name,
            presentation=medication.presentation,
            quantity=treatment.quantity,
            schedule_type=treatment.schedule_type,
            frequency_hours=treatment.frequency_hours,
            times=[value.strftime("%H:%M") for value in times_of[treatment.id]],
            start_date=treatment.start_date,
            end_date=treatment.end_date,
            is_continuous=treatment.is_continuous,
        )
        for treatment, medication in rows
    ]


async def _shared_stock(db: AsyncSession, patient_id: uuid.UUID) -> list[SharedStock]:
    """Stock of every medication still in the person's catalog (HU18), by name."""
    medications = await db.scalars(
        select(Medication)
        .where(Medication.user_id == patient_id, Medication.deleted_at.is_(None))
        .order_by(Medication.name, Medication.id)
        .limit(MAX_SHARED_MEDICATIONS)
    )
    return [
        SharedStock(
            medication_name=medication.name,
            presentation=medication.presentation,
            stock_quantity=medication.stock_quantity,
            stock_updated_at=(
                as_utc(medication.stock_updated_at) if medication.stock_updated_at else None
            ),
        )
        for medication in medications
    ]


async def _dose_rows(
    db: AsyncSession,
    *conditions: ColumnElement[bool],
    order_by: Sequence[ColumnElement[Any]],
) -> list[AgendaDose]:
    rows = await db.execute(
        select(Dose, Treatment, Medication)
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .join(Medication, DOSE_MEDICATION_ID == Medication.id)
        .where(Dose.scheduled_at.is_not(None), *conditions)
        .order_by(*order_by)
        .limit(MAX_SHARED_DOSES)
    )
    return [AgendaDose(dose, treatment, medication) for dose, treatment, medication in rows]


async def _upcoming_doses(
    db: AsyncSession, patient_id: uuid.UUID, zone: ZoneInfo, now: datetime
) -> list[SharedDose]:
    until = now + timedelta(days=UPCOMING_DOSES_DAYS)
    # Same as the reminders: a postponed dose is due again at its new time.
    due_at = func.coalesce(Dose.postponed_until, Dose.scheduled_at)
    items = await _dose_rows(
        db,
        Dose.user_id == patient_id,
        Dose.status.in_(PENDING_STATUSES),
        due_at >= now,
        due_at < until,
        order_by=(due_at, Medication.name, Dose.id),
    )
    return [_shared_dose(item, zone) for item in items]


async def _skipped_doses(
    db: AsyncSession, patient_id: uuid.UUID, zone: ZoneInfo, now: datetime
) -> list[SharedDose]:
    items = await _dose_rows(
        db,
        Dose.user_id == patient_id,
        Dose.status == DoseStatus.SKIPPED.value,
        Dose.scheduled_at >= now - timedelta(days=SKIPPED_DOSES_DAYS),
        order_by=(Dose.scheduled_at.desc(), Dose.id.desc()),
    )
    return [_shared_dose(item, zone) for item in items]


async def cared_person_overview(
    db: AsyncSession, caregiver: User, link_id: int
) -> CaredPersonOverview:
    """What ``caregiver`` can see now of a person who accepted them (HU22).

    Only the categories the person shares are read, and nothing at all while the
    person has no current consent: sharing with a caregiver is one of the uses
    of their data that the consent covers. Each look is recorded in the person's
    activity, so they can see when a caregiver checked their information.

    Raises:
        HTTPException: 404 when the link does not exist, is not accepted, or is
            not this caregiver's (the same answer, so nothing is revealed).
    """
    patient_alias = aliased(User)
    row = (
        await db.execute(
            select(CaregiverLink, patient_alias)
            .join(patient_alias, patient_alias.id == CaregiverLink.patient_id)
            .where(
                CaregiverLink.id == link_id,
                CaregiverLink.caregiver_id == caregiver.id,
                CaregiverLink.status == CaregiverLinkStatus.ACCEPTED.value,
            )
            .execution_options(populate_existing=True)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=CARED_PERSON_NOT_FOUND_DETAIL
        )
    link, patient = row
    # Plain values: extending the doses may roll back, which expires both rows.
    patient_id = patient.id
    permissions = CaregiverPermissions.of(link)
    zone = account_zone(patient.timezone)
    now = utc_now()
    consent = await get_consent_status(db, patient.id)
    overview = CaredPersonOverview(
        id=link.id,
        full_name=patient.full_name,
        email=patient.email,
        permissions=permissions,
        timezone=zone.key,
        today=local_today(zone, now),
        sharing_paused=not (consent.granted and consent.is_current_version),
    )
    if overview.sharing_paused:
        return overview

    if permissions.upcoming_doses:
        # A person who did not open the app for a while still has their next doses.
        # This may commit, so it runs before reading anything else.
        await dose_service.extend_doses(
            db, patient, local_today(zone, now + timedelta(days=UPCOMING_DOSES_DAYS))
        )
    if permissions.active_treatments:
        overview.active_treatments = await _shared_treatments(db, patient_id, zone, now)
    if permissions.upcoming_doses:
        overview.upcoming_doses = await _upcoming_doses(db, patient_id, zone, now)
    if permissions.skipped_doses:
        overview.skipped_doses = await _skipped_doses(db, patient_id, zone, now)
    if permissions.stock:
        overview.stock = await _shared_stock(db, patient_id)
    if permissions.dose_alerts:
        overview.dose_alerts = await caregiver_alert_service.recent_alerts(
            db, overview.id, zone, now
        )

    shown = (
        overview.active_treatments,
        overview.upcoming_doses,
        overview.skipped_doses,
        overview.stock,
        overview.dose_alerts,
    )
    if any(section is not None for section in shown):
        record_audit(
            db,
            AuditAction.CAREGIVER_DATA_VIEWED,
            user_id=patient_id,
            resource_type=RESOURCE_TYPE,
            resource_id=overview.id,
        )
        await db.commit()
    return overview
