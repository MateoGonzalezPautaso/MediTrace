"""Alerts to the caregiver about unregistered doses (HU24).

When a dose of a person stays unregistered ``CAREGIVER_ALERT_AFTER_MINUTES`` after
it was due, every caregiver the person shares the alerts with
(``CaregiverPermission.DOSE_ALERTS``) gets an alert on the browsers and the email
where they get their own reminders (HU11). A postponed dose (HU13) is due at the
time it was postponed to.

The alert says which dose it is and when the person's MediTrace last reached the
server. It never says the person skipped the dose: only that it is not
registered, which is all the server knows. The caregiver also sees each alert in
«Lo que te comparte» with the current status of the dose, so a dose registered
afterwards shows as such.

The scheduler (``app.tasks.scheduler``) calls ``dispatch_caregiver_alerts`` every
few seconds. Like the reminders, each alert is claimed with a ``caregiver_alerts``
row before sending, so it goes out once even with several processes. Nothing is
sent, or even claimed, while the person has no standing consent: sharing with a
caregiver is one of the uses of their data that the consent covers.
"""

import asyncio
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncSession
from sqlalchemy.orm import aliased

from app.core.config import get_settings
from app.core.timezone import account_zone, as_utc
from app.models.audit import AuditAction
from app.models.caregiver import CaregiverAlert, CaregiverLink, CaregiverLinkStatus
from app.models.dose import Dose, DoseStatus
from app.models.medication import Medication
from app.models.refresh_token import RefreshToken
from app.models.treatment import Treatment
from app.models.user import User
from app.schemas.caregiver import CaregiverAlertRead
from app.schemas.dose import STATUS_LABELS
from app.services import dose_service, reminder_service
from app.services.audit_service import record_audit
from app.services.notifications import ReminderMessage
from app.services.reminder_service import (
    MAX_CONCURRENT_SENDS,
    REMIND_AT,
    REMINDED_STATUSES,
    Delivery,
    Recipient,
    format_quantity,
)

RESOURCE_TYPE = "caregiver_link"
CARED_PEOPLE_PATH = "/personas-que-cuido"
# Alerts handled per scheduler run; the rest wait for the next one.
DISPATCH_BATCH = 500
# «Lo que te comparte» lists the alerts of the last week.
RECENT_ALERTS_DAYS = 7
MAX_RECENT_ALERTS = 50


@dataclass(frozen=True)
class DueAlert:
    """A dose to alert one caregiver about, as plain values (they outlive a rollback)."""

    link_id: int
    patient_id: uuid.UUID
    caregiver_id: uuid.UUID
    patient_name: str
    patient_timezone: str
    dose_id: int
    scheduled_at: datetime
    due_at: datetime
    medication_name: str
    presentation: str
    quantity: Decimal
    generation: int = 1


def _one_line(text: str) -> str:
    """A name as one line: an email header cannot carry line breaks."""
    return " ".join(text.split())


def cared_person_path(link_id: int) -> str:
    return f"{CARED_PEOPLE_PATH}/{link_id}"


def _when(instant: datetime, zone: ZoneInfo) -> str:
    """``12/10 a las 21:30`` in the person's time zone."""
    local = as_utc(instant).astimezone(zone)
    return f"{local:%d/%m} a las {local:%H:%M}"


def build_alert_message(
    alerts: list[DueAlert], last_sync_at: datetime | None
) -> ReminderMessage:
    """The alert about the doses of one person due at the same instant.

    The browser notification shows on the lock screen, so it names the person and
    the time but no medication. Neither says the person skipped the dose.
    """
    first = alerts[0]
    zone = account_zone(first.patient_timezone)
    name = _one_line(first.patient_name)
    clock = as_utc(first.scheduled_at).astimezone(zone).strftime("%H:%M")
    single = len(alerts) == 1

    def line(alert: DueAlert) -> str:
        text = (
            f"{alert.medication_name} · {alert.presentation}. "
            f"Cantidad: {format_quantity(alert.quantity)}. "
            f"Horario: {_when(alert.scheduled_at, zone)}."
        )
        if alert.due_at != alert.scheduled_at:
            text += f" La había pospuesto para las {_when(alert.due_at, zone)}."
        return text

    if last_sync_at is None:
        sync = (
            f"No tenemos registro de que el MediTrace de {name} se haya conectado en "
            "los últimos días."
        )
    else:
        sync = f"Última sincronización del MediTrace de {name}: {_when(last_sync_at, zone)}."
    if single:
        title = f"{name}: una toma sigue sin registrar"
        subject = f"Una toma de {name} sigue sin registrar"
        intro = f"Esta toma de {name} todavía no figura como registrada en MediTrace:"
        body = f"La toma de las {clock} todavía no figura como registrada."
    else:
        title = f"{name}: hay tomas sin registrar"
        subject = f"Hay tomas de {name} sin registrar"
        intro = f"Estas tomas de {name} todavía no figuran como registradas en MediTrace:"
        body = f"Las tomas de las {clock} todavía no figuran como registradas."
    return ReminderMessage(
        title=title,
        body=f"{body} Abrí MediTrace para ver el detalle.",
        path=cared_person_path(first.link_id),
        tag=f"meditrace-alerta-{first.link_id}-{first.dose_id}",
        email_subject=subject,
        email_paragraphs=(
            intro,
            *(line(alert) for alert in alerts),
            sync,
            # Unregistered is all the server knows: it may have been taken and not
            # registered yet.
            f"Que no esté registrada no significa que {name} no la haya tomado: puede "
            "haberla tomado sin registrarla todavía. Si querés saber cómo está, "
            "comunicate con esa persona.",
        ),
        email_link_text=f"Ver lo que te comparte {name}",
        email_footer=(
            f"Recibís este correo porque {name} te eligió como cuidador y compartió con "
            "vos las alertas de tomas sin registrar. Te llega al correo de tus "
            "recordatorios, que podés desactivar en Configuración y privacidad."
        ),
    )


