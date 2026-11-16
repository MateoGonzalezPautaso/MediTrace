"""Low-stock alerts (HU20): threshold in remaining doses, detection and the alert."""

from datetime import timedelta

import pytest
from httpx import AsyncClient

from app.core.timezone import DEFAULT_TIMEZONE, account_today
from tests.integration.test_medication_stock_api import create, register

MEDICATIONS = "/api/v1/medications"
ALERTS = "/api/v1/stock-alerts"


async def treat(
    client: AsyncClient, headers: dict[str, str], medication_id: int, quantity: str = "1"
) -> int:
    today = account_today(DEFAULT_TIMEZONE)
    response = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": quantity,
            "frequency_hours": 24,
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=10)).isoformat(),
            "is_continuous": False,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def edit_treatment(
    client: AsyncClient, headers: dict[str, str], treatment_id: int, **body: object
) -> None:
    response = await client.patch(f"/api/v1/treatments/{treatment_id}", headers=headers, json=body)
    assert response.status_code == 200, response.text


async def patch(client: AsyncClient, headers: dict[str, str], medication_id: int, **body: object):
    return await client.patch(f"{MEDICATIONS}/{medication_id}", headers=headers, json=body)


async def alerts(client: AsyncClient, headers: dict[str, str]) -> list[dict]:
    response = await client.get(ALERTS, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


# --- Criterion: the person can set a threshold (in remaining doses) ---


async def test_create_can_store_the_threshold(client: AsyncClient) -> None:
    headers = await register(client)

    created = await create(client, headers, stock_quantity="20", low_stock_threshold=5)

    assert created["low_stock_threshold"] == 5
    detail = await client.get(f"{MEDICATIONS}/{created['id']}", headers=headers)
    assert detail.json()["low_stock_threshold"] == 5


async def test_threshold_is_optional(client: AsyncClient) -> None:
    headers = await register(client)

    created = await create(client, headers)

    assert created["low_stock_threshold"] is None


async def test_patch_sets_changes_and_clears_the_threshold(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers)

    first = await patch(client, headers, created["id"], low_stock_threshold=7)
    second = await patch(client, headers, created["id"], low_stock_threshold=3)
    cleared = await patch(client, headers, created["id"], low_stock_threshold=None)

    assert first.json()["low_stock_threshold"] == 7
    assert second.json()["low_stock_threshold"] == 3
    assert cleared.status_code == 200
    assert cleared.json()["low_stock_threshold"] is None


@pytest.mark.parametrize("threshold", [0, -1, 366, 2.5, "5", "abc", True])
async def test_threshold_must_be_a_whole_number_of_doses_from_1_to_365(
    client: AsyncClient, threshold: object
) -> None:
    headers = await register(client)
    created = await create(client, headers)

    response = await patch(client, headers, created["id"], low_stock_threshold=threshold)

    assert response.status_code == 422
    detail = await client.get(f"{MEDICATIONS}/{created['id']}", headers=headers)
    assert detail.json()["low_stock_threshold"] is None


@pytest.mark.parametrize("threshold", [1, 365])
async def test_threshold_limits_are_inclusive(client: AsyncClient, threshold: int) -> None:
    headers = await register(client)
    created = await create(client, headers)

    response = await patch(client, headers, created["id"], low_stock_threshold=threshold)

    assert response.status_code == 200


async def test_threshold_can_be_set_while_a_treatment_is_active(client: AsyncClient) -> None:
    """The alert only exists with an active treatment, so it has to be settable then."""
    headers = await register(client)
    created = await create(client, headers, stock_quantity="10")
    await treat(client, headers, created["id"])

    response = await patch(client, headers, created["id"], low_stock_threshold=5)

    assert response.status_code == 200
    assert response.json()["low_stock_threshold"] == 5


# --- Criteria: detects the threshold, generates an alert that names the medication ---


async def test_alert_opens_when_the_stock_reaches_the_threshold(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="10", low_stock_threshold=5)
    await treat(client, headers, created["id"])
    assert await alerts(client, headers) == []

    await patch(client, headers, created["id"], stock_quantity="5")

    [alert] = await alerts(client, headers)
    assert alert["medication_id"] == created["id"]
    assert alert["remaining_doses"] == 5
    assert alert["threshold_doses"] == 5


async def test_alert_identifies_the_medication(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(
        client, headers, name="Ibuprofeno Demo", presentation="Jarabe 120 ml",
        stock_quantity="2", low_stock_threshold=5,
    )
    await treat(client, headers, created["id"])

    await patch(client, headers, created["id"], stock_quantity="1")

    [alert] = await alerts(client, headers)
    assert alert["medication_name"] == "Ibuprofeno Demo"
    assert alert["presentation"] == "Jarabe 120 ml"
    assert alert["created_at"]


async def test_alert_opens_when_the_threshold_is_set_on_an_already_low_stock(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="3")
    await treat(client, headers, created["id"])
    assert await alerts(client, headers) == []

    await patch(client, headers, created["id"], low_stock_threshold=5)

    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 3


async def test_no_alert_while_the_stock_is_above_the_threshold(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="6", low_stock_threshold=5)
    await treat(client, headers, created["id"])

    await patch(client, headers, created["id"], stock_quantity="6.5")

    assert await alerts(client, headers) == []


async def test_threshold_counts_doses_not_units(client: AsyncClient) -> None:
    """11 units at 2 per dose are 5 whole doses: that reaches a threshold of 5."""
    headers = await register(client)
    created = await create(client, headers, stock_quantity="12", low_stock_threshold=5)
    await treat(client, headers, created["id"], quantity="2")
    assert await alerts(client, headers) == []

    await patch(client, headers, created["id"], stock_quantity="11")

    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 5


async def test_zero_stock_alerts_with_zero_doses(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="9", low_stock_threshold=2)
    await treat(client, headers, created["id"])

    await patch(client, headers, created["id"], stock_quantity=0)

    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 0


async def test_no_alert_without_stock_or_without_an_active_treatment(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    await create(
        client, headers, name="Sin Tratamiento", stock_quantity="1", low_stock_threshold=5
    )
    no_stock = await create(client, headers, name="Sin Stock", low_stock_threshold=5)
    await treat(client, headers, no_stock["id"])

    assert await alerts(client, headers) == []


# --- The alert does not duplicate, closes by itself and never buys or changes stock ---


async def test_a_low_stock_is_announced_once(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="10", low_stock_threshold=5)
    await treat(client, headers, created["id"])

    await patch(client, headers, created["id"], stock_quantity="4")
    await patch(client, headers, created["id"], stock_quantity="3")

    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 3  # same alert, refreshed


async def test_alert_closes_when_the_stock_is_replenished(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="4", low_stock_threshold=5)
    await treat(client, headers, created["id"])
    await patch(client, headers, created["id"], stock_quantity="3")
    assert len(await alerts(client, headers)) == 1

    await patch(client, headers, created["id"], stock_quantity="30")

    assert await alerts(client, headers) == []


async def test_alert_closes_when_the_threshold_is_removed(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="2", low_stock_threshold=5)
    await treat(client, headers, created["id"])
    await patch(client, headers, created["id"], stock_quantity="1")
    assert len(await alerts(client, headers)) == 1

    await patch(client, headers, created["id"], low_stock_threshold=None)

    assert await alerts(client, headers) == []


async def test_a_new_drop_after_replenishing_opens_a_new_alert(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="4", low_stock_threshold=5)
    await treat(client, headers, created["id"])
    await patch(client, headers, created["id"], stock_quantity="3")
    await patch(client, headers, created["id"], stock_quantity="30")

    await patch(client, headers, created["id"], stock_quantity="2")

    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 2


async def test_alert_never_changes_the_stock_or_buys_anything(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="10", low_stock_threshold=5)
    await treat(client, headers, created["id"])
    await patch(client, headers, created["id"], stock_quantity="3")

    await alerts(client, headers)
    await alerts(client, headers)

    detail = await client.get(f"{MEDICATIONS}/{created['id']}", headers=headers)
    assert detail.json()["stock_quantity"] in ("3", "3.000", 3)
    # The API only reads alerts: there is no way to buy or to act on one.
    for method in ("post", "put", "patch", "delete"):
        response = await getattr(client, method)(ALERTS, headers=headers)
        assert response.status_code in (404, 405)


async def test_deleted_medication_has_no_alert(client: AsyncClient) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="1", low_stock_threshold=5)
    deleted = await client.delete(f"{MEDICATIONS}/{created['id']}", headers=headers)
    assert deleted.status_code == 204

    assert await alerts(client, headers) == []


# --- The treatment decides the doses the stock covers: changing it syncs at once ---


async def test_creating_a_treatment_opens_the_alert_of_an_already_low_stock(
    client: AsyncClient,
) -> None:
    """Without a treatment there is no alert; the first one must not wait for the scheduler."""
    headers = await register(client)
    created = await create(client, headers, stock_quantity="6", low_stock_threshold=5)
    assert await alerts(client, headers) == []

    await treat(client, headers, created["id"], quantity="2")

    [alert] = await alerts(client, headers)
    assert alert["medication_id"] == created["id"]
    assert alert["remaining_doses"] == 3


async def test_creating_a_treatment_above_the_threshold_opens_no_alert(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="60", low_stock_threshold=5)

    await treat(client, headers, created["id"], quantity="2")

    assert await alerts(client, headers) == []


async def test_raising_the_dose_quantity_opens_the_alert_and_lowering_it_closes_it(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    created = await create(client, headers, stock_quantity="10", low_stock_threshold=5)
    treatment_id = await treat(client, headers, created["id"], quantity="1")
    assert await alerts(client, headers) == []

    await edit_treatment(client, headers, treatment_id, quantity="2")
    [alert] = await alerts(client, headers)
    assert alert["remaining_doses"] == 5

    await edit_treatment(client, headers, treatment_id, quantity="1")
    assert await alerts(client, headers) == []


async def test_changing_the_medication_moves_the_alert(client: AsyncClient) -> None:
    """The old medication is no longer used (its alert closes); the new one is checked."""
    headers = await register(client)
    low = await create(
        client, headers, name="Sintetizol", stock_quantity="2", low_stock_threshold=5
    )
    other = await create(
        client, headers, name="Placebina", stock_quantity="3", low_stock_threshold=5
    )
    treatment_id = await treat(client, headers, low["id"])
    [alert] = await alerts(client, headers)
    assert alert["medication_id"] == low["id"]

    await edit_treatment(client, headers, treatment_id, medication_id=other["id"])

    [alert] = await alerts(client, headers)
    assert alert["medication_id"] == other["id"]
    assert alert["remaining_doses"] == 3


# --- Access ---


async def test_alerts_require_authentication(client: AsyncClient) -> None:
    response = await client.get(ALERTS)

    assert response.status_code == 401


async def test_alerts_are_private_to_their_owner(client: AsyncClient) -> None:
    owner = await register(client, "synthetic.owner@example.com")
    other = await register(client, "synthetic.other@example.com")
    created = await create(client, owner, stock_quantity="2", low_stock_threshold=5)
    await treat(client, owner, created["id"])
    await patch(client, owner, created["id"], stock_quantity="1")

    assert len(await alerts(client, owner)) == 1
    assert await alerts(client, other) == []
