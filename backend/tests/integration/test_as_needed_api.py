"""HU17: unscheduled intakes share the agenda and history, never the scheduler."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditAction, AuditEvent
from app.models.dose import Dose
from tests.integration.test_dose_api import (
    FROZEN_NOW,
    TODAY,
    SetNow,
    add_treatment,
    agenda,
    count_doses,
    register,
)
from tests.integration.test_dose_api import set_now as set_now

pytestmark = pytest.mark.usefixtures("set_now")


async def create_as_needed(client: AsyncClient, headers: dict[str, str]) -> int:
    medication = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={"name": "Medicamento sintético", "presentation": "Unidades"},
    )
    response = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication.json()["id"],
            "quantity": "1",
            "schedule_type": "as_needed",
            "start_date": (TODAY - timedelta(days=5)).isoformat(),
            "is_continuous": True,
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["frequency_hours"] is None
    assert response.json()["schedule_type"] == "as_needed"
    return response.json()["id"]


def intake(treatment_id: int) -> dict[str, object]:
    return {
        "treatment_id": treatment_id,
        "quantity": "0.5",
        "occurred_at": (FROZEN_NOW - timedelta(hours=1)).isoformat(),
        "client_request_id": str(uuid4()),
    }


async def test_as_needed_never_generates_doses_or_accepts_times(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    treatment_id = await create_as_needed(client, headers)
    assert (await agenda(client, headers, TODAY))["doses"] == []
    assert (await agenda(client, headers, TODAY + timedelta(days=20)))["doses"] == []
    assert await count_doses(db_session) == 0
    response = await client.get(f"/api/v1/treatments/{treatment_id}/schedule", headers=headers)
    assert response.status_code == 200
    assert response.json()["required_times"] == 0
    response = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule", headers=headers, json={"times": ["08:00"]}
    )
    assert response.status_code == 422


async def test_manual_intake_is_saved_audited_and_visible_in_agenda_and_history(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    headers = await register(client)
    treatment_id = await create_as_needed(client, headers)
    payload = intake(treatment_id)
    response = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["scheduled_at"] is None
    assert body["occurred_at"] == "2026-10-12T23:30:00Z"
    assert body["registered_at"] == "2026-10-13T00:30:00Z"
    assert body["local_time"] == "20:30"
    assert body["status"] == "taken"
    assert Decimal(body["quantity"]) == Decimal("0.5")
    assert [row["id"] for row in (await agenda(client, headers, TODAY))["doses"]] == [body["id"]]
    set_now(FROZEN_NOW + timedelta(days=1))
    history = await client.get(
        "/api/v1/doses/history",
        headers=headers,
        params={"start_date": TODAY.isoformat(), "end_date": TODAY.isoformat()},
    )
    assert [row["id"] for row in history.json()["doses"]] == [body["id"]]
    assert history.json()["summary"] == {"total": 1, "counts": {
        "taken": 1, "skipped": 0, "postponed": 0, "not_registered": 0,
    }}
    event = await db_session.scalar(
        select(AuditEvent).where(AuditEvent.action == AuditAction.DOSE_AS_NEEDED)
    )
    assert event is not None and event.resource_id == str(body["id"])
    assert event.reason is None
    saved = await db_session.get(Dose, body["id"])
    assert saved is not None and saved.medication_id is not None
    for action in ("skipped", "postpone"):
        response = await client.post(
            f"/api/v1/doses/{body['id']}/{action}",
            headers=headers,
            json={"minutes": 15} if action == "postpone" else {},
        )
        assert response.status_code == 409


async def test_history_counts_and_pages_mix_scheduled_and_manual_instants(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, frequency_hours=12, times=["08:00", "20:00"])
    scheduled = (await agenda(client, headers, TODAY))["doses"]
    treatment_id = await create_as_needed(client, headers)
    payload = intake(treatment_id)
    payload["occurred_at"] = (FROZEN_NOW - timedelta(hours=2)).isoformat()
    recorded = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    assert recorded.status_code == 201
    set_now(FROZEN_NOW + timedelta(days=1))

    shown_ids = []
    for offset in range(3):
        response = await client.get(
            "/api/v1/doses/history", headers=headers,
            params={"start_date": TODAY.isoformat(), "end_date": TODAY.isoformat(),
                    "limit": 1, "offset": offset},
        )
        assert response.status_code == 200
        page = response.json()
        assert page["summary"] == {"total": 3, "counts": {
            "taken": 1, "skipped": 0, "postponed": 0, "not_registered": 2,
        }}
        assert page["has_more"] is (offset < 2)
        shown_ids.append(page["doses"][0]["id"])
    assert shown_ids == [scheduled[1]["id"], recorded.json()["id"], scheduled[0]["id"]]


async def test_retry_is_idempotent_and_changed_payload_is_a_conflict(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    payload = intake(await create_as_needed(client, headers))
    first = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    second = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    assert first.status_code == second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert await count_doses(db_session) == 1
    changed = await client.post(
        "/api/v1/doses/as-needed", headers=headers, json={**payload, "quantity": "2"}
    )
    assert changed.status_code == 409


async def test_requires_ownership_authentication_and_current_consent(client: AsyncClient) -> None:
    headers = await register(client)
    payload = intake(await create_as_needed(client, headers))
    assert (await client.post("/api/v1/doses/as-needed", json=payload)).status_code == 401
    other = await register(client, email="synthetic.other@example.com")
    assert (
        await client.post("/api/v1/doses/as-needed", headers=other, json=payload)
    ).status_code == 404
    revoked = await client.post("/api/v1/consent/revoke", headers=headers, json={})
    assert revoked.status_code == 200
    assert (
        await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    ).status_code == 403


@pytest.mark.parametrize(
    "changes",
    [
        {"quantity": 0},
        {"quantity": "0.0001"},
        {"quantity": "NaN"},
        {"occurred_at": (FROZEN_NOW + timedelta(minutes=1)).isoformat()},
        {"occurred_at": "2026-10-01T12:00:00Z"},
        {"occurred_at": "2026-10-12T12:00:00"},
        {"client_request_id": "invalid"},
    ],
)
async def test_rejects_invalid_intakes_without_saving(
    client: AsyncClient, db_session: AsyncSession, changes: dict[str, object]
) -> None:
    headers = await register(client)
    payload = {**intake(await create_as_needed(client, headers)), **changes}
    response = await client.post("/api/v1/doses/as-needed", headers=headers, json=payload)
    assert response.status_code == 422, response.text
    assert await count_doses(db_session) == 0


async def test_edit_keeps_manual_quantity_and_allows_no_frequency(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await create_as_needed(client, headers)
    await client.post("/api/v1/doses/as-needed", headers=headers, json=intake(treatment_id))
    response = await client.patch(
        f"/api/v1/treatments/{treatment_id}",
        headers=headers,
        json={"quantity": "3", "frequency_hours": None},
    )
    assert response.status_code == 200, response.text
    doses = (await agenda(client, headers, TODAY))["doses"]
    assert Decimal(doses[0]["quantity"]) == Decimal("0.5")
    response = await client.patch(
        f"/api/v1/treatments/{treatment_id}", headers=headers, json={"frequency_hours": 8}
    )
    assert response.status_code == 422
