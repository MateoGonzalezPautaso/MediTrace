"""Dose reminders (HU11).

When a dose is due the person gets a browser notification on every browser where
they allowed it and, if they turned it on, an email. The reminder names the
medication and the quantity and links to that dose in the agenda. It never
registers anything: the dose stays "no registrada" until the person says what
happened (HU12–HU14).

A dose is reminded at its time or, while it is postponed (HU13), at the time it
was postponed to; postponing it again gives another reminder. A dose taken or
skipped is not reminded any more.

The scheduler (``app.tasks.scheduler``) calls ``dispatch_due_reminders`` every few
seconds. Doses due at the same instant for one account go in a single reminder.
Each (dose, instant) is claimed with a ``dose_reminders`` row before sending, so it
is reminded at most once even with two processes running the scheduler. A
reminder more than ``REMINDER_GRACE_MINUTES`` late is skipped: after a long outage
a burst of stale reminders would only confuse.

Accounts without a standing consent get no reminders: revoking the consent stops
every use of the health data, the alerts included.
"""

import asyncio
import secrets
import uuid
from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, delete, false, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_refresh_token as hash_token
from app.core.timezone import account_zone, as_utc, local_today, utc_now
from app.models.audit import AuditAction
from app.models.caregiver import CaregiverLink, CaregiverLinkStatus
from app.models.dose import Dose, DoseStatus
from app.models.medication import Medication
from app.models.reminder import DoseReminder, PushSubscription, ReminderPreference
from app.models.treatment import Treatment
from app.models.user import User
from app.schemas.reminder import (
    NextReminderDose,
    NextReminderRead,
    PushSubscriptionCreate,
    ReminderChannelsRead,
    ReminderEmailConfirmRead,
    ReminderSettingsRead,
    ReminderSettingsUpdate,
    ReminderTestRead,
)
from app.services import dose_service, notifications
from app.services.audit_service import record_audit
from app.services.consent_service import get_consent_status
from app.services.notifications import PushOutcome, PushTarget, ReminderMessage

# The agenda panel looks this far ahead for the next reminder.
NEXT_REMINDER_DAYS = 7
# Doses handled per scheduler run; the rest wait for the next one.
DISPATCH_BATCH = 500
# Browsers one account can have subscribed. Subscribing one more forgets the oldest,
# so nobody gets stuck, and no account can multiply the work of every run.
MAX_PUSH_SUBSCRIPTIONS = 10
# Notifications and emails sent at the same time. One slow push service or mail
# server only holds up its own sends, never the reminders of the other accounts.
MAX_CONCURRENT_SENDS = 20

NO_CHANNELS_DETAIL = (
    "Activá las notificaciones del navegador o el correo para recibir un recordatorio de prueba."
)
PUSH_UNAVAILABLE_DETAIL = "Las notificaciones del navegador no están disponibles en este servidor."
EMAIL_UNAVAILABLE_DETAIL = "El envío de correos no está disponible en este servidor."

# Statuses that still get reminders: the dose was not registered, or was postponed.
REMINDED_STATUSES = (DoseStatus.NOT_REGISTERED, DoseStatus.POSTPONED)
# When to remind a dose: ``postponed_until`` is only set while it is postponed.
REMIND_AT = func.coalesce(Dose.postponed_until, Dose.scheduled_at)
# The account turned the email reminders on and confirmed the mailbox.
EMAIL_REMINDERS_ON = and_(
    ReminderPreference.email_enabled.is_(True),
    func.lower(ReminderPreference.email) == func.lower(ReminderPreference.verified_email),
)

# The confirmation link of the reminder mailbox: a page of the app that sends the
# code to ``POST /reminders/email/confirm``.
CONFIRM_EMAIL_PATH = "/confirmar-correo"
EMAIL_TOKEN_TTL = timedelta(hours=24)
INVALID_EMAIL_TOKEN_DETAIL = (
    "El enlace para confirmar el correo no es válido o ya venció. Pedí uno nuevo desde "
    "Configuración y privacidad."
)
NOTHING_TO_CONFIRM_DETAIL = "No hay ningún correo de recordatorios pendiente de confirmar."

