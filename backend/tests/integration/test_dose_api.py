"""Doses generated from the treatments and the agenda of a day (HU08)."""

from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import timezone as timezone_module
from app.core.privacy import POLICY_VERSION
from app.models.dose import Dose
from app.models.treatment import Treatment
from app.models.user import User
from app.services import dose_service

URL = "/api/v1/doses"
# 21:30 of 12/10 in Buenos Aires, when the server (UTC) is already on 13/10.
FROZEN_NOW = datetime(2026, 10, 13, 0, 30, tzinfo=timezone.utc)
TODAY = date(2026, 10, 12)

SetNow = Callable[[datetime], None]


@pytest.fixture
def set_now(monkeypatch: pytest.MonkeyPatch) -> SetNow:
    """Freeze the clock the account calendar and the dose generation read."""

    def freeze(value: datetime) -> None:
        monkeypatch.setattr(timezone_module, "utc_now", lambda: value)
        monkeypatch.setattr(dose_service, "utc_now", lambda: value)

    freeze(FROZEN_NOW)
    return freeze


async def register(
    client: AsyncClient, email: str = "synthetic.owner@example.com", **extra: Any
) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Synthetic Test User",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
            **extra,
        },
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']['access_token']}"}


async def add_treatment(
    client: AsyncClient,
    headers: dict[str, str],
    *,
    name: str = "Medicamento Demo",
    frequency_hours: int = 8,
    times: list[str] | None = None,
    start_date: date = TODAY - timedelta(days=5),
    end_date: date | None = None,
) -> int:
    medication = await client.post(
        "/api/v1/medications", headers=headers, json={"name": name, "presentation": "Comprimidos"}
    )
    assert medication.status_code == 201
    treatment = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication.json()["id"],
            "quantity": "1",
            "frequency_hours": frequency_hours,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat() if end_date else None,
            "is_continuous": end_date is None,
        },
    )
    assert treatment.status_code == 201
    treatment_id: int = treatment.json()["id"]
    if times is not None:
        response = await set_times(client, headers, treatment_id, times)
        assert response.status_code == 200
    return treatment_id


async def set_times(
    client: AsyncClient, headers: dict[str, str], treatment_id: int, times: list[str]
) -> Any:
    return await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule", headers=headers, json={"times": times}
    )


async def agenda(client: AsyncClient, headers: dict[str, str], day: date) -> dict[str, Any]:
    response = await client.get(URL, headers=headers, params={"date": day.isoformat()})
    assert response.status_code == 200
    body: dict[str, Any] = response.json()
    return body


def local_times(body: dict[str, Any]) -> list[str]:
    return [dose["local_time"] for dose in body["doses"]]


async def count_doses(db_session: AsyncSession) -> int:
    return await db_session.scalar(select(func.count()).select_from(Dose)) or 0


EVERY_8_HOURS = ["08:00", "16:00", "00:00"]


@pytest.mark.usefixtures("set_now")
async def test_setting_the_times_generates_the_next_14_days(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)

    doses = list(await db_session.scalars(select(Dose).order_by(Dose.scheduled_at)))

    # Today, earlier hours included so they can still be registered, plus 14 days.
    assert len(doses) == 15 * 3
    assert {dose.treatment_id for dose in doses} == {treatment_id}
    assert {dose.status for dose in doses} == {"not_registered"}
    first = doses[0].scheduled_at.replace(tzinfo=timezone.utc)
    assert first == datetime(2026, 10, 12, 3, tzinfo=timezone.utc)  # 00:00 in Buenos Aires


@pytest.mark.usefixtures("set_now")
async def test_day_agenda_lists_the_doses_in_chronological_order(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, name="Medicamento B", times=EVERY_8_HOURS)
    await add_treatment(
        client, headers, name="Medicamento A", frequency_hours=12, times=["09:00", "21:00"]
    )

    body = await agenda(client, headers, TODAY)

    assert body["date"] == TODAY.isoformat()
    assert body["today"] == TODAY.isoformat()
    assert body["timezone"] == "America/Argentina/Buenos_Aires"
    assert body["available_until"] == (TODAY + timedelta(days=90)).isoformat()
    assert local_times(body) == ["00:00", "08:00", "09:00", "16:00", "21:00"]
    first = body["doses"][0]
    assert first["scheduled_at"] == "2026-10-12T03:00:00Z"
    assert first["status"] == "not_registered"
    assert first["status_label"] == "No registrada"
    assert first["medication"]["name"] == "Medicamento B"
    assert Decimal(first["quantity"]) == Decimal("1")
    assert {dose["status"] for dose in body["doses"]} == {"not_registered"}


