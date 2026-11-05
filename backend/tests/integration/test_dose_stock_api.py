"""HU19: registrations, corrections and alert state share one transaction."""

import asyncio
import os
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.models.audit import AuditAction, AuditEvent
from app.models.dose import Dose
from app.models.user import User
from app.services import dose_service, dose_stock_service, stock_service
from tests.integration.test_dose_api import FROZEN_NOW, TODAY, agenda, register
from tests.integration.test_dose_api import set_now as set_now

pytestmark = pytest.mark.usefixtures("set_now")
POSTGRES_URL = os.environ.get("TEST_DATABASE_URL", "")


async def setup_stock(
    client: AsyncClient,
    *,
    stock: str | None = "10",
    quantity: str = "1.25",
    as_needed: bool = False,
    threshold: int | None = None,
) -> tuple[dict[str, str], int, int, int | None]:
    headers = await register(client)
    response = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={
            "name": "Medicamento sintético HU19",
            "presentation": "Unidades",
            "stock_quantity": stock,
        },
    )
    assert response.status_code == 201, response.text
    medication_id = response.json()["id"]
    response = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": quantity,
            "schedule_type": "as_needed" if as_needed else "fixed",
            "frequency_hours": None if as_needed else 8,
            "start_date": TODAY.isoformat(),
            "is_continuous": True,
        },
    )
    assert response.status_code == 201, response.text
    treatment_id = response.json()["id"]
    dose_id = None
    if not as_needed:
        response = await client.put(
            f"/api/v1/treatments/{treatment_id}/schedule",
            headers=headers,
            json={"times": ["08:00", "16:00", "00:00"]},
        )
        assert response.status_code == 200, response.text
        dose_id = (await agenda(client, headers, TODAY))["doses"][0]["id"]
    if threshold is not None:
        response = await client.patch(
            f"/api/v1/medications/{medication_id}",
            headers=headers,
            json={"low_stock_threshold": threshold},
        )
        assert response.status_code == 200
    return headers, medication_id, treatment_id, dose_id


async def stock_of(
    client: AsyncClient, headers: dict[str, str], medication_id: int
) -> Decimal | None:
    response = await client.get(f"/api/v1/medications/{medication_id}", headers=headers)
    assert response.status_code == 200
    value = response.json()["stock_quantity"]
    return None if value is None else Decimal(value)


@pytest.mark.parametrize(
    ("stock", "expected", "deducted"),
    [
        ("10", "8.75", "1.25"),
        ("0.5", "0", "0.5"),
        ("0", "0", "0"),
        ("1.25", "0", "1.25"),
        (None, None, "0"),
    ],
)
async def test_taken_deducts_available_units_once(
    client: AsyncClient,
    db_session: AsyncSession,
    stock: str | None,
    expected: str | None,
    deducted: str,
) -> None:
    headers, medication_id, _, dose_id = await setup_stock(client, stock=stock)
    response = await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)
    assert response.status_code == 200, response.text
    assert await stock_of(client, headers, medication_id) == (
        None if expected is None else Decimal(expected)
    )
    dose = await db_session.get(Dose, dose_id)
    assert dose.stock_deducted_quantity == Decimal(deducted)
    assert dose.quantity == Decimal("1.25")
    assert dose.medication_id == medication_id
    assert (await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)).status_code == 409
    assert await stock_of(client, headers, medication_id) == (
        None if expected is None else Decimal(expected)
    )
    audit_count = await db_session.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.action == AuditAction.MEDICATION_STOCK_ADJUSTED,
        )
    )
    assert audit_count == (1 if Decimal(deducted) > 0 else 0)


async def test_skipping_and_postponing_do_not_deduct(client: AsyncClient) -> None:
    headers, medication_id, _, dose_id = await setup_stock(client)
    response = await client.post(
        f"/api/v1/doses/{dose_id}/postpone",
        headers=headers,
        json={"minutes": 15},
    )
    assert response.status_code == 200
    assert await stock_of(client, headers, medication_id) == Decimal("10")
    response = await client.post(f"/api/v1/doses/{dose_id}/skipped", headers=headers, json={})
    assert response.status_code == 200
    assert await stock_of(client, headers, medication_id) == Decimal("10")