EMAIL_FOOTER = (
    "Recibís este correo porque activaste los recordatorios por correo en MediTrace. "
    "Podés desactivarlos en Configuración y privacidad."
)


@dataclass(frozen=True)
class DueDose:
    """A dose to remind, read into plain values so it outlives a rollback."""

    dose_id: int
    user_id: uuid.UUID
    scheduled_at: datetime
    remind_at: datetime
    medication_name: str
    presentation: str
    quantity: Decimal


@dataclass(frozen=True)
class Recipient:
    """Where the reminders of one account go."""

    subscriptions: tuple[PushTarget, ...]
    email: str | None
    timezone: str


def format_quantity(quantity: Decimal) -> str:
    """``Decimal("0.500")`` → ``"0,5"``, as the agenda shows it."""
    text = format(quantity.normalize(), "f")
    return text.replace(".", ",")


def _channels() -> ReminderChannelsRead:
    settings = get_settings()
    return ReminderChannelsRead(
        push_available=settings.push_configured,
        push_public_key=settings.vapid_public_key if settings.push_configured else None,
        email_available=settings.email_configured,
    )


async def _preference(db: AsyncSession, user_id: uuid.UUID) -> ReminderPreference | None:
    return await db.get(ReminderPreference, user_id)


async def _count_subscriptions(db: AsyncSession, user_id: uuid.UUID) -> int:
    statement = (
        select(func.count())
        .select_from(PushSubscription)
        .where(PushSubscription.user_id == user_id)
    )
    return await db.scalar(statement) or 0


def _same_mailbox(first: str | None, second: str | None) -> bool:
    return first is not None and second is not None and first.lower() == second.lower()


def email_confirmed(preference: ReminderPreference | None) -> bool:
    """The reminder mailbox is the one whose owner opened the confirmation link."""
    return preference is not None and _same_mailbox(preference.email, preference.verified_email)


def _emails_reminders(preference: ReminderPreference | None) -> bool:
    return bool(preference and preference.email_enabled and email_confirmed(preference))


async def read_settings(db: AsyncSession, user: User) -> ReminderSettingsRead:
    preference = await _preference(db, user.id)
    return ReminderSettingsRead(
        email_enabled=preference.email_enabled if preference else False,
        email=(preference.email if preference and preference.email else user.email),
        email_verified=email_confirmed(preference),
        push_subscriptions=await _count_subscriptions(db, user.id),
        channels=_channels(),
    )


def build_confirmation_message(token: str) -> ReminderMessage:
    """The email that confirms the reminder mailbox. It carries no health data."""
    return ReminderMessage(
        title="Confirmá tu correo para los recordatorios",
        body="Confirmá tu correo para recibir los recordatorios de MediTrace.",
        path=f"{CONFIRM_EMAIL_PATH}?token={token}",
        tag="meditrace-confirmar-correo",
        email_subject="Confirmá tu correo para los recordatorios de MediTrace",
        email_paragraphs=(
            "Pediste recibir en este correo los recordatorios de tus tomas de MediTrace.",
            "Para empezar a recibirlos, confirmá que este correo es tuyo con el botón de "
            "abajo. El enlace vence en 24 horas.",
        ),
        email_link_text="Confirmar el correo",
        email_footer=(
            "Si no lo pediste vos, ignorá este mensaje: sin la confirmación no te vamos a "
            "mandar nada."
        ),
    )


async def _send_confirmation(
    db: AsyncSession,
    user: User,
    preference: ReminderPreference,
    before_sending: Callable[[], None] | None,
) -> None:
    """Issue a new confirmation link for the mailbox and email it.

    ``before_sending`` runs first and may refuse (the rate limit of the endpoint),
    so nothing is saved or sent when it raises. A new link replaces the previous.
    """
    if before_sending is not None:
        before_sending()
    token = secrets.token_urlsafe(32)
    preference.email_token_hash = hash_token(token)
    preference.email_token_expires_at = utc_now() + EMAIL_TOKEN_TTL
    record_audit(db, AuditAction.REMINDER_EMAIL_CONFIRMATION_SENT, user_id=user.id)
    address = preference.email
    await db.commit()
    if address is not None:
        await notifications.send_email(address, build_confirmation_message(token))


