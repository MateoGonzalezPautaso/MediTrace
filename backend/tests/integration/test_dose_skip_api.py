"""Registering a dose as skipped, with an optional reason (HU14)."""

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
from tests.integration.test_dose_registration_api import dose_at, taken_url

pytestmark = pytest.mark.usefixtures("set_now")


def skipped_url(dose_id: int) -> str:
    return f"/api/v1/doses/{dose_id}/skipped"


async def skip(
    client: AsyncClient, headers: dict[str, str], dose_id: int, body: dict[str, Any] | None = None
) -> Any:
    return await client.post(skipped_url(dose_id), headers=headers, json=body)


async def test_registers_a_dose_as_skipped_without_a_reason(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    response = await client.post(skipped_url(dose["id"]), headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["status_label"]) == ("skipped", "Omitida")
    assert body["registered_at"] == "2026-10-13T00:30:00Z"
    assert (body["skip_reason"], body["skip_reason_label"], body["skip_note"]) == (None, None, None)


@pytest.mark.parametrize(
    ("reason", "label"),
    [
        ("forgot", "Me la olvidé"),
        ("not_available", "No la tenía"),
        ("unwanted_effect", "Efecto no deseado"),
        ("professional_advice", "Indicación profesional"),
    ],
)
async def test_the_reason_can_be_read_later(client: AsyncClient, reason: str, label: str) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    await skip(client, headers, dose["id"], {"reason": reason})

    shown = await dose_at(client, headers, "08:00")
    assert (shown["status"], shown["skip_reason"], shown["skip_reason_label"]) == (
        "skipped",
        reason,
        label,
    )


async def test_other_reason_keeps_the_text_the_person_wrote(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    response = await skip(
        client, headers, dose["id"], {"reason": "other", "note": "  Estaba de viaje  "}
    )

    assert response.status_code == 200
    shown = await dose_at(client, headers, "08:00")
    assert (shown["skip_reason_label"], shown["skip_note"]) == ("Otro", "Estaba de viaje")


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ({"reason": "other"}, "Contá el motivo o elegí otra opción."),
        ({"reason": "other", "note": "   "}, "Contá el motivo o elegí otra opción."),
        ({"reason": "forgot", "note": "Texto"}, "Escribí un motivo solo si elegís «Otro»."),
        ({"note": "Texto"}, "Escribí un motivo solo si elegís «Otro»."),
        ({"reason": "other", "note": "x" * 201}, "Debe tener como máximo 200 caracteres."),
    ],
)
async def test_invalid_reasons_are_refused(
    client: AsyncClient, body: dict[str, Any], message: str
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    response = await skip(client, headers, dose["id"], body)

    assert response.status_code == 422
    issue = response.json()["detail"][0]
    assert (issue["loc"], issue["msg"]) == (["body", "note"], message)
    assert (await dose_at(client, headers, "08:00"))["status"] == "not_registered"


async def test_an_unknown_reason_is_refused(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    response = await skip(client, headers, dose["id"], {"reason": "diagnosis"})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "reason"]


async def test_records_an_audit_event_without_the_reason(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Medicamento Auditado", times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    await skip(client, headers, dose["id"], {"reason": "other", "note": "Motivo sintético"})

    event = await db_session.scalar(select(AuditEvent).where(AuditEvent.action == "dose_skipped"))
    assert event is not None
    assert (event.resource_type, event.resource_id) == ("dose", str(dose["id"]))
    stored = str(vars(event))
    assert "Motivo sintético" not in stored and "Medicamento Auditado" not in stored


async def test_a_skipped_dose_is_not_taken_and_can_be_corrected(client: AsyncClient) -> None:
    """Registering the other state replaces the record: a dose is taken or skipped, not both."""
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    await client.post(taken_url(dose["id"]), headers=headers)

    skipped = (await skip(client, headers, dose["id"], {"reason": "forgot"})).json()
    assert skipped["status"] == "skipped"

    taken = (await client.post(taken_url(dose["id"]), headers=headers)).json()
    assert taken["status"] == "taken"
    assert (taken["skip_reason"], taken["skip_note"]) == (None, None)


async def test_a_postponed_dose_can_be_skipped_and_loses_its_reminder(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    postponed = await client.post(
        f"/api/v1/doses/{dose['id']}/postpone", headers=headers, json={"minutes": 30}
    )
    assert postponed.json()["remind_at"] is not None

    response = await skip(client, headers, dose["id"], {"reason": "forgot"})

    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["remind_at"], body["skip_reason"]) == ("skipped", None, "forgot")
    stored = await db_session.scalar(select(Dose).where(Dose.id == dose["id"]))
    assert stored is not None and stored.postponed_until is None


async def test_skipping_it_twice_is_refused(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    await skip(client, headers, dose["id"], {"reason": "forgot"})

    response = await skip(client, headers, dose["id"], {"reason": "not_available"})

    assert response.status_code == 409
    assert response.json()["detail"] == "Esta toma ya está registrada como omitida."
    assert (await dose_at(client, headers, "08:00"))["skip_reason"] == "forgot"


async def test_a_dose_of_a_later_day_cannot_be_skipped(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "00:00", TODAY + timedelta(days=1))

    response = await skip(client, headers, dose["id"])

    assert response.status_code == 409
    assert response.json()["detail"] == FUTURE_DOSE_DETAIL
    stored = await db_session.get(Dose, dose["id"], populate_existing=True)
    assert stored is not None and stored.status == "not_registered"


async def test_doses_without_a_record_stay_not_registered(client: AsyncClient) -> None:
    """At 21:30 the 08:00 and 16:00 doses are past and unregistered: none becomes skipped."""
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    doses = (await agenda(client, headers, TODAY))["doses"]

    assert [(dose["local_time"], dose["status"]) for dose in doses] == [
        ("00:00", "not_registered"),
        ("08:00", "not_registered"),
        ("16:00", "not_registered"),
    ]


async def test_doses_of_other_accounts_are_not_found(client: AsyncClient) -> None:
    owner = await register(client)
    await add_treatment(client, owner, times=EVERY_8_HOURS)
    dose = await dose_at(client, owner, "08:00")
    other = await register(client, "synthetic.other@example.com")

    for dose_id in (dose["id"], 999_999):
        response = await skip(client, other, dose_id)
        assert response.status_code == 404
        assert response.json()["detail"] == "Toma no encontrada."
    assert (await dose_at(client, owner, "08:00"))["status"] == "not_registered"


async def test_requires_a_standing_consent(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")
    await client.post("/api/v1/consent/revoke", headers=headers)

    response = await skip(client, headers, dose["id"])

    assert response.status_code == 403
    assert response.json()["code"] == "consent_required"


async def test_requires_authentication(client: AsyncClient) -> None:
    assert (await client.post(skipped_url(1))).status_code == 401