async def last_sync(db: AsyncSession, user_id: uuid.UUID) -> datetime | None:
    """The last time the MediTrace of ``user_id`` reached the server.

    The app renews its session every few minutes while it is open, so the newest
    refresh token says when it was last connected. Expired ones are purged after
    a few days, so an old answer is ``None``.
    """
    newest = await db.scalar(
        select(func.max(RefreshToken.created_at)).where(RefreshToken.user_id == user_id)
    )
    return as_utc(newest) if newest is not None else None


async def _due_alerts(db: AsyncSession, now: datetime) -> list[DueAlert]:
    settings = get_settings()
    after = timedelta(minutes=settings.caregiver_alert_after_minutes)
    grace = timedelta(minutes=settings.caregiver_alert_grace_minutes)
    patient = aliased(User)
    caregiver = aliased(User)
    rows = await db.execute(
        select(
            CaregiverLink.id,
            CaregiverLink.patient_id,
            caregiver.id,
            patient.full_name,
            patient.timezone,
            Dose.id,
            Dose.scheduled_at,
            REMIND_AT,
            Medication.name,
            Medication.presentation,
            dose_service.DOSE_QUANTITY,
            CaregiverLink.generation,
        )
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .join(Medication, dose_service.DOSE_MEDICATION_ID == Medication.id)
        .join(patient, Dose.user_id == patient.id)
        .join(CaregiverLink, CaregiverLink.patient_id == patient.id)
        .join(caregiver, CaregiverLink.caregiver_id == caregiver.id)
        .outerjoin(
            CaregiverAlert,
            (CaregiverAlert.link_id == CaregiverLink.id)
            & (CaregiverAlert.generation == CaregiverLink.generation)
            & (CaregiverAlert.dose_id == Dose.id)
            & (CaregiverAlert.due_at == REMIND_AT),
        )
        .where(
            CaregiverLink.status == CaregiverLinkStatus.ACCEPTED.value,
            CaregiverLink.share_dose_alerts.is_(True),
            # Reaccepting never sends catch-up alerts from the former grant.
            or_(CaregiverLink.generation == 1, REMIND_AT >= CaregiverLink.responded_at),
            Dose.status.in_(REMINDED_STATUSES),
            Dose.scheduled_at.is_not(None),
            REMIND_AT <= now - after,
            REMIND_AT > now - after - grace,
            CaregiverAlert.id.is_(None),
            patient.is_active.is_(True),
            caregiver.is_active.is_(True),
        )
        .order_by(REMIND_AT, CaregiverLink.id, Medication.name, Dose.id)
        .limit(DISPATCH_BATCH)
    )
    return [DueAlert(*row) for row in rows]


