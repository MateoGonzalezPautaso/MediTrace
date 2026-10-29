"""Modificar un tratamiento sin alterar lo ya registrado (HU09).

The future doses follow the new configuration; the registered ones and the past
ones stay exactly as they were. Nothing clinical is decided here.
"""

from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import timezone as timezone_module
from app.core.privacy import POLICY_VERSION
from app.models.dose import Dose
from app.models.treatment import Treatment
from app.models.treatment_schedule import TreatmentSchedule
from app.services import dose_service

URL = "/api/v1/treatments"
ACTIVITY = "/api/v1/auth/me/activity"
# 21:30 of 12/10 in Buenos Aires, when the server (UTC) is already on 13/10.
FROZEN_NOW = datetime(2026, 10, 13, 0, 30, tzinfo=timezone.utc)
TODAY = date(2026, 10, 12)
EVERY_8_HOURS = ["08:00", "16:00", "00:00"]

SetNow = Callable[[datetime], None]


@pytest.fixture(autouse=True)
def set_now(monkeypatch: pytest.MonkeyPatch) -> SetNow:
    """Freeze the clock the account calendar and the dose generation read."""

    def freeze(value: datetime) -> None:
        monkeypatch.setattr(timezone_module, "utc_now", lambda: value)
        monkeypatch.setattr(dose_service, "utc_now", lambda: value)

    freeze(FROZEN_NOW)
    return freeze


async def register(
    client: AsyncClient, email: str = "synthetic.owner@example.com"
) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Synthetic Test User",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']['access_token']}"}


async def add_medication(
    client: AsyncClient, headers: dict[str, str], name: str = "Medicamento Demo"
) -> int:
    response = await client.post(
        "/api/v1/medications", headers=headers, json={"name": name, "presentation": "Comprimidos"}
    )
    assert response.status_code == 201
    return response.json()["id"]


async def add_treatment(
    client: AsyncClient,
    headers: dict[str, str],
    *,
    medication_id: int | None = None,
    frequency_hours: int = 8,
    times: list[str] | None = EVERY_8_HOURS,
    start_date: date = TODAY - timedelta(days=5),
    end_date: date | None = None,
) -> int:
    if medication_id is None:
        medication_id = await add_medication(client, headers)
    response = await client.post(
        URL,
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": "1",
            "frequency_hours": frequency_hours,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat() if end_date else None,
            "is_continuous": end_date is None,
        },
    )
    assert response.status_code == 201
    treatment_id: int = response.json()["id"]
    if times is not None:
        schedule = await client.put(
            f"{URL}/{treatment_id}/schedule", headers=headers, json={"times": times}
        )
        assert schedule.status_code == 200
    return treatment_id


async def patch(
    client: AsyncClient, headers: dict[str, str], treatment_id: int, payload: dict[str, Any]
) -> Any:
    return await client.patch(f"{URL}/{treatment_id}", headers=headers, json=payload)


async def schedule(
    client: AsyncClient, headers: dict[str, str], treatment_id: int
) -> dict[str, Any]:
    response = await client.get(f"{URL}/{treatment_id}/schedule", headers=headers)
    assert response.status_code == 200
    body: dict[str, Any] = response.json()
    return body


async def agenda(client: AsyncClient, headers: dict[str, str], day: date) -> dict[str, Any]:
    response = await client.get("/api/v1/doses", headers=headers, params={"date": day.isoformat()})
    assert response.status_code == 200
    body: dict[str, Any] = response.json()
    return body


def local_times(body: dict[str, Any]) -> list[str]:
    return [dose["local_time"] for dose in body["doses"]]


# --- Partial change ---------------------------------------------------------


async def test_updates_only_the_fields_sent(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers)

    response = await patch(client, headers, treatment_id, {"quantity": "2"})

    assert response.status_code == 200
    body = response.json()
    assert Decimal(body["quantity"]) == Decimal("2")
    assert body["frequency_hours"] == 8
    assert body["start_date"] == (TODAY - timedelta(days=5)).isoformat()
    assert body["is_continuous"] is True
    # Same shape as the detail.
    detail = await client.get(f"{URL}/{treatment_id}", headers=headers)
    assert detail.json() == body
    db_session.expunge_all()
    saved = await db_session.scalar(select(Treatment).where(Treatment.id == treatment_id))
    assert saved is not None
    assert saved.quantity == Decimal("2")
    assert saved.frequency_hours == 8


