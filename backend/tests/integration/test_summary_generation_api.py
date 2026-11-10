"""Generating an immutable summary version (HU26)."""

from datetime import datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditAction, AuditEvent
from app.models.dose import Dose
from app.models.summary import GeneratedSummary
from app.models.treatment import Treatment
from app.services import summary_service
from app.services.user_data_service import DELETION_POLICY_VERSION
from tests.integration.test_dose_api import (  # noqa: F401  set_now is a fixture
    EVERY_8_HOURS,
    FROZEN_NOW,
    TODAY,
    SetNow,
    add_treatment,
    register,
)
from tests.integration.test_dose_api import set_now as set_now
from tests.integration.test_dose_registration_api import dose_at

URL = "/api/v1/summaries"

NOTHING = {
    "personal_data": False,
    "current_medications": False,
    "active_treatments": False,
    "recent_treatments": False,
    "dose_history": False,
}
EVERYTHING = dict.fromkeys(NOTHING, True)


@pytest.fixture
def clock(set_now: SetNow, monkeypatch: pytest.MonkeyPatch) -> SetNow:
    """The frozen clock of the doses, also for what the summary reads and stores."""

    def freeze(value: datetime) -> None:
        set_now(value)
        monkeypatch.setattr(summary_service, "utc_now", lambda: value)

    freeze(FROZEN_NOW)
    return freeze


pytestmark = pytest.mark.usefixtures("clock")