async def update_settings(
    db: AsyncSession,
    user: User,
    data: ReminderSettingsUpdate,
    before_sending: Callable[[], None] | None = None,
) -> ReminderSettingsRead:
    """Save whether the account wants email reminders and where.

    A mailbox that is not confirmed yet gets a confirmation link, and no reminder
    goes there until the person opens it. Turning the email on again with a link
    still valid does not send another one (``resend_confirmation`` does).

    Raises:
        HTTPException: 409 when turning the email on and this server cannot send it.
    """
    if data.email_enabled and not get_settings().email_configured:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=EMAIL_UNAVAILABLE_DETAIL)
    preference = await _preference(db, user.id)
    if preference is None:
        preference = ReminderPreference(user_id=user.id)
        db.add(preference)
    previous = preference.email
    preference.email_enabled = data.email_enabled
    if data.email is not None:
        preference.email = str(data.email)
    link_alive = (
        preference.email_token_hash is not None
        and preference.email_token_expires_at is not None
        and as_utc(preference.email_token_expires_at) > utc_now()
        and _same_mailbox(previous, preference.email)
    )
    record_audit(db, AuditAction.REMINDER_SETTINGS_UPDATED, user_id=user.id)
    if preference.email_enabled and not email_confirmed(preference) and not link_alive:
        await _send_confirmation(db, user, preference, before_sending)
    else:
        await db.commit()
    return await read_settings(db, user)


async def resend_confirmation(
    db: AsyncSession, user: User, before_sending: Callable[[], None] | None = None
) -> ReminderSettingsRead:
    """Send a new confirmation link for the mailbox of the email reminders.

    Raises:
        HTTPException: 409 when the email reminders are off or already confirmed, or
            this server cannot send email.
    """
    if not get_settings().email_configured:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=EMAIL_UNAVAILABLE_DETAIL)
    preference = await _preference(db, user.id)
    if preference is None or not preference.email_enabled or email_confirmed(preference):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NOTHING_TO_CONFIRM_DETAIL)
    await _send_confirmation(db, user, preference, before_sending)
    return await read_settings(db, user)


async def confirm_email(db: AsyncSession, token: str) -> ReminderEmailConfirmRead:
    """Confirm the reminder mailbox whose link carries ``token``.

    It needs no session: the link may be opened on another device. The code is
    single use and only its hash is stored.

    Raises:
        HTTPException: 400 when the code is unknown, used or expired.
    """
    preference = await db.scalar(
        select(ReminderPreference).where(ReminderPreference.email_token_hash == hash_token(token))
    )
    if (
        preference is None
        or preference.email is None
        or preference.email_token_expires_at is None
        or as_utc(preference.email_token_expires_at) <= utc_now()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=INVALID_EMAIL_TOKEN_DETAIL
        )
    preference.verified_email = preference.email
    preference.email_token_hash = None
    preference.email_token_expires_at = None
    record_audit(db, AuditAction.REMINDER_EMAIL_CONFIRMED, user_id=preference.user_id)
    email = preference.email
    await db.commit()
    return ReminderEmailConfirmRead(email=email)


async def add_push_subscription(
    db: AsyncSession, user: User, data: PushSubscriptionCreate
) -> ReminderSettingsRead:
    """Remember a browser where the person allowed notifications.

    The same browser may have been subscribed by another account that used it
    before: the subscription now belongs to whoever is signed in.

    Raises:
        HTTPException: 409 when this server has no Web Push keys.
    """
    if not get_settings().push_configured:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=PUSH_UNAVAILABLE_DETAIL)
    subscription = await db.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == data.endpoint)
    )
    if subscription is None:
        subscription = PushSubscription(endpoint=data.endpoint)
        db.add(subscription)
    subscription.user_id = user.id
    subscription.p256dh = data.keys.p256dh
    subscription.auth = data.keys.auth
    await db.flush()
    await _forget_oldest_subscriptions(db, user.id, keep=subscription.id)
    record_audit(
        db,
        AuditAction.PUSH_SUBSCRIPTION_ADDED,
        user_id=user.id,
        resource_type="push_subscription",
        resource_id=subscription.id,
    )
    await db.commit()
    return await read_settings(db, user)