async def _claim(
    db: AsyncSession, alerts: list[DueAlert], now: datetime, last_sync_at: datetime | None
) -> list[CaregiverAlert] | None:
    """Mark the alerts as sent, with their audit event. ``None`` when another run won."""
    claims = [
        CaregiverAlert(
            link_id=alert.link_id,
            generation=alert.generation,
            dose_id=alert.dose_id,
            due_at=alert.due_at,
            sent_at=now,
            last_sync_at=last_sync_at,
        )
        for alert in alerts
    ]
    db.add_all(claims)
    # The person can see in their activity that a caregiver was told.
    record_audit(
        db,
        AuditAction.CAREGIVER_ALERT_SENT,
        user_id=alerts[0].patient_id,
        resource_type=RESOURCE_TYPE,
        resource_id=alerts[0].link_id,
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return None
    return claims


async def _caregiver_recipient(db: AsyncSession, caregiver_id: uuid.UUID) -> Recipient | None:
    """Where the caregiver gets their own reminders, or ``None`` with no channel."""
    caregiver = await db.get(User, caregiver_id)
    if caregiver is None:
        return None
    recipient = await reminder_service.recipient_of(db, caregiver)
    if not recipient.subscriptions and recipient.email is None:
        return None
    return recipient


async def dispatch_caregiver_alerts(db: AsyncSession, now: datetime) -> int:
    """Send the alerts that are due. Returns how many doses were alerted.

    An alert is claimed (and shown in «Lo que te comparte») even when the
    caregiver has no channel turned on; it is just not sent anywhere.
    """
    groups: dict[tuple[int, datetime], list[DueAlert]] = defaultdict(list)
    for alert in await _due_alerts(db, now):
        groups[(alert.link_id, as_utc(alert.due_at))].append(alert)

    alerted = 0
    limit = asyncio.Semaphore(MAX_CONCURRENT_SENDS)
    for alerts in groups.values():
        first = alerts[0]
        # A separate transaction keeps this lock through the claim's commit and
        # the bounded external delivery. NO KEY UPDATE permits the claim's FK
        # key-share lock, while conflicting with revocation/permission changes.
        # Database locks coordinate every worker, not just this Python process.
        bind = db.bind.engine if isinstance(db.bind, AsyncConnection) else db.bind
        async with AsyncSession(bind=bind, expire_on_commit=False) as guard:
            async with guard.begin():
                link = await guard.scalar(
                    select(CaregiverLink).where(CaregiverLink.id == first.link_id)
                    .with_for_update(key_share=True)
                    .execution_options(populate_existing=True)
                )
                if (
                    link is None or link.status != CaregiverLinkStatus.ACCEPTED
                    or not link.share_dose_alerts or link.generation != first.generation
                    or link.caregiver_id != first.caregiver_id
                ):
                    continue
                if not await reminder_service.has_standing_consent(db, first.patient_id):
                    continue
                recipient = await _caregiver_recipient(db, first.caregiver_id)
                last_sync_at = await last_sync(db, first.patient_id)
                claims = await _claim(db, alerts, now, last_sync_at)
                if claims is None:
                    continue
                alerted += len(alerts)
                if recipient is not None:
                    delivery: Delivery = await reminder_service.deliver(
                        recipient, build_alert_message(alerts, last_sync_at), limit
                    )
                    for claim in claims:
                        claim.push_delivered = delivery.push_delivered
                        claim.email_delivered = delivery.email_delivered
                    await reminder_service.forget_gone(db, [delivery])
                    await db.commit()
    return alerted


async def recent_alerts(
    db: AsyncSession, link_id: int, zone: ZoneInfo, now: datetime
) -> list[CaregiverAlertRead]:
    """The alerts of one caregiver about one person in the last week, newest first.

    Each one carries the current status of the dose, not the one it had then.
    """
    rows = await db.execute(
        select(CaregiverAlert, Dose, Treatment, Medication)
        .join(Dose, CaregiverAlert.dose_id == Dose.id)
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .join(Medication, dose_service.DOSE_MEDICATION_ID == Medication.id)
        .join(CaregiverLink, CaregiverLink.id == CaregiverAlert.link_id)
        .where(
            CaregiverAlert.link_id == link_id,
            CaregiverLink.status == CaregiverLinkStatus.ACCEPTED.value,
            CaregiverLink.share_dose_alerts.is_(True),
            CaregiverAlert.generation == CaregiverLink.generation,
            CaregiverAlert.sent_at >= now - timedelta(days=RECENT_ALERTS_DAYS),
        )
        .order_by(CaregiverAlert.sent_at.desc(), CaregiverAlert.id.desc())
        .limit(MAX_RECENT_ALERTS)
    )
    alerts = []
    for alert, dose, treatment, medication in rows:
        assert dose.scheduled_at is not None  # Only scheduled doses are alerted.
        scheduled = as_utc(dose.scheduled_at).astimezone(zone)
        due = as_utc(alert.due_at)
        status = DoseStatus(dose.status)
        alerts.append(
            CaregiverAlertRead(
                id=alert.id,
                alerted_at=as_utc(alert.sent_at),
                scheduled_at=as_utc(dose.scheduled_at),
                local_date=scheduled.date(),
                local_time=scheduled.strftime("%H:%M"),
                postponed_to=(
                    due.astimezone(zone).strftime("%H:%M")
                    if due != as_utc(dose.scheduled_at)
                    else None
                ),
                medication_name=medication.name,
                presentation=medication.presentation,
                quantity=dose.quantity if dose.quantity is not None else treatment.quantity,
                status=status,
                status_label=STATUS_LABELS[status],
                registered_at=as_utc(dose.registered_at) if dose.registered_at else None,
                last_sync_at=as_utc(alert.last_sync_at) if alert.last_sync_at else None,
            )
        )
    return alerts