async def test_changes_the_medication(client: AsyncClient) -> None:
    headers = await register(client)
    first = await add_medication(client, headers, "Medicamento A")
    second = await add_medication(client, headers, "Medicamento B")
    treatment_id = await add_treatment(client, headers, medication_id=first)

    response = await patch(client, headers, treatment_id, {"medication_id": second})

    assert response.status_code == 200
    assert response.json()["medication"]["name"] == "Medicamento B"


async def test_switches_between_a_period_and_a_continuous_treatment(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, end_date=TODAY + timedelta(days=5))

    to_continuous = await patch(
        client, headers, treatment_id, {"is_continuous": True, "end_date": None}
    )
    assert to_continuous.status_code == 200
    assert to_continuous.json()["is_continuous"] is True
    assert to_continuous.json()["end_date"] is None

    back_to_period = await patch(
        client,
        headers,
        treatment_id,
        {"is_continuous": False, "end_date": (TODAY + timedelta(days=3)).isoformat()},
    )
    assert back_to_period.status_code == 200
    assert back_to_period.json()["end_date"] == (TODAY + timedelta(days=3)).isoformat()


# --- Validation -------------------------------------------------------------


async def test_rejects_an_empty_body(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=None)

    response = await patch(client, headers, treatment_id, {})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error == {
        "type": "value_error",
        "loc": ["body"],
        "msg": "Indicá al menos un campo para modificar.",
    }


@pytest.mark.parametrize(
    "field",
    ["medication_id", "quantity", "frequency_hours", "start_date", "is_continuous", "times"],
)
async def test_rejects_explicit_nulls(client: AsyncClient, field: str) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers)

    response = await patch(client, headers, treatment_id, {field: None})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["msg"] == "Este campo no puede ser nulo."
    assert error["loc"] == ["body", field]
    # Nothing was written.
    detail = await client.get(f"{URL}/{treatment_id}", headers=headers)
    assert Decimal(detail.json()["quantity"]) == Decimal("1")


async def test_rejects_an_unknown_field(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=None)

    response = await patch(client, headers, treatment_id, {"is_active": True})

    assert response.status_code == 422
    assert response.json()["detail"][0]["type"] == "extra_forbidden"


@pytest.mark.parametrize(
    ("payload", "message", "loc"),
    [
        (
            {"is_continuous": True},
            "Un tratamiento continuo no puede tener fecha de finalización.",
            ["body", "end_date"],
        ),
        (
            {"end_date": (TODAY - timedelta(days=30)).isoformat()},
            "La fecha de finalización no puede ser anterior a la de inicio.",
            ["body", "end_date"],
        ),
        (
            {"end_date": "2101-01-01"},
            "Ingresá una fecha entre el año 2000 y el 2100.",
            ["body", "end_date"],
        ),
    ],
)
async def test_duration_is_checked_against_the_resulting_state(
    client: AsyncClient, payload: dict[str, Any], message: str, loc: list[str]
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, end_date=TODAY + timedelta(days=5))

    response = await patch(client, headers, treatment_id, payload)

    assert response.status_code == 422
    assert {"msg": message, "loc": loc} in [
        {"msg": error["msg"], "loc": error["loc"]} for error in response.json()["detail"]
    ]


async def test_a_continuous_treatment_cannot_lose_its_end_silently(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=None)

    response = await patch(client, headers, treatment_id, {"is_continuous": False})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "end_date"]
    assert error["msg"] == "Indicá una fecha de finalización o establecé que es continuo."


# --- Frequency and times stay coherent --------------------------------------


async def test_frequency_change_alone_that_mismatches_the_times_is_rejected(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    response = await patch(client, headers, treatment_id, {"frequency_hours": 12})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "times"]
    assert "cada 12 horas" in error["msg"]
    # The schedule was left as it was.
    assert (await schedule(client, headers, treatment_id))["times"] == ["00:00", "08:00", "16:00"]