async def _forget_oldest_subscriptions(
    db: AsyncSession, user_id: uuid.UUID, keep: int
) -> None:
    """Keep at most ``MAX_PUSH_SUBSCRIPTIONS`` browsers: the newest ones and ``keep``."""
    newest = (
        select(PushSubscription.id)
        .where(PushSubscription.user_id == user_id, PushSubscription.id != keep)
        .order_by(PushSubscription.created_at.desc(), PushSubscription.id.desc())
        .limit(MAX_PUSH_SUBSCRIPTIONS - 1)
    )
    await db.execute(
        delete(PushSubscription).where(
            PushSubscription.user_id == user_id,
            PushSubscription.id != keep,
            PushSubscription.id.not_in(newest.scalar_subquery()),
        )
    )


async def remove_push_subscription(db: AsyncSession, user: User, endpoint: str) -> None:
    """Forget one browser of the account. Nothing happens if it is not there."""
    subscription = await db.scalar(
        select(PushSubscription).where(
            PushSubscription.endpoint == endpoint, PushSubscription.user_id == user.id
        )
    )
    if subscription is None:
        return
    record_audit(
        db,
        AuditAction.PUSH_SUBSCRIPTION_REMOVED,
        user_id=user.id,
        resource_type="push_subscription",
        resource_id=subscription.id,
    )
    await db.delete(subscription)
    await db.commit()


def dose_path(dose_id: int, day: date) -> str:
    """The agenda on the day of the dose, with that dose in focus."""
    return f"/agenda?fecha={day.isoformat()}&toma={dose_id}"


def build_dose_message(doses: list[DueDose], zone: ZoneInfo) -> ReminderMessage:
    """The reminder of the doses of one account due at the same instant.

    The browser notification only says there is a dose and when; the email names
    the medication and the quantity. A postponed dose is named by its own time,
    which is not the time of the reminder, so each line says it was postponed.
    """
    first = doses[0]
    scheduled = as_utc(first.scheduled_at).astimezone(zone)

    def clock(instant: datetime) -> str:
        return as_utc(instant).astimezone(zone).strftime("%H:%M")

    def line(dose: DueDose) -> str:
        text = (
            f"{dose.medication_name} · {dose.presentation}. "
            f"Cantidad: {format_quantity(dose.quantity)}."
        )
        if dose.remind_at != dose.scheduled_at:
            text += f" Pospusiste la toma de las {clock(dose.scheduled_at)}."
        return text

    lines = [line(dose) for dose in doses]
    single = len(doses) == 1
    postponed = any(dose.remind_at != dose.scheduled_at for dose in doses)
    if single and postponed:
        title = f"Te recordamos tu toma pospuesta de las {clock(first.scheduled_at)}"
        subject = f"Recordatorio de tu toma pospuesta de las {clock(first.scheduled_at)}"
        intro = "Pospusiste esta toma y ahora te la recordamos:"
    elif postponed:
        title = "Es hora de tus tomas"
        subject = "Recordatorio de tus tomas"
        intro = "Según los horarios que cargaste y las tomas que pospusiste, ahora corresponde:"
    else:
        when = clock(first.remind_at)
        title = (
            f"Es hora de tu toma de las {when}" if single else f"Es hora de tus tomas de las {when}"
        )
        subject = (
            f"Recordatorio de tu toma de las {when}"
            if single
            else f"Recordatorio de tus tomas de las {when}"
        )
        intro = f"Según los horarios que cargaste, a las {when} corresponde:"
    # The notification shows on the lock screen, where anyone nearby can read it: it
    # names no medication. The email, which the person turned on knowing it names
    # the medication, keeps the details.
    if single and postponed:
        body = "Pospusiste esta toma. Abrí tu agenda para ver qué te toca y registrarla."
    elif single:
        body = "Abrí tu agenda para ver qué te toca y registrar la toma."
    else:
        body = "Abrí tu agenda para ver qué te toca y registrar las tomas."
    return ReminderMessage(
        title=title,
        body=body,
        path=dose_path(first.dose_id, scheduled.date()),
        tag=f"meditrace-toma-{first.dose_id}",
        email_subject=subject,
        email_paragraphs=(
            intro,
            *lines,
            "Este aviso no registra la toma. Cuando tomés el medicamento, o si no lo tomás, "
            "registralo en tu agenda.",
        ),
        email_link_text="Ver la toma en tu agenda" if single else "Ver las tomas en tu agenda",
        email_footer=EMAIL_FOOTER,
    )


