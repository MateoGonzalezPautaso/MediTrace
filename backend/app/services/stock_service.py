"""Low-stock alerts (HU20).

The person sets a threshold in remaining doses on a medication. The doses the stock
covers are ``stock_quantity // quantity of a dose``. When there are as many as the
threshold or fewer, one alert opens for that medication; it closes by itself when
the stock is back above the threshold (or the threshold is removed, or no
treatment uses the medication any more).

If several active treatments use the same medication, the largest dose quantity
is used, so the alert errs on the early side. Without an active treatment there is
no dose to divide by and no alert.

``sync_medication`` opens/closes the alert inside the caller's transaction (when
the person changes the stock or the threshold). ``sync_all`` does the same for
every account from the scheduler. ``dispatch_pending_alerts`` sends each new alert
once, claimed in the database before sending, like the dose reminders. An alert
never buys anything and never changes the stock.
"""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any, cast

from sqlalchemy import select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import account_today, utc_now
from app.models.medication import Medication
from app.models.stock_alert import StockAlert
from app.models.treatment import Treatment
from app.models.user import User
from app.schemas.stock_alert import StockAlertRead
from app.services import reminder_service
from app.services.notifications import ReminderMessage

# Alerts sent per scheduler run; the rest wait for the next one.
DISPATCH_BATCH = 200
# Where the notification and the email take the person: «Stock y reposición»,
# the frontend route with the alerts and the quantity of each medication.
STOCK_PATH = "/stock"


@dataclass(frozen=True)
class StockStatus:
    remaining_doses: int
    threshold_doses: int

    @property
    def is_low(self) -> bool:
        return self.remaining_doses <= self.threshold_doses


@dataclass(frozen=True)
class PendingAlert:
    """An alert to send, read into plain values."""

    id: int
    user_id: uuid.UUID
    medication_id: int
    medication_name: str
    presentation: str
    remaining_doses: int
    threshold_doses: int


