"""HU31's production request/job gate, with real PostgreSQL connections."""

import asyncio
import os
from collections.abc import AsyncGenerator
from datetime import timedelta

import pytest
from fastapi import Request
from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.database import account_data_session, get_db, hold_exclusive_gate
from app.main import app
from app.models.caregiver import CaregiverAlert
from app.models.dose import Dose
from app.models.reminder import DoseReminder
from app.models.user import User
from app.services import caregiver_alert_service, reminder_service, stock_service
from app.services.notifications import ReminderMessage
from app.services.reminder_service import Delivery, Recipient
from tests.account_deletion_helpers import NOW, assert_erased, seed_graph
from tests.integration.test_account_deletion_api import PAYLOAD, URL, register
from tests.integration.test_reminders_api import channels, no_channels  # noqa: F401

pytestmark = [
    pytest.mark.usefixtures("channels"),
    pytest.mark.skipif(
        not os.environ.get("TEST_DATABASE_URL", "").startswith("postgresql"),
        reason="Needs an isolated PostgreSQL database for real reader/writer locks.",
    ),
]


def use_production_gate(bind: AsyncEngine) -> None:
    async def gated(request: Request) -> AsyncGenerator[AsyncSession, None]:
        route = request.scope.get("route")
        async with account_data_session(
            bind,
            exclusive=getattr(route, "name", None) == "delete_own_account",
        ) as db:
            yield db

    app.dependency_overrides[get_db] = gated


@pytest.mark.parametrize("kind", ["reminder", "stock", "caregiver"])
async def test_deletion_waits_for_selected_deliveries_and_prevents_new_ones(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
) -> None:
    owner, headers = await register(client)
    peer, _ = await register(client, "peer@example.com")
    third, _ = await register(client, "third@example.com")
    graph = await seed_graph(db_session, owner, peer, third, "delete@example.com")
    dose = await db_session.get(Dose, graph["doses"][0])
    assert dose is not None
    dose.status = "not_registered"
    dose.registered_at = None
    dose.skip_reason = None
    dose.skip_note = None
    dose.scheduled_at = NOW
    await db_session.execute(delete(DoseReminder).where(DoseReminder.dose_id == dose.id))
    await db_session.execute(delete(CaregiverAlert).where(CaregiverAlert.dose_id == dose.id))
    await db_session.commit()
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    use_production_gate(bind)
    delivering, release = asyncio.Event(), asyncio.Event()
    attempted = []

    async def paused(recipient: Recipient, _message: ReminderMessage, _limit) -> Delivery:
        attempted.append(recipient.email)
        delivering.set()
        await release.wait()
        return Delivery(email_delivered=True)

    monkeypatch.setattr(reminder_service, "deliver", paused)

    async def dispatch() -> int:
        async with account_data_session(bind) as db:
            if kind == "reminder":
                return await reminder_service.dispatch_due_reminders(db, NOW)
            if kind == "stock":
                return await stock_service.dispatch_pending_alerts(db, NOW)
            return await caregiver_alert_service.dispatch_caregiver_alerts(
                db,
                NOW + timedelta(minutes=61),
            )

    sending = asyncio.create_task(dispatch())
    deleting = None
    try:
        await asyncio.wait_for(delivering.wait(), 5)
        deleting = asyncio.create_task(client.post(URL, headers=headers, json=PAYLOAD))
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(asyncio.shield(deleting), 0.2)
        release.set()
        await asyncio.wait_for(sending, 8)
        assert (await asyncio.wait_for(deleting, 8)).status_code == 200
        attempted.clear()
        await dispatch()
        assert f"reminder-{owner}@example.com" not in attempted
        # Caregiver alerts about the deleted patient cannot be sent either.
        if kind == "caregiver":
            assert attempted == []
        async with account_data_session(bind) as db:
            assert await db.get(User, owner) is None
            await assert_erased(db, owner, "delete@example.com", graph)
    finally:
        release.set()
        await asyncio.gather(
            *([sending, deleting] if deleting else [sending]), return_exceptions=True
        )