def build_test_message() -> ReminderMessage:
    return ReminderMessage(
        title="Recordatorio de prueba",
        body=(
            "Así vas a recibir los recordatorios de tus tomas. "
            "Este aviso no corresponde a ninguna toma."
        ),
        path="/agenda",
        tag="meditrace-prueba",
        email_subject="Recordatorio de prueba de MediTrace",
        email_paragraphs=(
            "Así vas a recibir los recordatorios de tus tomas.",
            "Este aviso es una prueba: no corresponde a ninguna toma ni registra nada.",
        ),
        email_link_text="Abrir tu agenda",
        email_footer=EMAIL_FOOTER,
    )


@dataclass
class Delivery:
    """What happened with one reminder: browsers reached, email, browsers gone."""

    push_delivered: int = 0
    email_delivered: bool = False
    gone: tuple[int, ...] = ()


async def deliver(
    recipient: Recipient, message: ReminderMessage, limit: asyncio.Semaphore
) -> Delivery:
    """Send to every browser and the email at once. Touches no database session.

    Every send waits for a slot of ``limit``, shared by the whole run, so a run
    never opens more than ``MAX_CONCURRENT_SENDS`` connections.
    """
    settings = get_settings()

    async def push(target: PushTarget) -> PushOutcome:
        async with limit:
            return await notifications.send_push(target, message)

    async def email(address: str) -> bool:
        async with limit:
            return await notifications.send_email(address, message)

    targets = recipient.subscriptions if settings.push_configured else ()
    push_tasks = [push(target) for target in targets]
    email_task = (
        [email(recipient.email)] if settings.email_configured and recipient.email else []
    )
    results = await asyncio.gather(*push_tasks, *email_task)
    outcomes = results[: len(push_tasks)]
    return Delivery(
        push_delivered=sum(outcome == PushOutcome.DELIVERED for outcome in outcomes),
        email_delivered=bool(email_task) and bool(results[-1]),
        gone=tuple(
            target.id
            for target, outcome in zip(targets, outcomes, strict=True)
            if outcome == PushOutcome.GONE
        ),
    )


async def forget_gone(db: AsyncSession, deliveries: Iterable[Delivery]) -> None:
    """Delete the browsers whose push service said they no longer exist."""
    gone = [subscription for delivery in deliveries for subscription in delivery.gone]
    if gone:
        await db.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))


async def recipient_of(db: AsyncSession, user: User) -> Recipient:
    preference = await _preference(db, user.id)
    rows = await db.execute(
        select(
            PushSubscription.id,
            PushSubscription.endpoint,
            PushSubscription.p256dh,
            PushSubscription.auth,
        ).where(PushSubscription.user_id == user.id)
    )
    subscriptions = tuple(PushTarget(*row) for row in rows)
    email = preference.email if _emails_reminders(preference) else None
    return Recipient(subscriptions=subscriptions, email=email, timezone=user.timezone)


async def send_test(db: AsyncSession, user: User) -> ReminderTestRead:
    """Send a reminder that is not about any dose, to check the channels.

    Raises:
        HTTPException: 409 when the account has no channel turned on.
    """
    recipient = await recipient_of(db, user)
    settings = get_settings()
    has_push = settings.push_configured and bool(recipient.subscriptions)
    has_email = settings.email_configured and recipient.email is not None
    if not (has_push or has_email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=NO_CHANNELS_DETAIL)
    delivery = await deliver(
        recipient, build_test_message(), asyncio.Semaphore(MAX_CONCURRENT_SENDS)
    )
    await forget_gone(db, [delivery])
    await db.commit()
    return ReminderTestRead(
        push_delivered=delivery.push_delivered, email_delivered=delivery.email_delivered
    )


