"""Stock of the medication catalog (HU18).

The person says how many units they have, can correct it at any time and sees the
current value in the catalog. HU19 also updates it when a dose is taken.
"""

from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.core.timezone import DEFAULT_TIMEZONE, account_today, account_zone
from app.core.timezone import as_utc as aware_utc
from app.models.audit import AuditEvent
from app.services import dose_service

URL = "/api/v1/medications"
ACTIVITY = "/api/v1/auth/me/activity"
DEMO = {"name": "Medicamento Demo", "presentation": "Comprimidos 500 mg"}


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


async def create(client: AsyncClient, headers: dict[str, str], **payload: object) -> dict:
    response = await client.post(URL, headers=headers, json={**DEMO, **payload})
    assert response.status_code == 201, response.text
    return response.json()


async def add_treatment(
    client: AsyncClient, headers: dict[str, str], medication_id: int
) -> dict:
    today = account_today(DEFAULT_TIMEZONE)
    response = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": "1",
            "frequency_hours": 24,
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=10)).isoformat(),
            "is_continuous": False,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def as_decimal(value: object) -> Decimal:
    return Decimal(str(value))


def as_utc(value: str) -> datetime:
    """Parse an API timestamp, reading the naive ones SQLite returns as UTC."""
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=timezone.utc)


# --- Indicar y leer la cantidad ---


async def test_create_can_store_the_initial_stock(client: AsyncClient) -> None:
    headers = await register(client)

    created = await create(client, headers, stock_quantity="20.5")

    assert as_decimal(created["stock_quantity"]) == Decimal("20.5")
    assert as_utc(created["stock_updated_at"]) is not None
    # The current value is shown in the detail and in the catalog.
    detail = await client.get(f"{URL}/{created['id']}", headers=headers)
    listed = await client.get(URL, headers=headers)
    assert as_decimal(detail.json()["stock_quantity"]) == Decimal("20.5")
    assert as_decimal(listed.json()[0]["stock_quantity"]) == Decimal("20.5")


async def test_create_without_stock_leaves_it_uninformed(client: AsyncClient) -> None:
    headers = await register(client)

    created = await create(client, headers)

    assert created["stock_quantity"] is None
    assert created["stock_updated_at"] is None


async def test_zero_means_no_units_left_and_is_not_the_same_as_uninformed(
    client: AsyncClient,
) -> None:
    headers = await register(client)

    created = await create(client, headers, stock_quantity=0)

    assert as_decimal(created["stock_quantity"]) == Decimal("0")
    assert created["stock_updated_at"] is not None


async def test_patch_sets_and_modifies_the_stock(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers)
    first_update = as_utc(created["created_at"])

    first = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": "10"}
    )
    second = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": "4.5"}
    )

    assert first.status_code == 200
    assert second.status_code == 200
    assert as_decimal(first.json()["stock_quantity"]) == Decimal("10")
    assert as_decimal(second.json()["stock_quantity"]) == Decimal("4.5")
    assert (
        as_utc(second.json()["stock_updated_at"])
        >= as_utc(first.json()["stock_updated_at"])
        >= first_update
    )
    assert as_decimal(
        (await client.get(f"{URL}/{created['id']}", headers=headers)).json()["stock_quantity"]
    ) == Decimal("4.5")


async def test_patch_can_clear_the_stock_back_to_uninformed(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="8")

    response = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": None}
    )

    assert response.status_code == 200
    assert response.json()["stock_quantity"] is None
    assert response.json()["stock_updated_at"] is None


# --- Reglas de edición ---


async def test_stock_can_be_corrected_while_an_active_treatment_uses_it(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="5")
    await add_treatment(client, headers, created["id"])

    response = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": "3"}
    )

    assert response.status_code == 200
    assert as_decimal(response.json()["stock_quantity"]) == Decimal("3")
    # The name and presentation keep the old rule.
    refused = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"name": "Otro"}
    )
    assert refused.status_code == 409
    assert "tratamiento activo" in refused.json()["detail"]