async def test_frequency_and_times_changed_together_are_accepted(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    response = await patch(
        client, headers, treatment_id, {"frequency_hours": 12, "times": ["06:00", "18:00"]}
    )

    assert response.status_code == 200
    assert await schedule(client, headers, treatment_id) == {
        "treatment_id": treatment_id,
        "frequency_hours": 12,
        "times": ["06:00", "18:00"],
        "required_times": 2,
    }


async def test_changing_only_the_times_replaces_the_schedule(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    response = await patch(client, headers, treatment_id, {"times": ["06:00", "14:00", "22:00"]})

    assert response.status_code == 200
    body = await schedule(client, headers, treatment_id)
    assert body["frequency_hours"] == 8
    assert body["times"] == ["06:00", "14:00", "22:00"]
    assert await db_session.scalar(select(func.count(TreatmentSchedule.id))) == 3


async def test_an_interval_that_does_not_repeat_daily_takes_one_time(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    response = await patch(
        client, headers, treatment_id, {"frequency_hours": 5, "times": ["07:00"]}
    )

    assert response.status_code == 200
    assert (await schedule(client, headers, treatment_id))["required_times"] == 1


@pytest.mark.parametrize("times", [[], ["08:00", "08:00"], ["08:00", "09:00", "10:00"]])
async def test_invalid_times_are_reported_at_the_times_field(
    client: AsyncClient, times: list[str]
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    response = await patch(client, headers, treatment_id, {"times": times})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "times"]
    assert all("input" not in item for item in response.json()["detail"])


async def test_spacing_is_checked_when_frequency_and_times_change(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    response = await patch(
        client, headers, treatment_id, {"frequency_hours": 12, "times": ["08:00", "10:00"]}
    )

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "times"]
    assert "separados cada 12 horas" in error["msg"]


# --- The doses follow the change --------------------------------------------


def shown(body: dict[str, Any]) -> list[tuple[str, str, Decimal]]:
    """Time, medication and quantity of each dose of an agenda day."""
    return [
        (dose["local_time"], dose["medication"]["name"], Decimal(dose["quantity"]))
        for dose in body["doses"]
    ]


async def test_medication_and_quantity_changes_keep_the_history(client: AsyncClient) -> None:
    headers = await register(client)
    other = await add_medication(client, headers, "Otro medicamento")
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)
    tomorrow = TODAY + timedelta(days=1)
    before = await agenda(client, headers, tomorrow)

    response = await patch(client, headers, treatment_id, {"medication_id": other, "quantity": "2"})

    assert response.status_code == 200
    # Today's doses are already due (it is 21:30): they keep what was indicated.
    assert shown(await agenda(client, headers, TODAY)) == [
        ("00:00", "Medicamento Demo", Decimal("1")),
        ("08:00", "Medicamento Demo", Decimal("1")),
        ("16:00", "Medicamento Demo", Decimal("1")),
    ]
    # The next ones are the same instants, with the new medication and quantity.
    after = await agenda(client, headers, tomorrow)
    assert local_times(after) == local_times(before)
    assert {(name, quantity) for _, name, quantity in shown(after)} == {
        ("Otro medicamento", Decimal("2"))
    }


async def test_a_dose_registered_ahead_keeps_its_medication(
    client: AsyncClient, set_now: SetNow
) -> None:
    set_now(datetime(2026, 10, 12, 18, 30, tzinfo=timezone.utc))  # 15:30 in Buenos Aires
    headers = await register(client)
    other = await add_medication(client, headers, "Otro medicamento")
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)
    later_today = next(
        dose
        for dose in (await agenda(client, headers, TODAY))["doses"]
        if dose["local_time"] == "16:00"
    )
    taken = await client.post(f"/api/v1/doses/{later_today['id']}/taken", headers=headers)
    assert taken.status_code == 200

    response = await patch(client, headers, treatment_id, {"medication_id": other})

    assert response.status_code == 200
    # 00:00 and 08:00 are due, 16:00 was registered: all three keep the old one.
    assert {name for _, name, _ in shown(await agenda(client, headers, TODAY))} == {
        "Medicamento Demo"
    }


async def test_each_change_fixes_the_values_of_its_time(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    second = await add_medication(client, headers, "Segundo medicamento")
    third = await add_medication(client, headers, "Tercer medicamento")
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)
    tomorrow = TODAY + timedelta(days=1)
    assert (
        await patch(client, headers, treatment_id, {"medication_id": second})
    ).status_code == 200

    set_now(FROZEN_NOW + timedelta(days=1))  # tomorrow at 21:30
    assert (await patch(client, headers, treatment_id, {"medication_id": third})).status_code == 200

    assert {name for _, name, _ in shown(await agenda(client, headers, TODAY))} == {
        "Medicamento Demo"
    }
    assert {name for _, name, _ in shown(await agenda(client, headers, tomorrow))} == {
        "Segundo medicamento"
    }
    assert {
        name for _, name, _ in shown(await agenda(client, headers, tomorrow + timedelta(days=1)))
    } == {"Tercer medicamento"}


async def test_the_old_medication_stays_in_the_history_after_deleting_it(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    old = await add_medication(client, headers, "Medicamento anterior")
    other = await add_medication(client, headers, "Otro medicamento")
    treatment_id = await add_treatment(client, headers, medication_id=old, times=EVERY_8_HOURS)
    assert (await patch(client, headers, treatment_id, {"medication_id": other})).status_code == 200

    # No treatment uses it any more, but the history names it: soft delete.
    deleted = await client.delete(f"/api/v1/medications/{old}", headers=headers)

    assert deleted.status_code == 204
    assert (await client.get(f"/api/v1/medications/{old}", headers=headers)).status_code == 404
    assert {name for _, name, _ in shown(await agenda(client, headers, TODAY))} == {
        "Medicamento anterior"
    }


async def test_a_frequency_change_fills_the_unopened_days_with_the_old_one(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)
    # Nobody opened the agenda for 20 days: the 14 generated ones ran out.
    set_now(FROZEN_NOW + timedelta(days=20))

    response = await patch(
        client, headers, treatment_id, {"frequency_hours": 12, "times": ["08:00", "20:00"]}
    )

    assert response.status_code == 200
    # Day 17 was before the change: every 8 hours, as it was configured then.
    unopened = await agenda(client, headers, TODAY + timedelta(days=17))
    assert local_times(unopened) == ["00:00", "08:00", "16:00"]
    after = await agenda(client, headers, TODAY + timedelta(days=21))
    assert local_times(after) == ["08:00", "20:00"]


async def test_changing_the_frequency_rebuilds_only_future_unregistered_doses(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)
    tomorrow = TODAY + timedelta(days=1)
    # The 08:00 of tomorrow was taken. Registered by hand: the API refuses later days.
    await db_session.execute(
        update(Dose)
        .where(Dose.scheduled_at == datetime(2026, 10, 13, 11, tzinfo=timezone.utc))
        .values(status="taken", registered_at=FROZEN_NOW)
    )
    await db_session.commit()

    set_now(datetime(2026, 10, 13, 15, tzinfo=timezone.utc))  # tomorrow at 12:00
    response = await patch(
        client, headers, treatment_id, {"frequency_hours": 12, "times": ["06:00", "18:00"]}
    )
    assert response.status_code == 200, response.text

    body = await agenda(client, headers, tomorrow)
    assert [(dose["local_time"], dose["status"]) for dose in body["doses"]] == [
        ("00:00", "not_registered"),  # already past: kept
        ("08:00", "taken"),  # registered: kept
        ("18:00", "not_registered"),  # new frequency from now on
    ]
    later = await agenda(client, headers, tomorrow + timedelta(days=1))
    assert local_times(later) == ["06:00", "18:00"]


async def test_changing_the_times_rebuilds_the_future_doses(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=8, times=EVERY_8_HOURS)

    set_now(datetime(2026, 10, 13, 15, tzinfo=timezone.utc))  # tomorrow at 12:00
    response = await patch(client, headers, treatment_id, {"times": ["06:00", "14:00", "22:00"]})
    assert response.status_code == 200

    assert (await schedule(client, headers, treatment_id))["times"] == ["06:00", "14:00", "22:00"]
    later = await agenda(client, headers, TODAY + timedelta(days=3))
    assert local_times(later) == ["06:00", "14:00", "22:00"]


# --- Access, ownership and audit --------------------------------------------


async def test_requires_authentication(client: AsyncClient) -> None:
    assert (await client.patch(f"{URL}/1", json={"quantity": "2"})).status_code == 401


async def test_missing_or_foreign_treatment_is_not_found(client: AsyncClient) -> None:
    owner = await register(client)
    treatment_id = await add_treatment(client, owner, times=None)
    other = await register(client, "synthetic.other@example.com")

    for selected_id in (treatment_id, treatment_id + 1000):
        response = await patch(client, other, selected_id, {"quantity": "2"})
        assert response.status_code == 404
        assert response.json()["detail"] == "Tratamiento no encontrado."


async def test_a_medication_of_another_account_or_missing_is_not_found(
    client: AsyncClient,
) -> None:
    owner = await register(client)
    treatment_id = await add_treatment(client, owner, times=None)
    other = await register(client, "synthetic.other@example.com")
    foreign_medication = await add_medication(client, other, "Medicamento Ajeno")

    for selected_id in (foreign_medication, foreign_medication + 1000):
        response = await patch(client, owner, treatment_id, {"medication_id": selected_id})
        assert response.status_code == 404
        assert response.json()["detail"] == "Medicamento no encontrado."


async def test_a_finished_treatment_cannot_be_modified(client: AsyncClient) -> None:
    headers = await register(client)
    medication_id = await add_medication(client, headers)
    created = await client.post(
        URL,
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": "1",
            "frequency_hours": 24,
            "start_date": "2026-01-01",
            "end_date": "2026-01-31",
            "is_continuous": False,
        },
    )
    assert created.status_code == 201
    treatment_id = created.json()["id"]

    response = await patch(client, headers, treatment_id, {"quantity": "2"})

    assert response.status_code == 409
    assert response.json()["detail"] == "El tratamiento ya finalizó: no se puede modificar."
    # It can still be read.
    assert (await client.get(f"{URL}/{treatment_id}", headers=headers)).status_code == 200


async def test_the_update_is_audited_with_ids_only(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=None)

    assert (await patch(client, headers, treatment_id, {"quantity": "2"})).status_code == 200

    events = (await client.get(ACTIVITY, headers=headers)).json()
    latest = next(event for event in events if event["action"] == "treatment_updated")
    assert latest["resource_type"] == "treatment"
    assert latest["resource_id"] == str(treatment_id)
    assert latest["action_label"] == "Modificación de un tratamiento"


# --- Audit 21/10: what an edit must not change -------------------------------


def edit_screen_payload(
    medication_id: int, times: list[str], quantity: str, start_date: date
) -> dict[str, Any]:
    """What the «Editar» screen sends: every field, the times included."""
    return {
        "medication_id": medication_id,
        "quantity": quantity,
        "frequency_hours": 24,
        "start_date": start_date.isoformat(),
        "end_date": None,
        "is_continuous": True,
        "times": times,
    }


async def postpone_the_22_dose(client: AsyncClient, headers: dict[str, str]) -> dict[str, Any]:
    doses = (await agenda(client, headers, TODAY))["doses"]
    dose = next(d for d in doses if d["local_time"] == "22:00")
    response = await client.post(
        f"/api/v1/doses/{dose['id']}/postpone", headers=headers, json={"minutes": 60}
    )
    assert response.status_code == 200
    return response.json()


async def test_saving_the_edit_screen_keeps_a_dose_postponed_ahead_of_its_time(
    client: AsyncClient,
) -> None:
    """At 21:30 the 22:00 dose is postponed to 23:00; then only the quantity changes."""
    headers = await register(client)
    medication_id = await add_medication(client, headers)
    start = TODAY - timedelta(days=5)
    treatment_id = await add_treatment(
        client, headers, medication_id=medication_id, frequency_hours=24, times=["22:00"],
        start_date=start,
    )
    postponed = await postpone_the_22_dose(client, headers)

    response = await patch(
        client, headers, treatment_id, edit_screen_payload(medication_id, ["22:00"], "2", start)
    )

    assert response.status_code == 200
    [dose] = (await agenda(client, headers, TODAY))["doses"]
    assert (dose["status"], dose["remind_at"]) == ("postponed", postponed["remind_at"])


async def test_saving_the_same_times_again_keeps_a_postponed_dose(client: AsyncClient) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, frequency_hours=24, times=["22:00"])
    await postpone_the_22_dose(client, headers)

    response = await client.put(
        f"{URL}/{treatment_id}/schedule", headers=headers, json={"times": ["22:00"]}
    )

    assert response.status_code == 200
    [dose] = (await agenda(client, headers, TODAY))["doses"]
    assert dose["status"] == "postponed"


