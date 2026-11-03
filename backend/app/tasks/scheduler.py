"""Background jobs of the API process (APScheduler).

* Every ``REMINDER_CHECK_SECONDS``: send the reminders of the doses that are due
  (HU11), including postponed doses at their new time (HU13).
* Every hour: generate the coming doses of the accounts that get reminders, so
  they keep arriving for someone who does not open the app.

The jobs run inside the API process, started and stopped by its lifespan
(``app.main``). Running several processes is safe: each dose is claimed in the
database before its reminder goes out. Planned: HU20 and HU24 (stock and caregiver alerts).
"""

import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal
from app.services import reminder_service, stock_service

logger = logging.getLogger(__name__)

EXTEND_DOSES_EVERY_MINUTES = 60
SYNC_STOCK_EVERY_MINUTES = 15


async def send_due_reminders() -> None:
    async with AsyncSessionLocal() as db:
        try:
            await reminder_service.dispatch_due_reminders(db)
        except Exception:
            # Logged without the payload: the rows carry health data.
            logger.exception("The reminder run failed; the next run tries again.")
            await db.rollback()


async def extend_reminded_doses() -> None:
    async with AsyncSessionLocal() as db:
        try:
            await reminder_service.extend_reminded_accounts(db)
        except Exception:
            logger.exception("Generating the coming doses failed; the next run tries again.")
            await db.rollback()

async def sync_low_stock() -> None:
    async with AsyncSessionLocal() as db:
        try:
            await stock_service.sync_all(db)
        except Exception:
            logger.exception("The low-stock check failed; the next run tries again.")
            await db.rollback()


async def send_stock_alerts() -> None:
    async with AsyncSessionLocal() as db:
        try:
            await stock_service.dispatch_pending_alerts(db)
        except Exception:
            logger.exception("Sending the stock alerts failed; the next run tries again.")
            await db.rollback()


def build_scheduler() -> AsyncIOScheduler:
    settings = get_settings()
    scheduler = AsyncIOScheduler(timezone="UTC")
    # coalesce + max_instances=1: a slow run is never stacked with the next one.
    scheduler.add_job(
        send_due_reminders,
        "interval",
        seconds=settings.reminder_check_seconds,
        id="send_due_reminders",
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        extend_reminded_doses,
        "interval",
        minutes=EXTEND_DOSES_EVERY_MINUTES,
        id="extend_reminded_doses",
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        sync_low_stock,
        "interval",
        minutes=SYNC_STOCK_EVERY_MINUTES,
        id="sync_low_stock",
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        send_stock_alerts,
        "interval",
        seconds=settings.reminder_check_seconds,
        id="send_stock_alerts",
        coalesce=True,
        max_instances=1,
    )
    return scheduler
