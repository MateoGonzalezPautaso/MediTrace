"""Registering what happened with a dose: taken (HU12)."""

from datetime import timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.dose import Dose
from app.services.dose_service import FUTURE_DOSE_DETAIL
from tests.integration.test_dose_api import (  # noqa: F401  set_now is a fixture
    EVERY_8_HOURS,
    TODAY,
    add_treatment,
    agenda,
    register,
    set_now,
)

pytestmark = pytest.mark.usefixtures("set_now")


def taken_url(dose_id: int) -> str:
    return f"/api/v1/doses/{dose_id}/taken"


async def dose_at(
    client: AsyncClient, headers: dict[str, str], local_time: str, day: Any = TODAY
) -> dict[str, Any]:
    doses = (await agenda(client, headers, day))["doses"]
    return next(dose for dose in doses if dose["local_time"] == local_time)


async def test_registers_a_dose_as_taken_with_the_time_of_the_record(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "taken"
    assert body["status_label"] == "Realizada"
    # The server's clock (frozen at 21:30 in Buenos Aires), not one sent by the client.
    assert body["registered_at"] == "2026-10-13T00:30:00Z"
    assert body["local_time"] == "08:00"
    shown = await dose_at(client, headers, "08:00")
    assert (shown["status"], shown["registered_at"]) == ("taken", "2026-10-13T00:30:00Z")
    others = [d["status"] for d in (await agenda(client, headers, TODAY))["doses"]]
    assert others.count("not_registered") == 2


async def test_records_an_audit_event_without_content(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Medicamento Auditado", times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    await client.post(taken_url(dose["id"]), headers=headers)

    event = await db_session.scalar(select(AuditEvent).where(AuditEvent.action == "dose_taken"))
    assert event is not None
    assert (event.resource_type, event.resource_id) == ("dose", str(dose["id"]))
    assert "Medicamento Auditado" not in str(vars(event))


async def test_a_dose_up_to_an_hour_ahead_can_be_registered(client: AsyncClient) -> None:
    """At 21:30 the 22:30 dose is still ahead, but taking it a bit early is common."""
    headers = await register(client)
    await add_treatment(client, headers, frequency_hours=24, times=["22:30"])
    dose = await dose_at(client, headers, "22:30")

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 200
    assert dose["registrable_from"] == "2026-10-13T00:30:00Z"


async def test_a_dose_more_than_an_hour_ahead_cannot_be_registered(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """At 21:30 the 23:00 dose of today is still a guess."""
    headers = await register(client)
    await add_treatment(client, headers, frequency_hours=24, times=["23:00"])
    dose = await dose_at(client, headers, "23:00")

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == FUTURE_DOSE_DETAIL
    stored = await db_session.get(Dose, dose["id"], populate_existing=True)
    assert stored is not None and stored.status == "not_registered"


async def test_a_dose_of_an_earlier_day_can_be_registered(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "16:00")

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 200


async def test_a_dose_of_a_later_day_cannot_be_registered(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "00:00", TODAY + timedelta(days=1))

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == FUTURE_DOSE_DETAIL
    stored = await db_session.get(Dose, dose["id"], populate_existing=True)
    assert stored is not None and stored.status == "not_registered"


async def test_registering_it_twice_is_refused(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    await client.post(taken_url(dose["id"]), headers=headers)

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == "Esta toma ya está registrada como realizada."


async def test_doses_of_other_accounts_and_missing_ones_are_not_found(
    client: AsyncClient,
) -> None:
    owner = await register(client)
    await add_treatment(client, owner, times=EVERY_8_HOURS)
    dose = await dose_at(client, owner, "08:00")
    other = await register(client, "synthetic.other@example.com")

    for dose_id in (dose["id"], 999_999):
        response = await client.post(taken_url(dose_id), headers=other)
        assert response.status_code == 404
        assert response.json()["detail"] == "Toma no encontrada."
    assert (await dose_at(client, owner, "08:00"))["status"] == "not_registered"


async def test_requires_a_standing_consent(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    await client.post("/api/v1/consent/revoke", headers=headers)

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 403
    assert response.json()["code"] == "consent_required"
    assert (await dose_at(client, headers, "08:00"))["status"] == "not_registered"


async def test_requires_authentication(client: AsyncClient) -> None:
    assert (await client.post(taken_url(1))).status_code == 401


async def test_changing_the_times_keeps_a_taken_dose_as_its_turn(client: AsyncClient) -> None:
    """Taken at 21:30 ahead of 22:15; moving the time to 22:00 adds no second dose."""
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=24, times=["22:15"])
    dose = await dose_at(client, headers, "22:15")
    assert (await client.post(taken_url(dose["id"]), headers=headers)).status_code == 200

    response = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule", headers=headers, json={"times": ["22:00"]}
    )

    assert response.status_code == 200
    today = (await agenda(client, headers, TODAY))["doses"]
    assert [(d["local_time"], d["status"]) for d in today] == [("22:15", "taken")]
    tomorrow = (await agenda(client, headers, TODAY + timedelta(days=1)))["doses"]
    assert [(d["local_time"], d["status"]) for d in tomorrow] == [("22:00", "not_registered")]