def doses_remaining(stock: Decimal, dose_quantity: Decimal) -> int:
    """Whole doses the stock covers, rounded down."""
    return int(stock // dose_quantity)


async def _current_status(
    db: AsyncSession, rows: list[tuple[Medication, date]]
) -> dict[int, StockStatus]:
    """Status of each medication that has stock, threshold and an active treatment.

    ``rows`` pairs each medication with today's date in its account's time zone.
    """
    if not rows:
        return {}
    today = {medication.id: day for medication, day in rows}
    treatments = await db.scalars(select(Treatment).where(Treatment.medication_id.in_(today)))
    largest: dict[int, Decimal] = {}
    for treatment in treatments:
        if treatment.is_active_on(today[treatment.medication_id]):
            largest[treatment.medication_id] = max(
                treatment.quantity, largest.get(treatment.medication_id, Decimal(0))
            )
    statuses: dict[int, StockStatus] = {}
    for medication, _day in rows:
        quantity = largest.get(medication.id)
        if (
            medication.stock_quantity is None
            or medication.low_stock_threshold is None
            or quantity is None
        ):
            continue
        statuses[medication.id] = StockStatus(
            remaining_doses=doses_remaining(medication.stock_quantity, quantity),
            threshold_doses=medication.low_stock_threshold,
        )
    return statuses


async def _open_alert(
    db: AsyncSession, user_id: uuid.UUID, medication_id: int, status: StockStatus
) -> None:
    alert = StockAlert(
        user_id=user_id,
        medication_id=medication_id,
        remaining_doses=status.remaining_doses,
        threshold_doses=status.threshold_doses,
    )
    try:
        # Savepoint: losing the race for the unique open alert must not undo the
        # caller's transaction.
        async with db.begin_nested():
            db.add(alert)
            await db.flush()
    except IntegrityError:
        pass  # another check opened it first


async def _apply(
    db: AsyncSession,
    user_id: uuid.UUID,
    medication_id: int,
    status: StockStatus | None,
    open_alert: StockAlert | None,
) -> None:
    is_low = status is not None and status.is_low
    if open_alert is None:
        if status is not None and is_low:
            await _open_alert(db, user_id, medication_id, status)
    elif status is not None and is_low:
        open_alert.remaining_doses = status.remaining_doses
        open_alert.threshold_doses = status.threshold_doses
    else:
        open_alert.resolved_at = utc_now()


async def sync_medication(db: AsyncSession, user: User, medication: Medication) -> None:
    """Open or close the alert of one medication. The caller commits."""
    statuses = await _current_status(db, [(medication, account_today(user.timezone))])
    open_alert = await db.scalar(
        select(StockAlert).where(
            StockAlert.medication_id == medication.id, StockAlert.resolved_at.is_(None)
        )
    )
    await _apply(db, user.id, medication.id, statuses.get(medication.id), open_alert)


async def sync_all(db: AsyncSession) -> None:
    """Open or close the alerts of every account (treatments end, medications are deleted)."""
    rows = (
        await db.execute(
            select(Medication, User.timezone)
            .join(User, Medication.user_id == User.id)
            .where(
                Medication.deleted_at.is_(None),
                Medication.low_stock_threshold.is_not(None),
                Medication.stock_quantity.is_not(None),
                User.is_active.is_(True),
            )
        )
    ).all()
    pairs = [(medication, account_today(zone)) for medication, zone in rows]
    statuses = await _current_status(db, pairs)
    owners = {medication.id: medication.user_id for medication, _day in pairs}
    open_alerts = {
        alert.medication_id: alert
        for alert in await db.scalars(select(StockAlert).where(StockAlert.resolved_at.is_(None)))
    }
    for medication_id, status in statuses.items():
        await _apply (
            db, owners[medication_id], medication_id, status, open_alerts.pop(medication_id, None)
        )
    # What is left no longer qualifies at all: threshold removed, medication deleted...
    for alert in open_alerts.values():
        alert.resolved_at = utc_now()
    await db.commit()


async def list_open_alerts(db: AsyncSession, user: User) -> list[StockAlertRead]:
    rows = await db.execute(
        select(StockAlert, Medication.name, Medication.presentation)
        .join(Medication, Medication.id == StockAlert.medication_id)
        .where(
            StockAlert.user_id == user.id,
            StockAlert.resolved_at.is_(None),
            Medication.deleted_at.is_(None),
        )
        .order_by(StockAlert.created_at.desc(), StockAlert.id.desc())
    )
    return [
        StockAlertRead(
            id=alert.id,
            medication_id=alert.medication_id,
            medication_name=name,
            presentation=presentation,
            remaining_doses=alert.remaining_doses,
            threshold_doses=alert.threshold_doses,
            created_at=alert.created_at,
        )
        for alert, name, presentation in rows
    ]


def _doses_text(count: int) -> str:
    if count == 0:
        return "no te alcanza para ninguna toma"
    if count == 1:
        return "te alcanza para 1 toma"
    return f"te alcanza para {count} tomas"


def build_alert_message(alert: PendingAlert) -> ReminderMessage:
    """The alert for every channel.

    The browser notification shows on the lock screen, so (like the dose
    reminders) it names no medication. The email, which the person turned on
    knowing it names the medication, does.
    """
    return ReminderMessage(
        title="Se te está acabando un medicamento",
        body="Abrí MediTrace para ver cuál es y reponerlo a tiempo.",
        path=STOCK_PATH,
        tag=f"meditrace-stock-{alert.medication_id}",
        email_subject="Se te está acabando un medicamento",
        email_paragraphs=(
            f"{alert.medication_name} · {alert.presentation}: con el stock que cargaste "
            f"{_doses_text(alert.remaining_doses)}. Tu umbral de aviso es de "
            f"{alert.threshold_doses} tomas.",
            "Este aviso no compra nada ni cambia tu stock: la reposición la gestionás vos.",
        ),
        email_link_text="Ver stock y reposición",
        email_footer=reminder_service.EMAIL_FOOTER,
    )


async def dispatch_pending_alerts(db: AsyncSession, now=None) -> int:  # type: ignore[no-untyped-def]
    """Send each open alert that was not sent yet. Returns how many were sent."""
    now = now or utc_now()
    rows = (
        await db.execute(
            select(
                StockAlert.id,
                StockAlert.user_id,
                StockAlert.medication_id,
                Medication.name,
                Medication.presentation,
                StockAlert.remaining_doses,
                StockAlert.threshold_doses,
            )
            .join(Medication, Medication.id == StockAlert.medication_id)
            .where(StockAlert.resolved_at.is_(None), StockAlert.sent_at.is_(None))
            .order_by(StockAlert.id)
            .limit(DISPATCH_BATCH)
        )
    ).all()

    recipients: dict[uuid.UUID, Any] = {}
    to_send: list[tuple[PendingAlert, Any, ReminderMessage]] = []
    for row in rows:
        alert = PendingAlert(*row)
        # Claim first: whoever flips sent_at owns the alert (two processes, two runs).
        claim = await db.execute(
            update(StockAlert)
            .where(
                StockAlert.id == alert.id,
                StockAlert.sent_at.is_(None),
                StockAlert.resolved_at.is_(None),
            )
            .values(sent_at=now)
        )
        await db.commit()
        if cast("CursorResult[Any]", claim).rowcount != 1:
            continue
        if alert.user_id not in recipients:
            recipients[alert.user_id] = await reminder_service._load_recipient(db, alert.user_id)
        recipient = recipients[alert.user_id]
        if recipient is None:  # no consent or no channel: claimed, nothing sent
            continue
        to_send.append((alert, recipient, build_alert_message(alert)))

    limit = asyncio.Semaphore(reminder_service.MAX_CONCURRENT_SENDS)
    deliveries = await asyncio.gather(
        *(reminder_service.deliver
          (recipient, message, limit) for _a, recipient, message in to_send)
    )
    for (alert, _recipient, _message), delivery in zip(to_send, deliveries, strict=True):
        await db.execute(
            update(StockAlert)
            .where(StockAlert.id == alert.id)
            .values(
                push_delivered=delivery.push_delivered, email_delivered=delivery.email_delivered
            )
        )
    await reminder_service.forget_gone(db, deliveries)
    await db.commit()
    return len(to_send)