async def test_correction_restores_only_the_actual_partial_deduction(client: AsyncClient) -> None:
    headers, medication_id, _, dose_id = await setup_stock(client, stock="0.5")
    for _ in range(2):
        assert (
            await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)
        ).status_code == 200
        assert await stock_of(client, headers, medication_id) == 0
        response = await client.post(f"/api/v1/doses/{dose_id}/skipped", headers=headers, json={})
        assert response.status_code == 200
        assert await stock_of(client, headers, medication_id) == Decimal("0.5")
        response = await client.post(f"/api/v1/doses/{dose_id}/skipped", headers=headers, json={})
        assert response.status_code == 409


@pytest.mark.parametrize("corrected", ["20", None])
async def test_manual_stock_correction_remains_available(
    client: AsyncClient,
    corrected: str | None,
) -> None:
    headers, medication_id, _, dose_id = await setup_stock(client)
    assert (await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)).status_code == 200
    response = await client.patch(
        f"/api/v1/medications/{medication_id}",
        headers=headers,
        json={"stock_quantity": corrected},
    )
    assert response.status_code == 200
    response = await client.post(f"/api/v1/doses/{dose_id}/skipped", headers=headers, json={})
    assert response.status_code == 200
    assert await stock_of(client, headers, medication_id) == (
        None if corrected is None else Decimal("21.25")
    )


async def test_as_needed_retry_never_deducts_twice(client: AsyncClient) -> None:
    headers, medication_id, treatment_id, _ = await setup_stock(client, as_needed=True)
    payload = {
        "treatment_id": treatment_id,
        "quantity": "0.375",
        "occurred_at": FROZEN_NOW.isoformat(),
        "client_request_id": str(uuid4()),
    }
    first = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    second = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    assert first.status_code == second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert await stock_of(client, headers, medication_id) == Decimal("9.625")


async def test_low_stock_alert_opens_and_resolves_with_registration(client: AsyncClient) -> None:
    headers, medication_id, _, dose_id = await setup_stock(client, stock="2.5", threshold=1)
    response = await client.get("/api/v1/stock-alerts", headers=headers)
    assert response.status_code == 200 and response.json() == []
    assert (await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)).status_code == 200
    response = await client.get("/api/v1/stock-alerts", headers=headers)
    assert len(response.json()) == 1
    assert response.json()[0]["medication_id"] == medication_id
    assert response.json()[0]["remaining_doses"] == 1
    assert (
        await client.post(
            f"/api/v1/doses/{dose_id}/skipped",
            headers=headers,
            json={},
        )
    ).status_code == 200
    assert (await client.get("/api/v1/stock-alerts", headers=headers)).json() == []


async def test_failed_transaction_does_not_save_stock_dose_or_audit(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers, medication_id, _, dose_id = await setup_stock(client)
    count_before = await db_session.scalar(select(func.count()).select_from(AuditEvent))

    async def fail_sync(*args: object) -> None:
        raise RuntimeError("Synthetic transaction failure")

    monkeypatch.setattr(stock_service, "sync_medication", fail_sync)
    response = await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)
    assert response.status_code == 500
    await db_session.rollback()
    assert await stock_of(client, headers, medication_id) == Decimal("10")
    assert (await db_session.get(Dose, dose_id)).status == "not_registered"
    assert await db_session.scalar(select(func.count()).select_from(AuditEvent)) == count_before


async def test_historical_dose_uses_its_original_medication_and_quantity(
    client: AsyncClient,
) -> None:
    headers, medication_id, treatment_id, dose_id = await setup_stock(client)
    new_medication = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={
            "name": "Otro medicamento sintético",
            "presentation": "Unidades",
            "stock_quantity": "20",
        },
    )
    assert new_medication.status_code == 201
    new_id = new_medication.json()["id"]
    changed = await client.patch(
        f"/api/v1/treatments/{treatment_id}",
        headers=headers,
        json={"medication_id": new_id, "quantity": "2"},
    )
    assert changed.status_code == 200
    assert (await client.post(f"/api/v1/doses/{dose_id}/taken", headers=headers)).status_code == 200
    assert await stock_of(client, headers, medication_id) == Decimal("8.75")
    assert await stock_of(client, headers, new_id) == Decimal("20")