async def next_reminder(db: AsyncSession, user: User) -> NextReminderRead:
    """The next reminder of the account within a week: its dose and when it is sent."""
    zone = account_zone(user.timezone)
    now = utc_now()
    await dose_service.extend_doses(db, user, local_today(zone, now) + timedelta(days=1))
    row = (
        await db.execute(
            select(Dose, Treatment, Medication)
            .join(Treatment, Dose.treatment_id == Treatment.id)
            .join(Medication, dose_service.DOSE_MEDICATION_ID == Medication.id)
            .outerjoin(
                DoseReminder,
                (DoseReminder.dose_id == Dose.id) & (DoseReminder.remind_at == REMIND_AT),
            )
            .where(
                Dose.user_id == user.id,
                Dose.status.in_(REMINDED_STATUSES),
                Dose.scheduled_at.is_not(None),
                REMIND_AT > now,
                REMIND_AT <= now + timedelta(days=NEXT_REMINDER_DAYS),
                DoseReminder.id.is_(None),
            )
            .order_by(REMIND_AT, Medication.name, Dose.id)
            .limit(1)
        )
    ).first()
    preference = await _preference(db, user.id)
    email_enabled = _emails_reminders(preference)
    subscriptions = await _count_subscriptions(db, user.id)
    if row is None:
        return NextReminderRead(push_subscriptions=subscriptions, email_enabled=email_enabled)
    dose, treatment, medication = row
    scheduled_at = as_utc(dose.scheduled_at)
    remind_at = as_utc(dose.postponed_until) if dose.postponed_until else scheduled_at
    local = remind_at.astimezone(zone)
    return NextReminderRead(
        dose=NextReminderDose(
            id=dose.id,
            scheduled_at=scheduled_at,
            local_time=scheduled_at.astimezone(zone).strftime("%H:%M"),
            remind_at=remind_at,
            remind_time=local.strftime("%H:%M"),
            postponed=dose.postponed_until is not None,
            medication_name=medication.name,
            presentation=medication.presentation,
            quantity=dose.quantity if dose.quantity is not None else treatment.quantity,
        ),
        date=local.date(),
        push_subscriptions=subscriptions,
        email_enabled=email_enabled,
    )


def _has_channel() -> ColumnElement[bool]:
    """The account has a channel this server can send to.

    Filtering in the query keeps the batch for the accounts that get reminders:
    the doses of the accounts without any (most of them, since every channel is
    opt-in) would otherwise fill it on every run.
    """
    settings = get_settings()
    channels: list[ColumnElement[bool]] = []
    if settings.push_configured:
        channels.append(
            select(PushSubscription.id).where(PushSubscription.user_id == User.id).exists()
        )
    if settings.email_configured:
        channels.append(
            select(ReminderPreference.user_id)
            .where(ReminderPreference.user_id == User.id, EMAIL_REMINDERS_ON)
            .exists()
        )
    return or_(*channels) if channels else false()


async def _due_doses(db: AsyncSession, now: datetime) -> list[DueDose]:
    grace = timedelta(minutes=get_settings().reminder_grace_minutes)
    rows = await db.execute(
        select(
            Dose.id,
            Dose.user_id,
            Dose.scheduled_at,
            REMIND_AT,
            Medication.name,
            Medication.presentation,
            dose_service.DOSE_QUANTITY,
        )
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .join(Medication, dose_service.DOSE_MEDICATION_ID == Medication.id)
        .join(User, Dose.user_id == User.id)
        .outerjoin(
            DoseReminder,
            (DoseReminder.dose_id == Dose.id) & (DoseReminder.remind_at == REMIND_AT),
        )
        .where(
            Dose.status.in_(REMINDED_STATUSES),
            Dose.scheduled_at.is_not(None),
            REMIND_AT <= now,
            REMIND_AT > now - grace,
            DoseReminder.id.is_(None),
            User.is_active.is_(True),
            _has_channel(),
        )
        .order_by(REMIND_AT, Medication.name, Dose.id)
        .limit(DISPATCH_BATCH)
    )
    return [DueDose(*row) for row in rows]


async def has_standing_consent(db: AsyncSession, user_id: uuid.UUID) -> bool:
    consent = await get_consent_status(db, user_id)
    return consent.granted and consent.is_current_version