async def test_a_rejected_profile_change_does_not_touch_the_stock(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="5")
    await add_treatment(client, headers, created["id"])

    response = await client.patch(
        f"{URL}/{created['id']}",
        headers=headers,
        json={"name": "Otro", "stock_quantity": "1"},
    )

    assert response.status_code == 409
    stored = (await client.get(f"{URL}/{created['id']}", headers=headers)).json()
    assert stored["name"] == DEMO["name"]
    assert as_decimal(stored["stock_quantity"]) == Decimal("5")


async def test_another_account_cannot_change_the_stock(client: AsyncClient) -> None:
    owner = await register(client)
    created = await create(client, owner, stock_quantity="5")
    other = await register(client, "synthetic.other@example.com")

    response = await client.patch(
        f"{URL}/{created['id']}", headers=other, json={"stock_quantity": "99"}
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Medicamento no encontrado."
    assert as_decimal(
        (await client.get(f"{URL}/{created['id']}", headers=owner)).json()["stock_quantity"]
    ) == Decimal("5")


# --- Validación ---


@pytest.mark.parametrize(
    ("stock", "message"),
    [
        ("-1", "Debe ser mayor o igual a 0."),
        ("1.2345", "La cantidad puede tener hasta 3 decimales."),
        ("1234567890.123", "La cantidad supera la precisión permitida."),
        ("no-es-un-numero", "Este campo debe ser un número válido."),
    ],
)
async def test_create_rejects_an_invalid_stock(
    client: AsyncClient, stock: str, message: str
) -> None:
    headers = await register(client)

    response = await client.post(URL, headers=headers, json={**DEMO, "stock_quantity": stock})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "stock_quantity"]
    assert error["msg"] == message


@pytest.mark.parametrize(
    ("stock", "message"),
    [
        ("-1", "Debe ser mayor o igual a 0."),
        ("1.2345", "La cantidad puede tener hasta 3 decimales."),
    ],
)
async def test_patch_rejects_an_invalid_stock(
    client: AsyncClient, stock: str, message: str
) -> None:
    headers = await register(client)
    created = await create(client, headers)

    response = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": stock}
    )

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "stock_quantity"]
    assert error["msg"] == message


# --- Auditoría: se registra el cambio, nunca la cantidad ---


async def test_changing_the_stock_is_audited_without_the_quantity(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="1")

    await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": "4321.875"}
    )

    latest = (await client.get(ACTIVITY, headers=headers)).json()[0]
    assert (latest["action"], latest["resource_type"], latest["resource_id"]) == (
        "medication_stock_updated",
        "medication",
        str(created["id"]),
    )
    assert latest["action_label"] == "Actualización del stock de un medicamento"
    [event] = list(
        await db_session.scalars(
            select(AuditEvent).where(AuditEvent.action == "medication_stock_updated")
        )
    )
    stored = " ".join(str(getattr(event, column.key)) for column in AuditEvent.__table__.c)
    assert "4321.875" not in stored


async def test_saving_the_same_stock_does_not_add_an_event(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="20")

    response = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"stock_quantity": "20.000"}
    )

    assert response.status_code == 200
    actions = [event["action"] for event in (await client.get(ACTIVITY, headers=headers)).json()]
    assert "medication_stock_updated" not in actions


# --- HU18 and HU19 integration ---


async def test_registering_a_taken_dose_updates_the_catalog_stock(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A dose can only be registered from one hour before its time: freeze the clock
    # at today's 08:00 dose so the test passes at any hour of the day.
    today = account_today(DEFAULT_TIMEZONE)
    dose_time = aware_utc(datetime.combine(today, time(8, 0), account_zone(DEFAULT_TIMEZONE)))
    monkeypatch.setattr(dose_service, "utc_now", lambda: dose_time)
    headers = await register(client)
    created = await create(client, headers, stock_quantity="10")
    treatment = await add_treatment(client, headers, created["id"])
    await client.put(
        f"/api/v1/treatments/{treatment['id']}/schedule",
        headers=headers,
        json={"times": ["08:00"]},
    )
    [dose] = (await client.get("/api/v1/doses", headers=headers)).json()["doses"]

    taken = await client.post(f"/api/v1/doses/{dose['id']}/taken", headers=headers)

    assert taken.status_code == 200
    stock = (await client.get(f"{URL}/{created['id']}", headers=headers)).json()
    assert as_decimal(stock["stock_quantity"]) == Decimal("9")
