"""Postponing a dose and setting when to remind it again (HU13)."""

from datetime import timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.dose import Dose
from tests.integration.test_dose_api import (  # noqa: F401  set_now is a fixture
    EVERY_8_HOURS,
    FROZEN_NOW,
    TODAY,
    add_treatment,
    agenda,
    register,
    set_now,
)
from tests.integration.test_dose_registration_api import dose_at, taken_url

pytestmark = pytest.mark.usefixtures("set_now")

# The clock is frozen at 21:30 of 12/10 in Buenos Aires (00:30Z of 13/10), so the
# 08:00 dose is overdue and the 23:00 one (02:00Z) is still ahead.
NOW_PLUS_15 = "2026-10-13T00:45:00Z"


def postpone_url(dose_id: int) -> str:
    return f"/api/v1/doses/{dose_id}/postpone"


async def postpone(client: AsyncClient, headers: dict[str, str], dose_id: int, **body: Any) -> Any:
    return await client.post(postpone_url(dose_id), headers=headers, json=body)


async def overdue_dose(client: AsyncClient) -> tuple[dict[str, str], dict[str, Any]]:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    return headers, await dose_at(client, headers, "08:00")


async def upcoming_dose_for(
    client: AsyncClient, email: str = "synthetic.owner@example.com"
) -> tuple[dict[str, str], dict[str, Any]]:
    headers = await register(client, email)
    await add_treatment(client, headers, frequency_hours=24, times=["23:00"])
    return headers, await dose_at(client, headers, "23:00")


async def test_postpones_a_dose_by_some_minutes(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)

    response = await postpone(client, headers, dose["id"], minutes=15)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "postponed"
    assert body["status_label"] == "Pospuesta"
    # Counted from the server's clock when the dose is already overdue.
    assert body["remind_at"] == NOW_PLUS_15
    assert body["registered_at"] == "2026-10-13T00:30:00Z"
    assert body["local_time"] == "08:00"
    shown = await dose_at(client, headers, "08:00")
    assert (shown["status"], shown["remind_at"]) == ("postponed", NOW_PLUS_15)
    others = [d["status"] for d in (await agenda(client, headers, TODAY))["doses"]]
    assert others.count("not_registered") == 2


async def test_postpones_a_dose_at_an_exact_instant(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)

    # 22:00 at -03:00 is 01:00Z: the answer is always in UTC.
    response = await postpone(client, headers, dose["id"], remind_at="2026-10-12T22:00:00-03:00")

    assert response.status_code == 200
    assert response.json()["remind_at"] == "2026-10-13T01:00:00Z"


async def test_postponing_does_not_register_the_dose_as_taken(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, dose = await overdue_dose(client)

    await postpone(client, headers, dose["id"], minutes=15)

    stored = await db_session.get(Dose, dose["id"], populate_existing=True)
    assert stored is not None
    assert stored.status == "postponed"
    assert stored.postponed_until is not None


async def test_a_dose_can_be_postponed_before_it_is_due(client: AsyncClient) -> None:
    """The 23:00 dose (02:00Z) is ahead: the minutes count from its own time."""
    headers, dose = await upcoming_dose_for(client)

    response = await postpone(client, headers, dose["id"], minutes=30)

    assert response.status_code == 200
    assert response.json()["status"] == "postponed"
    assert response.json()["remind_at"] == "2026-10-13T02:30:00Z"


async def test_a_dose_of_a_later_day_can_be_postponed(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "00:00", TODAY + timedelta(days=1))

    response = await postpone(client, headers, dose["id"], minutes=10)

    assert response.status_code == 200
    assert response.json()["remind_at"] == "2026-10-13T03:10:00Z"  # 00:00 in Buenos Aires + 10


async def test_a_postponed_dose_can_be_postponed_again(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)
    await postpone(client, headers, dose["id"], minutes=15)

    response = await postpone(client, headers, dose["id"], minutes=60)

    assert response.status_code == 200
    assert response.json()["status"] == "postponed"
    assert response.json()["remind_at"] == "2026-10-13T01:30:00Z"


async def test_a_postponed_dose_can_still_be_registered_as_taken(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)
    await postpone(client, headers, dose["id"], minutes=15)

    response = await client.post(taken_url(dose["id"]), headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "taken"
    assert body["remind_at"] is None


async def test_a_taken_dose_cannot_be_postponed(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)
    await client.post(taken_url(dose["id"]), headers=headers)

    response = await postpone(client, headers, dose["id"], minutes=15)

    assert response.status_code == 409
    assert response.json()["detail"] == "Esta toma ya está registrada, no se puede posponer."
    assert (await dose_at(client, headers, "08:00"))["status"] == "taken"


async def test_a_skipped_dose_cannot_be_postponed(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)
    await client.post(f"/api/v1/doses/{dose['id']}/skipped", headers=headers)

    response = await postpone(client, headers, dose["id"], minutes=15)

    assert response.status_code == 409
    assert (await dose_at(client, headers, "08:00"))["status"] == "skipped"


async def test_the_reminder_must_be_after_now_and_after_the_dose(client: AsyncClient) -> None:
    headers, overdue = await overdue_dose(client)
    now = await postpone(client, headers, overdue["id"], remind_at="2026-10-13T00:30:00Z")
    past = await postpone(client, headers, overdue["id"], remind_at="2026-10-12T20:00:00Z")

    other_headers, upcoming = await upcoming_dose_for(client, "synthetic.other@example.com")
    # After now, but before the 02:00Z dose: that is not postponing it.
    before_dose = await postpone(
        client, other_headers, upcoming["id"], remind_at="2026-10-13T01:00:00Z"
    )

    for response in (now, past, before_dose):
        assert response.status_code == 422
        error = response.json()["detail"][0]
        assert error["loc"] == ["body", "remind_at"]
        assert error["msg"] == (
            "El nuevo recordatorio tiene que ser posterior al horario de la toma y a este momento."
        )
    assert (await dose_at(client, headers, "08:00"))["status"] == "not_registered"


async def test_the_reminder_cannot_be_more_than_24_hours_away(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)

    too_far = await postpone(client, headers, dose["id"], remind_at="2026-10-14T00:31:00Z")
    limit = await postpone(client, headers, dose["id"], remind_at="2026-10-14T00:30:00Z")

    assert too_far.status_code == 422
    error = too_far.json()["detail"][0]
    assert error["loc"] == ["body", "remind_at"]
    assert error["msg"] == "Solo se puede posponer hasta 24 horas."
    assert limit.status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"minutes": 15, "remind_at": "2026-10-13T01:00:00Z"},
        {"remind_at": "2026-10-13T01:00:00"},
        {"minutes": 0},
        {"minutes": 1441},
        {"minutes": 15, "status": "taken"},
    ],
    ids=["nothing", "both", "naive-instant", "zero", "over-a-day", "extra-field"],
)
async def test_an_invalid_body_is_refused(client: AsyncClient, body: dict[str, Any]) -> None:
    headers, dose = await overdue_dose(client)

    response = await postpone(client, headers, dose["id"], **body)

    assert response.status_code == 422
    assert (await dose_at(client, headers, "08:00"))["status"] == "not_registered"