@pytest.mark.skipif(
    not POSTGRES_URL.startswith("postgresql"), reason="Requires PostgreSQL row locks"
)
async def test_concurrent_doses_do_not_lose_stock_updates(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers, medication_id, _, first_id = await setup_stock(client)
    second_id = (await agenda(client, headers, TODAY))["doses"][1]["id"]
    user_id = await db_session.scalar(select(User.id))
    engine = create_async_engine(POSTGRES_URL)
    sessions = async_sessionmaker(engine, expire_on_commit=False, autoflush=False)
    locked = asyncio.Event()
    release = asyncio.Event()
    record_change = dose_stock_service._record_change

    async def pause_first(db: AsyncSession, user: User, medication) -> None:
        await record_change(db, user, medication)
        if not locked.is_set():
            locked.set()
            await release.wait()

    monkeypatch.setattr(dose_stock_service, "_record_change", pause_first)
    try:
        async with sessions() as first_db, sessions() as second_db:
            first_user = await first_db.get(User, user_id)
            second_user = await second_db.get(User, user_id)
            first = asyncio.create_task(dose_service.register_taken(first_db, first_user, first_id))
            await asyncio.wait_for(locked.wait(), 10)
            second = asyncio.create_task(
                dose_service.register_taken(second_db, second_user, second_id)
            )
            try:
                await asyncio.sleep(0.2)
                assert not second.done()
            finally:
                release.set()
                await asyncio.wait_for(asyncio.gather(first, second), 10)
    finally:
        await engine.dispose()
    assert await stock_of(client, headers, medication_id) == Decimal("7.5")


@pytest.mark.skipif(
    not POSTGRES_URL.startswith("postgresql"), reason="Requires PostgreSQL row locks"
)
async def test_parallel_as_needed_inserts_share_medication_without_deadlock(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.schemas.dose import AsNeededDoseCreate

    headers, medication_id, treatment_id, _ = await setup_stock(client, as_needed=True)
    response = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": "1",
            "schedule_type": "as_needed",
            "start_date": TODAY.isoformat(),
            "is_continuous": True,
        },
    )
    assert response.status_code == 201
    second_treatment = response.json()["id"]
    user_id = await db_session.scalar(select(User.id))
    engine = create_async_engine(POSTGRES_URL)
    sessions = async_sessionmaker(engine, expire_on_commit=False, autoflush=False)
    both_inserted = asyncio.Event()
    arrivals = 0
    lock = dose_stock_service._lock_medication

    async def after_both_inserts(db: AsyncSession, user: User, medication_id: int):
        nonlocal arrivals
        arrivals += 1
        if arrivals == 2:
            both_inserted.set()
        await asyncio.wait_for(both_inserted.wait(), 10)
        return await lock(db, user, medication_id)

    monkeypatch.setattr(dose_stock_service, "_lock_medication", after_both_inserts)
    try:
        async with sessions() as first_db, sessions() as second_db:
            first_user = await first_db.get(User, user_id)
            second_user = await second_db.get(User, user_id)

            def payload(treatment_id: int) -> AsNeededDoseCreate:
                return AsNeededDoseCreate(
                    treatment_id=treatment_id,
                    quantity=Decimal("1"),
                    occurred_at=FROZEN_NOW,
                    client_request_id=uuid4(),
                )

            await asyncio.wait_for(
                asyncio.gather(
                    dose_service.register_as_needed(first_db, first_user, payload(treatment_id)),
                    dose_service.register_as_needed(
                        second_db, second_user, payload(second_treatment)
                    ),
                ),
                15,
            )
    finally:
        await engine.dispose()
    assert await stock_of(client, headers, medication_id) == Decimal("8")