@pytest.mark.usefixtures("set_now")
async def test_without_a_date_it_shows_today_in_the_account_zone(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    response = await client.get(URL, headers=headers)

    assert response.status_code == 200
    assert response.json()["date"] == TODAY.isoformat()
    assert len(response.json()["doses"]) == 3


@pytest.mark.usefixtures("set_now")
async def test_a_treatment_without_times_has_no_doses(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers)

    assert (await agenda(client, headers, TODAY))["doses"] == []
    assert await count_doses(db_session) == 0


@pytest.mark.usefixtures("set_now")
async def test_reading_a_later_day_extends_the_doses(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    body = await agenda(client, headers, TODAY + timedelta(days=20))

    assert local_times(body) == ["00:00", "08:00", "16:00"]
    assert await count_doses(db_session) == 21 * 3


@pytest.mark.usefixtures("set_now")
async def test_days_beyond_the_lookahead_come_back_empty(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    assert len((await agenda(client, headers, TODAY + timedelta(days=90)))["doses"]) == 3
    stored = await count_doses(db_session)
    assert (await agenda(client, headers, TODAY + timedelta(days=91)))["doses"] == []
    assert await count_doses(db_session) == stored


async def test_days_without_visits_are_filled_and_stay_not_registered(
    client: AsyncClient, set_now: SetNow
) -> None:
    """Nobody opened the app for a month: those doses exist and were never skipped."""
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    set_now(FROZEN_NOW + timedelta(days=30))
    await agenda(client, headers, TODAY + timedelta(days=30))
    gap = await agenda(client, headers, TODAY + timedelta(days=20))

    assert local_times(gap) == ["00:00", "08:00", "16:00"]
    assert {dose["status"] for dose in gap["doses"]} == {"not_registered"}


@pytest.mark.usefixtures("set_now")
async def test_doses_stay_inside_the_treatment_period(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(
        client, headers, frequency_hours=24, times=["08:00"],
        start_date=TODAY - timedelta(days=3), end_date=TODAY + timedelta(days=2),
    )

    assert (await agenda(client, headers, TODAY + timedelta(days=3)))["doses"] == []
    assert len((await agenda(client, headers, TODAY + timedelta(days=2)))["doses"]) == 1
    assert await count_doses(db_session) == 3


@pytest.mark.usefixtures("set_now")
async def test_every_48_hours_falls_every_other_day(client: AsyncClient) -> None:
    headers = await register(client)
    await add_treatment(
        client, headers, frequency_hours=48, times=["22:00"], start_date=TODAY
    )

    days = [await agenda(client, headers, TODAY + timedelta(days=n)) for n in range(4)]

    assert [len(day["doses"]) for day in days] == [1, 0, 1, 0]


async def test_changing_the_times_replaces_only_future_unregistered_doses(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)
    tomorrow = TODAY + timedelta(days=1)
    # Registered by hand: the API refuses doses of a later day. The 08:00 of tomorrow was taken.
    await db_session.execute(
        update(Dose)
        .where(Dose.scheduled_at == datetime(2026, 10, 13, 11, tzinfo=timezone.utc))
        .values(status="taken", registered_at=FROZEN_NOW)
    )
    await db_session.commit()

    set_now(datetime(2026, 10, 13, 15, tzinfo=timezone.utc))  # tomorrow at 12:00
    response = await set_times(client, headers, treatment_id, ["06:00", "14:00", "22:00"])
    assert response.status_code == 200

    body = await agenda(client, headers, tomorrow)
    assert [(dose["local_time"], dose["status"]) for dose in body["doses"]] == [
        ("00:00", "not_registered"),  # already past: kept
        ("08:00", "taken"),  # registered: kept
        ("14:00", "not_registered"),  # new times from now on
        ("22:00", "not_registered"),
    ]
    later = await agenda(client, headers, tomorrow + timedelta(days=1))
    assert local_times(later) == ["06:00", "14:00", "22:00"]


@pytest.mark.usefixtures("set_now")
async def test_doses_use_the_time_zone_of_the_account(client: AsyncClient) -> None:
    headers = await register(client, timezone="Europe/Madrid")
    await add_treatment(client, headers, frequency_hours=24, times=["08:00"])

    # At 00:30 UTC it is already 13/10 in Madrid (UTC+2).
    body = (await client.get(URL, headers=headers)).json()

    assert body["date"] == body["today"] == "2026-10-13"
    assert body["timezone"] == "Europe/Madrid"
    assert body["doses"][0]["local_time"] == "08:00"
    assert body["doses"][0]["scheduled_at"] == "2026-10-13T06:00:00Z"


@pytest.mark.usefixtures("set_now")
async def test_times_saved_before_doses_existed_get_them_on_the_first_read(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Treatments configured before migration 0003 have times but no doses."""
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, times=EVERY_8_HOURS)
    await db_session.execute(delete(Dose))
    await db_session.execute(
        update(Treatment).where(Treatment.id == treatment_id).values(doses_generated_until=None)
    )
    await db_session.commit()

    assert (await agenda(client, headers, TODAY - timedelta(days=1)))["doses"] == []
    assert local_times(await agenda(client, headers, TODAY)) == ["00:00", "08:00", "16:00"]


@pytest.mark.usefixtures("set_now")
async def test_after_revoking_consent_no_new_doses_are_generated(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    stored = await count_doses(db_session)

    assert (await client.post("/api/v1/consent/revoke", headers=headers)).status_code == 200

    assert (await agenda(client, headers, TODAY + timedelta(days=20)))["doses"] == []
    assert len((await agenda(client, headers, TODAY))["doses"]) == 3
    assert await count_doses(db_session) == stored


async def test_doses_of_a_deleted_medication_stay_in_the_history(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS, end_date=TODAY)
    medication_id = (await client.get("/api/v1/medications", headers=headers)).json()[0]["id"]

    set_now(FROZEN_NOW + timedelta(days=1))  # the treatment has finished
    deleted = await client.delete(f"/api/v1/medications/{medication_id}", headers=headers)
    assert deleted.status_code == 204

    body = await agenda(client, headers, TODAY)
    assert local_times(body) == ["00:00", "08:00", "16:00"]
    assert body["doses"][0]["medication"]["deleted_at"] is not None


@pytest.mark.usefixtures("set_now")
async def test_other_accounts_doses_are_not_listed(client: AsyncClient) -> None:
    owner = await register(client)
    await add_treatment(client, owner, times=EVERY_8_HOURS)
    other = await register(client, "synthetic.other@example.com")

    assert (await agenda(client, other, TODAY))["doses"] == []


async def test_the_database_refuses_a_dose_under_another_account(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """The composite foreign key ties a dose to the account of its treatment."""
    owner = await register(client)
    treatment_id = await add_treatment(client, owner)
    await register(client, "synthetic.other@example.com")
    other_id = await db_session.scalar(
        select(User.id).where(User.email == "synthetic.other@example.com")
    )

    db_session.add(Dose(user_id=other_id, treatment_id=treatment_id, scheduled_at=FROZEN_NOW))
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()


async def test_requires_authentication(client: AsyncClient) -> None:
    assert (await client.get(URL)).status_code == 401


@pytest.mark.parametrize("value", ["2026-13-01", "1899-12-31", "2101-01-01", "hoy"])
async def test_rejects_invalid_dates(client: AsyncClient, value: str) -> None:
    headers = await register(client)

    response = await client.get(URL, headers=headers, params={"date": value})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["query", "date"]


@pytest.mark.usefixtures("set_now")
async def test_a_treatment_ending_today_is_active_until_the_end_of_the_local_day(
    client: AsyncClient,
) -> None:
    """At 21:30 in Buenos Aires the server date is already tomorrow (UTC)."""
    headers = await register(client)
    treatment_id = await add_treatment(client, headers, end_date=TODAY)

    response = await client.get(f"/api/v1/treatments/{treatment_id}", headers=headers)

    assert response.json()["status"] == "active"
    active = await client.get("/api/v1/treatments", headers=headers, params={"status": "active"})
    assert [item["id"] for item in active.json()] == [treatment_id]


@pytest.mark.parametrize(
    ("sent", "stored"),
    [
        ({"timezone": "Europe/Madrid"}, "Europe/Madrid"),
        ({}, "America/Argentina/Buenos_Aires"),
        ({"timezone": "Mars/Olympus"}, "America/Argentina/Buenos_Aires"),
    ],
)
async def test_registration_stores_the_browser_time_zone(
    client: AsyncClient, sent: dict[str, str], stored: str
) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "synthetic.owner@example.com",
            "full_name": "Synthetic Test User",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
            **sent,
        },
    )

    assert response.status_code == 201
    assert response.json()["user"]["timezone"] == stored