async def test_records_an_audit_event_without_content(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Medicamento Auditado", times=EVERY_8_HOURS)
    dose = await dose_at(client, headers, "08:00")

    await postpone(client, headers, dose["id"], minutes=15)

    event = await db_session.scalar(select(AuditEvent).where(AuditEvent.action == "dose_postponed"))
    assert event is not None
    assert (event.resource_type, event.resource_id) == ("dose", str(dose["id"]))
    assert "Medicamento Auditado" not in str(vars(event))


async def test_doses_of_other_accounts_and_missing_ones_are_not_found(
    client: AsyncClient,
) -> None:
    owner, dose = await overdue_dose(client)
    other = await register(client, "synthetic.other@example.com")

    for dose_id in (dose["id"], 999_999):
        response = await postpone(client, other, dose_id, minutes=15)
        assert response.status_code == 404
        assert response.json()["detail"] == "Toma no encontrada."
    assert (await dose_at(client, owner, "08:00"))["status"] == "not_registered"


async def test_requires_a_standing_consent(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)
    await client.post("/api/v1/consent/revoke", headers=headers)

    response = await postpone(client, headers, dose["id"], minutes=15)

    assert response.status_code == 403
    assert response.json()["code"] == "consent_required"
    assert (await dose_at(client, headers, "08:00"))["status"] == "not_registered"


async def test_requires_authentication(client: AsyncClient) -> None:
    response = await client.post(postpone_url(1), json={"minutes": 15})

    assert response.status_code == 401


async def test_changing_the_times_replaces_a_future_postponed_dose(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=24, times=["23:00"])
    dose = await dose_at(client, headers, "23:00")
    await postpone(client, headers, dose["id"], minutes=30)

    response = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule", headers=headers, json={"times": ["22:00"]}
    )

    assert response.status_code == 200
    # The 23:00 turn no longer exists: keeping it would leave two doses (and two
    # reminders) for one turn of the treatment.
    today = (await agenda(client, headers, TODAY))["doses"]
    assert [(d["local_time"], d["status"]) for d in today] == [("22:00", "not_registered")]


async def test_changing_the_times_keeps_an_overdue_postponed_dose(client: AsyncClient) -> None:
    headers, dose = await overdue_dose(client)
    await postpone(client, headers, dose["id"], minutes=30)
    treatment_id = dose["treatment_id"]

    response = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule",
        headers=headers,
        json={"times": ["09:00", "17:00", "01:00"]},
    )

    assert response.status_code == 200
    # Its time already went by: it is part of the day as it happened.
    kept = await dose_at(client, headers, "08:00")
    assert (kept["id"], kept["status"]) == (dose["id"], "postponed")


@pytest.mark.parametrize(
    "values",
    [
        {"status": "postponed", "registered_at": FROZEN_NOW},
        {"status": "taken", "registered_at": FROZEN_NOW, "postponed_until": FROZEN_NOW},
        {"postponed_until": FROZEN_NOW},
    ],
    ids=["postponed-without-reminder", "taken-with-reminder", "unregistered-with-reminder"],
)
async def test_the_database_refuses_an_inconsistent_reminder(
    client: AsyncClient, db_session: AsyncSession, values: dict[str, Any]
) -> None:
    _, dose = await overdue_dose(client)

    with pytest.raises(IntegrityError):
        await db_session.execute(update(Dose).where(Dose.id == dose["id"]).values(**values))
    await db_session.rollback()


@pytest.mark.parametrize(
    "remind_at",
    ["0001-01-01T00:30:00+14:00", "9999-12-31T23:00:00-05:00", "9999-12-31T23:59:59Z"],
)
async def test_an_instant_outside_the_calendar_is_a_422_not_a_500(
    client: AsyncClient, remind_at: str
) -> None:
    """BACKEND-8: converting these to UTC overflows; the API answers like any other limit."""
    headers, dose = await overdue_dose(client)

    response = await postpone(client, headers, dose["id"], remind_at=remind_at)

    assert response.status_code == 422
    assert "24 horas" in response.text
