"""What a summary would include (HU25): only what the person chooses, shown first."""

from datetime import datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.dose import Dose
from app.schemas.summary import MAX_EXCLUDED_MEDICATIONS
from app.services import summary_service
from tests.integration.test_dose_api import (
    EVERY_8_HOURS,
    FROZEN_NOW,
    TODAY,
    SetNow,
    add_treatment,
    register,
)
from tests.integration.test_dose_api import set_now as set_now
from tests.integration.test_dose_registration_api import dose_at

URL = "/api/v1/summaries/preview"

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
    """The frozen clock of the doses, also for what the summary reads."""

    def freeze(value: datetime) -> None:
        set_now(value)
        monkeypatch.setattr(summary_service, "utc_now", lambda: value)

    freeze(FROZEN_NOW)
    return freeze


pytestmark = pytest.mark.usefixtures("clock")


async def preview(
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
    assert response.status_code == 200, response.text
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


async def test_nothing_is_included_unless_it_is_chosen(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)

    body = await preview(client, headers)

    assert body["selection"] == {"categories": NOTHING, "excluded_medication_ids": []}
    assert body["medications"] == []
    assert (
        body["personal_data"],
        body["current_medications"],
        body["active_treatments"],
        body["recent_treatments"],
        body["dose_history"],
    ) == (None, None, None, None, None)
    assert body["is_empty"] is True
    assert (body["today"], body["timezone"]) == ("2026-10-12", "America/Argentina/Buenos_Aires")


async def test_each_chosen_category_shows_what_it_would_share(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    await add_medication(client, headers, "Antihistamínico Demo")

    body = await preview(client, headers, {**NOTHING, "personal_data": True})
    assert body["personal_data"] == {"full_name": "Synthetic Test User"}
    assert body["current_medications"] is None
    assert body["is_empty"] is False

    body = await preview(client, headers, {**NOTHING, "current_medications": True})
    assert body["personal_data"] is None
    assert body["current_medications"] == [
        {"name": "Antihistamínico Demo", "presentation": "Gotas"},
        {"name": "Enalapril", "presentation": "Comprimidos"},
    ]

    body = await preview(client, headers, {**NOTHING, "active_treatments": True})
    assert body["active_treatments"] == [
        {
            "medication_name": "Enalapril",
            "presentation": "Comprimidos",
            "quantity": "1.000",
            "schedule_type": "fixed",
            "frequency_hours": 8,
            "times": ["00:00", "08:00", "16:00"],
            "start_date": "2026-10-07",
            "end_date": None,
            "is_continuous": True,
        }
    ]
    # Only the medications that the chosen categories name can be left out.
    assert [medication["name"] for medication in body["medications"]] == ["Enalapril"]


async def test_recent_treatments_are_the_ones_that_ended_in_the_last_90_days(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Activo")
    await add_treatment(
        client, headers, name="Reciente A",
        start_date=TODAY - timedelta(days=20), end_date=TODAY - timedelta(days=10),
    )
    await add_treatment(
        client, headers, name="Reciente B",
        start_date=TODAY - timedelta(days=20), end_date=TODAY - timedelta(days=1),
    )
    await add_treatment(
        client, headers, name="Viejo",
        start_date=TODAY - timedelta(days=200), end_date=TODAY - timedelta(days=91),
    )
    await add_treatment(
        client, headers, name="Termina hoy",
        start_date=TODAY - timedelta(days=3), end_date=TODAY,
    )

    body = await preview(
        client, headers, {**NOTHING, "active_treatments": True, "recent_treatments": True}
    )

    assert [item["medication_name"] for item in body["recent_treatments"]] == [
        "Reciente B",
        "Reciente A",
    ]
    assert [item["medication_name"] for item in body["active_treatments"]] == [
        "Activo",
        "Termina hoy",
    ]


async def test_a_deleted_medication_is_not_current_but_its_finished_treatment_is(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    finished = await add_treatment(
        client, headers, name="Amoxicilina",
        start_date=TODAY - timedelta(days=12), end_date=TODAY - timedelta(days=5),
    )
    medication_id = await medication_of(client, headers, finished)
    deleted = await client.delete(f"/api/v1/medications/{medication_id}", headers=headers)
    assert deleted.status_code == 204

    body = await preview(
        client, headers, {**NOTHING, "current_medications": True, "recent_treatments": True}
    )

    assert body["current_medications"] == []
    assert [item["medication_name"] for item in body["recent_treatments"]] == ["Amoxicilina"]


async def test_a_left_out_medication_takes_its_treatments_and_doses_with_it(
    client: AsyncClient, clock: SetNow
) -> None:
    headers = await register(client)
    kept = await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    hidden = await add_treatment(client, headers, name="Sertralina", times=EVERY_8_HOURS)
    hidden_id = await medication_of(client, headers, hidden)
    clock(FROZEN_NOW + timedelta(days=1))

    body = await preview(client, headers, EVERYTHING, excluded=[hidden_id, hidden_id])

    assert body["selection"]["excluded_medication_ids"] == [hidden_id]
    assert body["medications"] == [
        {
            "id": await medication_of(client, headers, kept),
            "name": "Enalapril",
            "presentation": "Comprimidos",
            "included": True,
        },
        {"id": hidden_id, "name": "Sertralina", "presentation": "Comprimidos", "included": False},
    ]
    shown = (
        body["current_medications"],
        body["active_treatments"],
        body["dose_history"]["medications"],
    )
    assert "Sertralina" not in str(shown)
    assert all("Enalapril" in str(section) for section in shown)


async def test_dose_history_counts_the_last_30_closed_days_by_medication(
    client: AsyncClient, clock: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    taken = await dose_at(client, headers, "08:00")
    skipped = await dose_at(client, headers, "16:00")
    await client.post(f"/api/v1/doses/{taken['id']}/taken", headers=headers)
    await client.post(
        f"/api/v1/doses/{skipped['id']}/skipped",
        headers=headers,
        json={"reason": "other", "note": "Algo privado"},
    )

    # Today's doses are not closed yet.
    body = await preview(client, headers, {**NOTHING, "dose_history": True})
    assert body["dose_history"] == {
        "start_date": "2026-09-12",
        "end_date": "2026-10-11",
        "generation_limited_by_consent": False,
        "medications": [],
    }
    assert body["is_empty"] is True

    # The next day, nobody opened the agenda: the summary still counts every dose.
    clock(FROZEN_NOW + timedelta(days=2))
    body = await preview(client, headers, {**NOTHING, "dose_history": True})

    assert (body["dose_history"]["start_date"], body["dose_history"]["end_date"]) == (
        "2026-09-14",
        "2026-10-13",
    )
    assert body["dose_history"]["medications"] == [
        {
            "medication_name": "Enalapril",
            "presentation": "Comprimidos",
            "taken": 1,
            "skipped": 1,
            "postponed": 0,
            "not_registered": 4,
        }
    ]
    # Counts only: never the reason or the note of an omission.
    assert "Algo privado" not in str(body)


async def test_only_the_account_own_information_appears(client: AsyncClient) -> None:
    other = await register(client, "otra.cuenta@example.com")
    other_treatment = await add_treatment(client, other, name="Ajeno", times=EVERY_8_HOURS)
    other_medication = await medication_of(client, other, other_treatment)
    headers = await register(client)
    await add_treatment(client, headers, name="Propio", times=EVERY_8_HOURS)

    body = await preview(client, headers, EVERYTHING, excluded=[other_medication])

    assert "Ajeno" not in str(body)
    assert [medication["name"] for medication in body["medications"]] == ["Propio"]
    assert all(medication["included"] for medication in body["medications"])


async def test_previewing_does_not_record_a_summary_audit_event(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    before = await db_session.scalar(select(func.count()).select_from(AuditEvent))

    await preview(client, headers, EVERYTHING)

    assert await db_session.scalar(select(func.count()).select_from(AuditEvent)) == before


async def test_the_preview_is_readable_without_a_current_consent(
    client: AsyncClient, db_session: AsyncSession, clock: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    revoked = await client.post("/api/v1/consent/revoke", headers=headers, json={})
    assert revoked.status_code == 200

    before = await db_session.scalar(select(func.count()).select_from(Dose))
    clock(FROZEN_NOW + timedelta(days=30))
    body = await preview(
        client, headers, {**NOTHING, "active_treatments": True, "dose_history": True}
    )

    assert [item["medication_name"] for item in body["active_treatments"]] == ["Enalapril"]
    assert body["dose_history"]["generation_limited_by_consent"] is True
    assert await db_session.scalar(select(func.count()).select_from(Dose)) == before


@pytest.mark.parametrize(
    "selection",
    [
        {"categories": {"diagnosis": True}},
        {"categories": {"personal_data": "true"}},
        {"excluded_medication_ids": [0]},
        {"excluded_medication_ids": ["uno"]},
        {"excluded_medication_ids": list(range(1, MAX_EXCLUDED_MEDICATIONS + 2))},
        {"share_now": True},
    ],
)
async def test_an_invalid_selection_is_a_422(
    client: AsyncClient, selection: dict[str, Any]
) -> None:
    headers = await register(client)

    response = await client.post(URL, headers=headers, json=selection)

    assert response.status_code == 422


async def test_the_preview_needs_a_session(client: AsyncClient) -> None:
    response = await client.post(URL, json={})

    assert response.status_code == 401


async def test_excluded_medications_do_not_use_up_the_row_limit(client: AsyncClient) -> None:
    """Audit 09/11: the 100-row limit was applied before the exclusion, so a
    medication past the first 100 never showed, not even after excluding others."""
    headers = await register(client)
    ids = [await add_medication(client, headers, f"Med {number:03d}") for number in range(105)]

    full = await preview(client, headers, EVERYTHING)
    assert len(full["current_medications"]) == 100
    assert full["truncated_sections"] == ["current_medications"]

    without_first = await preview(client, headers, EVERYTHING, excluded=ids[:10])
    names = [medication["name"] for medication in without_first["current_medications"]]
    assert names == [f"Med {number:03d}" for number in range(10, 105)]
    assert without_first["truncated_sections"] == []
    # The excluded ones are still offered, to include them again.
    choices = {choice["id"]: choice["included"] for choice in without_first["medications"]}
    assert len(choices) == 105
    assert [choices[medication_id] for medication_id in ids[:10]] == [False] * 10