async def _claim(
    db: AsyncSession, doses: list[DueDose], now: datetime
) -> list[DoseReminder] | None:
    """Mark the doses as reminded. ``None`` when another run got there first."""
    claims = [
        DoseReminder(dose_id=dose.dose_id, remind_at=dose.remind_at, sent_at=now)
        for dose in doses
    ]
    db.add_all(claims)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return None
    return claims


async def dispatch_due_reminders(db: AsyncSession, now: datetime | None = None) -> int:
    """Send the reminders of the doses that are due. Returns how many doses.

    First every reminder is claimed in the database, then all of them are sent at
    once (``MAX_CONCURRENT_SENDS`` at a time), then the results are saved. So a
    browser or mail server that is slow to answer delays only its own reminder.

    The doses of an account that gets no reminders right now (it has no standing
    consent) are claimed without sending, so they do not come back on every run.
    """
    now = now or utc_now()
    groups: dict[tuple[uuid.UUID, datetime], list[DueDose]] = defaultdict(list)
    for dose in await _due_doses(db, now):
        groups[(dose.user_id, as_utc(dose.remind_at))].append(dose)

    recipients: dict[uuid.UUID, Recipient | None] = {}
    pending: list[tuple[list[DoseReminder], Recipient, ReminderMessage]] = []
    reminded = 0
    for (user_id, _instant), doses in groups.items():
        if user_id not in recipients:
            recipients[user_id] = await _load_recipient(db, user_id)
        recipient = recipients[user_id]
        claims = await _claim(db, doses, now)
        if claims is None or recipient is None:
            continue
        message = build_dose_message(doses, account_zone(recipient.timezone))
        pending.append((claims, recipient, message))
        reminded += len(doses)

    limit = asyncio.Semaphore(MAX_CONCURRENT_SENDS)
    deliveries = await asyncio.gather(
        *(deliver(recipient, message, limit) for _claims, recipient, message in pending)
    )
    for (claims, _recipient, _message), delivery in zip(pending, deliveries, strict=True):
        for claim in claims:
            claim.push_delivered = delivery.push_delivered
            claim.email_delivered = delivery.email_delivered
    await forget_gone(db, deliveries)
    await db.commit()
    return reminded


async def _load_recipient(db: AsyncSession, user_id: uuid.UUID) -> Recipient | None:
    """Where to send, or ``None`` when the account gets no reminders right now."""
    user = await db.get(User, user_id)
    if user is None or not await has_standing_consent(db, user_id):
        return None
    recipient = await recipient_of(db, user)
    settings = get_settings()
    has_push = settings.push_configured and bool(recipient.subscriptions)
    has_email = settings.email_configured and recipient.email is not None
    return recipient if has_push or has_email else None


async def extend_reminded_accounts(db: AsyncSession, now: datetime | None = None) -> int:
    """Generate the coming doses of every account that gets reminders or alerts.

    Doses are otherwise generated when the agenda is read, so a person relying on
    the reminders without opening the app would run out of them after the
    generation window, and their caregivers would stop getting alerts (HU24).
    Returns how many accounts were checked.
    """
    now = now or utc_now()
    user_ids = list(
        await db.scalars(
            select(User.id)
            .where(
                User.is_active.is_(True),
                or_(
                    select(PushSubscription.id)
                    .where(PushSubscription.user_id == User.id)
                    .exists(),
                    select(ReminderPreference.user_id)
                    .where(ReminderPreference.user_id == User.id, EMAIL_REMINDERS_ON)
                    .exists(),
                    select(CaregiverLink.id)
                    .where(
                        CaregiverLink.patient_id == User.id,
                        CaregiverLink.status == CaregiverLinkStatus.ACCEPTED.value,
                        CaregiverLink.share_dose_alerts.is_(True),
                    )
                    .exists(),
                ),
            )
        )
    )
    for user_id in user_ids:
        user = await db.get(User, user_id)
        if user is None:
            continue
        zone = account_zone(user.timezone)
        await dose_service.extend_doses(db, user, local_today(zone, now) + timedelta(days=2))
    return len(user_ids)
