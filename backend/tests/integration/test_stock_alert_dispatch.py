"""Low-stock alerts (HU20): what the scheduler opens, closes and sends."""

from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import DEFAULT_TIMEZONE, account_today
from app.models.medication import Medication
from app.models.stock_alert import StockAlert
from app.models.treatment import Treatment
from app.services import stock_service
from app.services.notifications import PushOutcome
from tests.integration.test_medication_stock_api import create, register
from tests.integration.test_reminders_api import (  # noqa: F401  fixtures
    Outbox,
    channels,
    enable_email,
    no_channels,
    sent,
    subscribe,
)
from tests.integration.test_stock_alert_api import alerts, patch, treat


@pytest.fixture
def outbox(request: pytest.FixtureRequest) -> Outbox:
    """What the channels sent in this test (the ``sent`` fixture of the reminders tests)."""
    return request.getfixturevalue("sent")

async def low_stock(client: AsyncClient, headers: dict[str, str], **fields: object) -> dict:
    """A medication in an active treatment whose stock is already at its threshold."""
    created = await create(client, headers, stock_quantity="10", low_stock_threshold=5, **fields)
    await treat(client, headers, created["id"])
    await patch(client, headers, created["id"], stock_quantity="3")
    return created


async def stored_alerts(db: AsyncSession) -> list[StockAlert]:
    db.expire_all()
    return list(await db.scalars(select(StockAlert).order_by(StockAlert.id)))


# --- Sending: once, to the person's channels ---


@pytest.mark.usefixtures("channels")
async def test_a_new_alert_is_sent_once(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await low_stock(client, headers)

    first = await stock_service.dispatch_pending_alerts(db_session)
    second = await stock_service.dispatch_pending_alerts(db_session)

    assert (first, second) == (1, 0)
    assert len(outbox.pushes) == 1
    [alert] = await stored_alerts(db_session)
    assert alert.sent_at is not None
    assert alert.push_delivered == 1


@pytest.mark.usefixtures("channels")
async def test_the_push_does_not_name_the_medication_but_the_email_does(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await enable_email(client, headers)
    await low_stock(client, headers, name="Ibuprofeno Demo")

    await stock_service.dispatch_pending_alerts(db_session)

    [(_endpoint, push)] = outbox.pushes
    assert "Ibuprofeno" not in f"{push.title} {push.body}"
    [(_address, email)] = outbox.emails
    assert "Ibuprofeno Demo" in " ".join(email.email_paragraphs)
    assert "no compra nada" in " ".join(email.email_paragraphs)
    [alert] = await stored_alerts(db_session)
    assert alert.email_delivered is True


@pytest.mark.usefixtures("channels")
async def test_a_failed_delivery_is_recorded_and_not_retried(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    outbox.push_outcome = PushOutcome.FAILED
    headers = await register(client)
    await subscribe(client, headers)
    await low_stock(client, headers)

    await stock_service.dispatch_pending_alerts(db_session)
    await stock_service.dispatch_pending_alerts(db_session)

    assert len(outbox.pushes) == 1
    [alert] = await stored_alerts(db_session)
    assert alert.sent_at is not None
    assert alert.push_delivered == 0


@pytest.mark.usefixtures("channels")
async def test_an_alert_closed_before_sending_is_not_sent(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    created = await low_stock(client, headers)
    await patch(client, headers, created["id"], stock_quantity="30")  # replenished

    sent_count = await stock_service.dispatch_pending_alerts(db_session)

    assert sent_count == 0
    assert outbox.pushes == []


@pytest.mark.usefixtures("channels")
async def test_a_new_drop_after_replenishing_is_sent_again(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    created = await low_stock(client, headers)
    await stock_service.dispatch_pending_alerts(db_session)
    await patch(client, headers, created["id"], stock_quantity="30")
    await patch(client, headers, created["id"], stock_quantity="2")

    await stock_service.dispatch_pending_alerts(db_session)

    assert len(outbox.pushes) == 2


@pytest.mark.usefixtures("channels")
async def test_without_consent_the_alert_is_set_aside_and_sends_nothing(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await subscribe(client, headers)
    await low_stock(client, headers)
    assert (await client.post("/api/v1/consent/revoke", headers=headers)).status_code == 200

    await stock_service.dispatch_pending_alerts(db_session)
    await stock_service.dispatch_pending_alerts(db_session)

    assert outbox.pushes == []
    [alert] = await stored_alerts(db_session)
    assert alert.sent_at is not None  # claimed, so it does not come back on every run


async def test_without_a_channel_nothing_is_sent_but_the_alert_is_still_listed(
    client: AsyncClient, db_session: AsyncSession, outbox: Outbox
) -> None:
    headers = await register(client)
    await low_stock(client, headers)

    await stock_service.dispatch_pending_alerts(db_session)

    assert outbox.pushes == [] and outbox.emails == []
    assert len(await alerts(client, headers)) == 1  # the in-app alert does not depend on it


# --- The scheduler: opens and closes alerts nobody edited ---


async def test_the_check_closes_the_alert_when_the_treatment_ends(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await low_stock(client, headers)
    assert len(await alerts(client, headers)) == 1
    yesterday = account_today(DEFAULT_TIMEZONE) - timedelta(days=1)
    for treatment in await db_session.scalars(select(Treatment)):
        treatment.start_date = yesterday - timedelta(days=1)
        treatment.end_date = yesterday
    await db_session.commit()

    await stock_service.sync_all(db_session)

    assert await alerts(client, headers) == []


async def test_the_check_opens_an_alert_when_a_treatment_starts_using_a_low_stock(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="3", low_stock_threshold=5)
    assert await alerts(client, headers) == []  # no active treatment: no dose to divide by
    await treat(client, headers, created["id"])

    await stock_service.sync_all(db_session)

    [alert] = await alerts(client, headers)
    assert alert["medication_id"] == created["id"]
    assert alert["remaining_doses"] == 3


async def test_the_check_is_idempotent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await low_stock(client, headers)

    await stock_service.sync_all(db_session)
    await stock_service.sync_all(db_session)

    assert len(await stored_alerts(db_session)) == 1


async def test_the_check_never_changes_the_stock(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    created = await low_stock(client, headers)
    before = (await db_session.get(Medication, created["id"])).stock_quantity

    await stock_service.sync_all(db_session)
    await stock_service.dispatch_pending_alerts(db_session)

    db_session.expire_all()
    assert (await db_session.get(Medication, created["id"])).stock_quantity == before


async def test_the_largest_dose_of_several_treatments_decides_the_doses_left(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """With two active treatments the alert errs on the early side."""
    headers = await register(client)
    created = await create(client, headers, stock_quantity="11", low_stock_threshold=5)
    await treat(client, headers, created["id"], quantity="1")
    await treat(client, headers, created["id"], quantity="2")

    await stock_service.sync_all(db_session)

    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 5  # 11 units / 2 per dose, not 11 / 1