async def test_days_nobody_opened_keep_the_medication_they_had(
    client: AsyncClient, set_now: SetNow
) -> None:
    """The agenda was opened on day 1 only; on day 20 the medication changes."""
    set_now(datetime(2026, 10, 12, 15, tzinfo=timezone.utc))  # 12:00 in Buenos Aires
    headers = await register(client)
    second = await add_medication(client, headers, "Medicamento Nuevo")
    treatment_id = await add_treatment(
        client, headers, frequency_hours=24, times=["08:00"], start_date=TODAY
    )
    await agenda(client, headers, TODAY)
    later = TODAY + timedelta(days=20)
    set_now(datetime(later.year, later.month, later.day, 15, tzinfo=timezone.utc))

    response = await patch(client, headers, treatment_id, {"medication_id": second})

    assert response.status_code == 200
    for offset in (5, 15, 18, 20):
        [dose] = (await agenda(client, headers, TODAY + timedelta(days=offset)))["doses"]
        assert dose["medication"]["name"] == "Medicamento Demo", offset
    [tomorrow] = (await agenda(client, headers, later + timedelta(days=1)))["doses"]
    assert tomorrow["medication"]["name"] == "Medicamento Nuevo"


async def test_ending_the_treatment_yesterday_drops_the_doses_after_it(
    client: AsyncClient, set_now: SetNow
) -> None:
    """At 12:00 the treatment ends «yesterday»: today's doses never belonged to it."""
    set_now(datetime(2026, 10, 12, 15, tzinfo=timezone.utc))  # 12:00 in Buenos Aires
    headers = await register(client)
    treatment_id = await add_treatment(
        client, headers, frequency_hours=12, times=["08:00", "20:00"],
        start_date=TODAY - timedelta(days=2),
    )
    yesterday = TODAY - timedelta(days=1)
    assert local_times(await agenda(client, headers, TODAY)) == ["08:00", "20:00"]

    response = await patch(
        client, headers, treatment_id, {"is_continuous": False, "end_date": yesterday.isoformat()}
    )

    assert response.status_code == 200
    assert (await agenda(client, headers, TODAY))["doses"] == []


async def test_a_later_start_drops_unregistered_doses_before_it_and_keeps_records(
    client: AsyncClient, set_now: SetNow
) -> None:
    set_now(datetime(2026, 10, 12, 15, tzinfo=timezone.utc))  # 12:00 in Buenos Aires
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, start_date=TODAY - timedelta(days=2))
    today = (await agenda(client, headers, TODAY))["doses"]
    assert local_times({"doses": today}) == ["00:00", "08:00", "16:00"]
    taken = await client.post(f"/api/v1/doses/{today[1]['id']}/taken", headers=headers)
    assert taken.status_code == 200

    tomorrow = TODAY + timedelta(days=1)
    response = await patch(client, headers, treatment_id, {"start_date": tomorrow.isoformat()})

    assert response.status_code == 200
    kept = (await agenda(client, headers, TODAY))["doses"]
    assert [(d["local_time"], d["status"]) for d in kept] == [("08:00", "taken")]
    assert local_times(await agenda(client, headers, tomorrow)) == ["00:00", "08:00", "16:00"]
