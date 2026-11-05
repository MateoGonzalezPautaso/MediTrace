"""HU23 locking guarantees, exercised on a disposable PostgreSQL database."""

import asyncio
import os

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.audit import AuditEvent
from app.models.caregiver import CaregiverLink
from app.models.user import User
from app.schemas.caregiver import CaregiverRead
from app.services import caregiver_alert_service, caregiver_service, reminder_service
from app.services.notifications import ReminderMessage
from app.services.reminder_service import Delivery, Recipient
from tests.integration.test_caregiver_alerts_api import ALERT_NOW, link, with_channels
from tests.integration.test_dose_api import set_now  # noqa: F401
from tests.integration.test_reminders_api import (  # noqa: F401
    Outbox,
    channels,
    no_channels,
    sent,
)

pytestmark = [
    pytest.mark.usefixtures("set_now", "channels"),
    pytest.mark.skipif(
        not os.environ.get("TEST_DATABASE_URL", "").startswith("postgresql"),
        reason="Necesita PostgreSQL: TEST_DATABASE_URL debe ser una base descartable.",
    ),
]


async def test_revocation_waits_for_an_authorized_delivery_before_confirming(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _owner, caregiver, link_id = await link(client, sent)
    await with_channels(client, caregiver)
    relationship = await db_session.get(CaregiverLink, link_id)
    assert relationship is not None
    patient_id = relationship.patient_id
    await db_session.commit()
    sessions = async_sessionmaker(bind=db_session.bind, expire_on_commit=False, autoflush=False)
    delivering = asyncio.Event()
    release = asyncio.Event()
    original_deliver = reminder_service.deliver

    async def paused_delivery(
        recipient: Recipient, message: ReminderMessage, limit: asyncio.Semaphore,
    ) -> Delivery:
        delivering.set()
        await release.wait()
        return await original_deliver(recipient, message, limit)

    monkeypatch.setattr(reminder_service, "deliver", paused_delivery)

    async def dispatch() -> int:
        async with sessions() as db:
            return await caregiver_alert_service.dispatch_caregiver_alerts(db, ALERT_NOW)

    async def revoke() -> None:
        async with sessions() as db:
            patient = await db.get(User, patient_id)
            assert patient is not None
            await caregiver_service.revoke(db, patient, link_id)

    sending = asyncio.create_task(dispatch())
    revoking = None
    try:
        await asyncio.wait_for(delivering.wait(), timeout=5)
        revoking = asyncio.create_task(revoke())
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(asyncio.shield(revoking), timeout=0.2)
        release.set()
        assert await asyncio.wait_for(sending, timeout=5) == 1
        await asyncio.wait_for(revoking, timeout=5)
        assert await dispatch() == 0
        assert len(sent.pushes) == 1 and len(sent.emails) == 1
        response = await client.get(f"/api/v1/caregivers/cared-people/{link_id}", headers=caregiver)
        assert response.status_code == 404
    finally:
        release.set()
        tasks = [sending] if revoking is None else [sending, revoking]
        await asyncio.gather(*tasks, return_exceptions=True)


async def test_two_simultaneous_revocations_record_one_event(
    client: AsyncClient,
    db_session: AsyncSession,
    sent: Outbox,  # noqa: F811
) -> None:
    _owner, _caregiver, link_id = await link(client, sent)
    relationship = await db_session.get(CaregiverLink, link_id)
    assert relationship is not None
    patient_id = relationship.patient_id
    await db_session.commit()
    sessions = async_sessionmaker(bind=db_session.bind, expire_on_commit=False, autoflush=False)

    async def revoke() -> CaregiverRead:
        async with sessions() as db:
            patient = await db.get(User, patient_id)
            assert patient is not None
            return await caregiver_service.revoke(db, patient, link_id)

    first, second = await asyncio.gather(revoke(), revoke())
    assert first == second
    events = list(
        await db_session.scalars(
            select(AuditEvent).where(
                AuditEvent.action == "caregiver_access_revoked",
                AuditEvent.resource_id == str(link_id),
            )
        )
    )
    assert len(events) == 1