async def test_refresh_writes_and_second_delete_cannot_outlive_the_exclusive_deletion(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import user_data_service

    owner, headers = await register(client)
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()
    use_production_gate(bind)
    entered, release = asyncio.Event(), asyncio.Event()
    original = user_data_service._erase

    async def paused(db, user_id, email):
        # The gate is already held: the checks passed.
        entered.set()
        await release.wait()
        return await original(db, user_id, email)

    monkeypatch.setattr(user_data_service, "_erase", paused)
    first = asyncio.create_task(client.post(URL, headers=headers, json=PAYLOAD))
    tasks = []
    try:
        await asyncio.wait_for(entered.wait(), 5)
        tasks = [
            asyncio.create_task(client.post("/api/v1/auth/refresh")),
            asyncio.create_task(
                client.post(
                    "/api/v1/medications",
                    headers=headers,
                    json={"name": "Sintético", "presentation": "Prueba"},
                )
            ),
            asyncio.create_task(
                client.post(
                    "/api/v1/caregivers/invitations",
                    headers=headers,
                    json={"email": "new@example.com"},
                )
            ),
            asyncio.create_task(client.post(URL, headers=headers, json=PAYLOAD)),
        ]
        await asyncio.sleep(0.15)
        assert all(not task.done() for task in tasks)
        release.set()
        assert (await asyncio.wait_for(first, 8)).status_code == 200
        results = await asyncio.wait_for(asyncio.gather(*tasks), 8)
        assert [response.status_code for response in results] == [401] * 4
        async with account_data_session(bind) as db:
            assert await db.scalar(select(User.id).where(User.id == owner)) is None
    finally:
        release.set()
        await asyncio.gather(first, *tasks, return_exceptions=True)


async def test_an_in_flight_invitation_is_finished_before_its_email_and_audit_are_erased(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.models.audit import AuditEvent
    from app.models.caregiver import CaregiverLink
    from app.services import caregiver_service

    owner, headers = await register(client)
    _peer, peer_headers = await register(client, "peer@example.com")
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()
    use_production_gate(bind)
    entered, release = asyncio.Event(), asyncio.Event()

    async def paused(_patient, _email, _path) -> bool:
        entered.set()
        await release.wait()
        return False

    monkeypatch.setattr(caregiver_service, "_send_invitation_email", paused)
    inviting = asyncio.create_task(
        client.post(
            "/api/v1/caregivers/invitations",
            headers=peer_headers,
            json={"email": "delete@example.com"},
        )
    )
    deleting = None
    try:
        await asyncio.wait_for(entered.wait(), 5)
        deleting = asyncio.create_task(client.post(URL, headers=headers, json=PAYLOAD))
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(asyncio.shield(deleting), 0.2)
        release.set()
        invitation = await asyncio.wait_for(inviting, 8)
        assert invitation.status_code == 201
        link_id = invitation.json()["id"]
        assert (await asyncio.wait_for(deleting, 8)).status_code == 200
        async with account_data_session(bind) as db:
            assert await db.get(User, owner) is None
            assert await db.get(CaregiverLink, link_id) is None
            assert (
                await db.scalar(
                    select(AuditEvent.id).where(
                        AuditEvent.resource_type == "caregiver_link",
                        AuditEvent.resource_id == str(link_id),
                    )
                )
                is None
            )
    finally:
        release.set()
        await asyncio.gather(
            *([inviting, deleting] if deleting else [inviting]), return_exceptions=True
        )


async def test_a_refresh_started_before_deletion_cannot_leave_a_usable_new_session(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import auth_service

    _owner, headers = await register(client)
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()
    use_production_gate(bind)
    entered, release = asyncio.Event(), asyncio.Event()
    original = auth_service._issue_refresh_token

    async def paused(db, user_id, *, family_id=None):
        token = await original(db, user_id, family_id=family_id)
        entered.set()
        await release.wait()
        return token

    monkeypatch.setattr(auth_service, "_issue_refresh_token", paused)
    refreshing = asyncio.create_task(client.post("/api/v1/auth/refresh"))
    deleting = None
    try:
        await asyncio.wait_for(entered.wait(), 5)
        deleting = asyncio.create_task(client.post(URL, headers=headers, json=PAYLOAD))
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(asyncio.shield(deleting), 0.2)
        release.set()
        renewed = await asyncio.wait_for(refreshing, 8)
        assert renewed.status_code == 200
        assert (await asyncio.wait_for(deleting, 8)).status_code == 200
        new_headers = {"Authorization": f"Bearer {renewed.json()['token']['access_token']}"}
        assert (await client.get("/api/v1/auth/me", headers=new_headers)).status_code == 401
        assert (await client.post("/api/v1/auth/refresh")).status_code == 401
    finally:
        release.set()
        await asyncio.gather(
            *([refreshing, deleting] if deleting else [refreshing]), return_exceptions=True
        )


async def test_cancelling_a_waiter_does_not_leave_a_session_lock_in_the_pool(
    db_session: AsyncSession,
) -> None:
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()

    async def reader():
        async with account_data_session(bind) as db:
            await db.execute(select(User.id))

    async with account_data_session(bind, exclusive=True) as writer:
        await hold_exclusive_gate(writer)
        blocked = asyncio.create_task(reader())
        await asyncio.sleep(0.15)
        assert not blocked.done()
        blocked.cancel()
        with pytest.raises(asyncio.CancelledError):
            await blocked

    async def next_writer():
        async with account_data_session(bind, exclusive=True) as db:
            await hold_exclusive_gate(db)
            await db.execute(select(User.id))

    await asyncio.wait_for(next_writer(), 5)


async def hold_shared_gate(bind: AsyncEngine, release: asyncio.Event, held: asyncio.Event) -> None:
    """A request or job in flight: it keeps the shared gate until ``release``."""
    async with account_data_session(bind):
        held.set()
        await release.wait()


async def test_a_rejected_deletion_never_makes_other_requests_wait(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Audit 09/11: a deletion with a wrong password took the gate before checking it,
    and while it waited for a slow request every other account waited behind it."""
    _owner, headers = await register(client)
    _peer, peer_headers = await register(client, "peer@example.com")
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()
    use_production_gate(bind)
    held, release = asyncio.Event(), asyncio.Event()
    in_flight = asyncio.create_task(hold_shared_gate(bind, release, held))
    try:
        await asyncio.wait_for(held.wait(), 5)
        wrong = {**PAYLOAD, "password": "Contraseña#Equivocada1"}
        rejected = await asyncio.wait_for(client.post(URL, headers=headers, json=wrong), 2)
        assert rejected.status_code == 422

        # A real deletion waits for the request in flight without blocking new ones.
        deleting = asyncio.create_task(client.post(URL, headers=headers, json=PAYLOAD))
        await asyncio.sleep(0.2)
        assert not deleting.done()
        other = await asyncio.wait_for(client.get("/api/v1/auth/me", headers=peer_headers), 2)
        assert other.status_code == 200
        release.set()
        assert (await asyncio.wait_for(deleting, 8)).status_code == 200
    finally:
        release.set()
        await asyncio.gather(in_flight, return_exceptions=True)


async def test_a_deletion_that_cannot_take_the_gate_gives_up(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core import database

    owner, headers = await register(client)
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()
    use_production_gate(bind)
    monkeypatch.setattr(database, "EXCLUSIVE_WAIT_SECONDS", 0.3)
    held, release = asyncio.Event(), asyncio.Event()
    in_flight = asyncio.create_task(hold_shared_gate(bind, release, held))
    try:
        await asyncio.wait_for(held.wait(), 5)
        response = await asyncio.wait_for(client.post(URL, headers=headers, json=PAYLOAD), 5)
        assert response.status_code == 503
        assert response.json()["code"] == "account_deletion_busy"
    finally:
        release.set()
        await asyncio.gather(in_flight, return_exceptions=True)
    async with account_data_session(bind) as db:
        assert await db.get(User, owner) is not None