async def generate(
    client: AsyncClient,
    headers: dict[str, str],
    categories: dict[str, bool] | None = None,
    excluded: list[int] | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {}
    if categories is not None:
        body["categories"] = categories
    if excluded is not None:
        body["excluded_medication_ids"] = excluded
    response = await client.post(URL, headers=headers, json=body)
    assert response.status_code == 201, response.text
    result: dict[str, Any] = response.json()
    return result


async def add_medication(client: AsyncClient, headers: dict[str, str], name: str) -> int:
    response = await client.post(
        "/api/v1/medications", headers=headers, json={"name": name, "presentation": "Gotas"}
    )
    assert response.status_code == 201
    medication_id: int = response.json()["id"]
    return medication_id


async def medication_of(client: AsyncClient, headers: dict[str, str], treatment_id: int) -> int:
    response = await client.get(f"/api/v1/treatments/{treatment_id}", headers=headers)
    medication_id: int = response.json()["medication"]["id"]
    return medication_id


async def test_generation_requires_a_current_consent(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    revoked = await client.post("/api/v1/consent/revoke", headers=headers, json={})
    assert revoked.status_code == 200

    response = await client.post(
        URL, headers=headers, json={"categories": {**NOTHING, "active_treatments": True}}
    )

    assert response.status_code == 403
    assert response.json()["code"] == "consent_required"
    listed = await client.get(URL, headers=headers)
    assert listed.status_code == 200 and listed.json() == []


async def test_generates_only_the_selected_categories_in_preview_order(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    await add_medication(client, headers, "Antihistamínico Demo")
    await add_treatment(
        client,
        headers,
        name="Amoxicilina",
        start_date=TODAY - timedelta(days=20),
        end_date=TODAY - timedelta(days=10),
    )
    categories = {
        **NOTHING,
        "personal_data": True,
        "current_medications": True,
        "active_treatments": True,
        "recent_treatments": True,
    }

    generated = await generate(client, headers, categories)
    preview = await client.post(f"{URL}/preview", headers=headers, json={"categories": categories})
    assert preview.status_code == 200

    assert generated["version"] == 1
    assert generated["format_version"] == 1
    assert generated["generated_at"].startswith("2026-10-13T00:30:00")
    assert generated["today"] == TODAY.isoformat()
    assert generated["timezone"] == "America/Argentina/Buenos_Aires"
    assert generated["selection"] == {"categories": categories, "excluded_medication_ids": []}
    assert generated["dose_history"] is None
    # The stored snapshot is exactly the preview, section by section.
    for field in (
        "today",
        "timezone",
        "personal_data",
        "current_medications",
        "active_treatments",
        "recent_treatments",
        "dose_history",
        "truncated_sections",
    ):
        assert generated[field] == preview.json()[field]
    assert [item["medication_name"] for item in generated["active_treatments"]] == ["Enalapril"]
    assert [item["medication_name"] for item in generated["recent_treatments"]] == ["Amoxicilina"]
    assert "medications" not in generated


async def test_a_left_out_medication_is_not_in_the_generated_snapshot(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    kept = await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    hidden = await add_treatment(client, headers, name="Sertralina", times=EVERY_8_HOURS)
    hidden_id = await medication_of(client, headers, hidden)

    generated = await generate(
        client,
        headers,
        {**NOTHING, "current_medications": True, "active_treatments": True},
        excluded=[hidden_id],
    )

    assert [item["medication_name"] for item in generated["active_treatments"]] == ["Enalapril"]
    assert [item["name"] for item in generated["current_medications"]] == ["Enalapril"]
    assert generated["selection"]["excluded_medication_ids"] == [hidden_id]
    assert "Sertralina" not in str(generated)
    assert await medication_of(client, headers, kept) != hidden_id


async def test_version_counts_per_account_from_one(client: AsyncClient) -> None:
    headers = await register(client, "resumen.uno@example.com")
    other = await register(client, "resumen.dos@example.com")

    first = await generate(client, headers, {**NOTHING, "personal_data": True})
    second = await generate(client, headers, {**NOTHING, "personal_data": True})
    another_account = await generate(client, other, {**NOTHING, "personal_data": True})

    assert (first["version"], second["version"], another_account["version"]) == (1, 2, 1)
    assert len({first["id"], second["id"], another_account["id"]}) == 3

    listed = await client.get(URL, headers=headers)
    assert listed.status_code == 200
    assert [(item["version"], item["id"]) for item in listed.json()] == [
        (2, second["id"]),
        (1, first["id"]),
    ]
    assert listed.json()[0]["categories"] == ["personal_data"]


async def test_the_list_is_newest_first_and_can_be_paginated(client: AsyncClient) -> None:
    headers = await register(client)
    versions = [
        await generate(client, headers, {**NOTHING, "personal_data": True}) for _ in range(3)
    ]

    page = await client.get(URL, headers=headers, params={"limit": 1, "offset": 1})

    assert page.status_code == 200
    assert [item["version"] for item in page.json()] == [2]
    assert page.json()[0]["id"] == versions[1]["id"]


async def test_an_empty_summary_is_rejected_and_nothing_is_stored(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    before = await db_session.scalar(select(func.count()).select_from(AuditEvent))

    response = await client.post(URL, headers=headers, json={})

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail[0]["loc"] == ["body", "categories"]
    assert "no tendría información" in detail[0]["msg"]
    assert await db_session.scalar(select(func.count()).select_from(GeneratedSummary)) == 0
    assert await db_session.scalar(select(func.count()).select_from(AuditEvent)) == before

    # A chosen category with no data is empty too.
    empty = await client.post(
        URL, headers=headers, json={"categories": {**NOTHING, "active_treatments": True}}
    )
    assert empty.status_code == 422


async def test_excluding_every_medication_leaves_nothing_to_generate(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    treatment = await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    medication_id = await medication_of(client, headers, treatment)

    response = await client.post(
        URL,
        headers=headers,
        json={
            "categories": {**NOTHING, "current_medications": True},
            "excluded_medication_ids": [medication_id],
        },
    )

    assert response.status_code == 422


async def test_generation_does_not_create_or_change_doses(
    client: AsyncClient, db_session: AsyncSession, clock: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    taken = await client.post(f"/api/v1/doses/{dose['id']}/taken", headers=headers)
    assert taken.status_code == 200
    # Two days later those doses are closed days, so the history has something to count.
    clock(FROZEN_NOW + timedelta(days=2))

    doses_before = await db_session.scalar(select(func.count()).select_from(Dose))
    treatments_before = await db_session.scalar(select(func.count()).select_from(Treatment))
    generated = await generate(client, headers, {**NOTHING, "dose_history": True})

    assert await db_session.scalar(select(func.count()).select_from(Dose)) == doses_before
    assert (
        await db_session.scalar(select(func.count()).select_from(Treatment))
        == treatments_before
    )
    assert generated["dose_history"]["generation_limited_by_consent"] is False
    assert generated["dose_history"]["medications"] == [
        {
            "medication_name": "Enalapril",
            "presentation": "Comprimidos",
            "taken": 1,
            "skipped": 0,
            "postponed": 0,
            "not_registered": 5,
        }
    ]


async def test_a_generated_version_does_not_change_when_later_data_changes(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    generated = await generate(
        client,
        headers,
        {**NOTHING, "current_medications": True, "active_treatments": True},
    )

    await add_treatment(client, headers, name="Sertralina", times=EVERY_8_HOURS)

    stored = await client.get(f"{URL}/{generated['id']}", headers=headers)
    assert stored.status_code == 200
    assert stored.json() == generated
    assert [item["medication_name"] for item in stored.json()["active_treatments"]] == [
        "Enalapril"
    ]

    newer = await generate(
        client,
        headers,
        {**NOTHING, "current_medications": True, "active_treatments": True},
    )
    assert newer["version"] == 2
    assert [item["medication_name"] for item in newer["active_treatments"]] == [
        "Enalapril",
        "Sertralina",
    ]


async def test_another_account_cannot_read_the_version(client: AsyncClient) -> None:
    owner = await register(client, "duenio@example.com")
    other = await register(client, "otra.persona@example.com")
    generated = await generate(client, owner, {**NOTHING, "personal_data": True})

    response = await client.get(f"{URL}/{generated['id']}", headers=other)

    assert response.status_code == 404
    assert response.json()["detail"] == "Resumen no encontrado."
    assert (await client.get(URL, headers=other)).json() == []
    unknown = await client.get(
        f"{URL}/00000000-0000-0000-0000-000000000000", headers=owner
    )
    assert unknown.status_code == 404


async def test_a_generated_version_is_readable_without_a_current_consent(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    generated = await generate(client, headers, {**NOTHING, "personal_data": True})
    revoked = await client.post("/api/v1/consent/revoke", headers=headers, json={})
    assert revoked.status_code == 200

    response = await client.get(f"{URL}/{generated['id']}", headers=headers)

    assert response.status_code == 200
    assert response.json()["personal_data"] == {"full_name": "Synthetic Test User"}


async def test_generation_records_an_audit_event_without_content(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)

    generated = await generate(client, headers, {**NOTHING, "active_treatments": True})

    event = await db_session.scalar(
        select(AuditEvent).where(AuditEvent.action == AuditAction.SUMMARY_GENERATED.value)
    )
    assert event is not None
    assert event.user_id is not None
    assert event.outcome == "success"
    assert event.reason is None
    assert event.resource_type == "summary"
    assert event.resource_id == generated["id"]
    assert "Enalapril" not in str(event.__dict__)


async def test_generation_and_reads_require_authentication(client: AsyncClient) -> None:
    body = {"categories": {**NOTHING, "personal_data": True}}
    assert (await client.post(URL, json=body)).status_code == 401
    assert (await client.get(URL)).status_code == 401
    assert (
        await client.get(f"{URL}/00000000-0000-0000-0000-000000000000")
    ).status_code == 401


async def test_deleting_the_account_removes_the_generated_versions(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await generate(client, headers, {**NOTHING, "personal_data": True})
    assert await db_session.scalar(select(func.count()).select_from(GeneratedSummary)) == 1

    response = await client.post(
        "/api/v1/user-data/deletion",
        headers=headers,
        json={
            "password": "Synthetic#2026",
            "confirmed": True,
            "policy_version": DELETION_POLICY_VERSION,
        },
    )

    assert response.status_code == 200
    assert await db_session.scalar(select(func.count()).select_from(GeneratedSummary)) == 0
