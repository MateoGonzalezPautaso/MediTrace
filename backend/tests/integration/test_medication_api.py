"""Medication catalog: CRUD (HU04), isolation between accounts (HU02) and paging."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.core.timezone import DEFAULT_TIMEZONE, account_today
from app.models.medication import Medication
from app.models.treatment import Treatment

URL = "/api/v1/medications"
DEMO = {"name": "Medicamento Demo", "presentation": "Comprimidos 500 mg"}


async def register(client: AsyncClient, email: str) -> dict[str, str]:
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


async def create(client: AsyncClient, headers: dict[str, str], **payload: str) -> dict:
    response = await client.post(URL, headers=headers, json={**DEMO, **payload})
    assert response.status_code == 201, response.text
    return response.json()


async def add_treatment(
    client: AsyncClient, headers: dict[str, str], medication_id: int, *, finished: bool
) -> dict:
    today = account_today(DEFAULT_TIMEZONE)
    end = today - timedelta(days=1) if finished else today + timedelta(days=10)
    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": "1",
            "frequency_hours": 8,
            "start_date": (today - timedelta(days=30)).isoformat(),
            "end_date": end.isoformat(),
            "is_continuous": False,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


# --- CRUD ---


async def test_create_returns_the_medication(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")

    response = await client.post(
        URL, headers=headers,
        json={"name": "  Medicamento Demo ", "presentation": " Comprimidos 500 mg "},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Medicamento Demo"
    assert body["presentation"] == "Comprimidos 500 mg"
    assert body["deleted_at"] is None
    assert body["stock_quantity"] is None
    assert body["stock_updated_at"] is None
    assert set(body) == {
        "id",
        "name",
        "presentation",
        "stock_quantity",
        "stock_updated_at",
        "low_stock_threshold",
        "created_at",
        "deleted_at",
        "catalog_medication_id",
        "catalog_snapshot",
    }
    assert body["catalog_medication_id"] is None
    assert body["catalog_snapshot"] is None


async def test_create_validates_in_spanish(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")

    response = await client.post(URL, headers=headers, json={"name": "", "presentation": "X"})

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == "Debe tener al menos 1 caracteres."


async def test_list_returns_the_catalog_by_name(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    await create(client, headers, name="Zeta")
    await create(client, headers, name="Alfa")

    response = await client.get(URL, headers=headers)

    assert response.status_code == 200
    assert [m["name"] for m in response.json()] == ["Alfa", "Zeta"]


async def test_get_returns_one_medication(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)

    response = await client.get(f"{URL}/{created['id']}", headers=headers)

    assert response.status_code == 200
    assert response.json() == created


async def test_patch_changes_only_the_fields_sent(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)

    response = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"presentation": "Jarabe 120 ml"}
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Medicamento Demo"
    assert response.json()["presentation"] == "Jarabe 120 ml"
    assert (await client.get(f"{URL}/{created['id']}", headers=headers)).json() == response.json()


async def test_patch_is_refused_while_an_active_treatment_uses_it(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)
    await add_treatment(client, headers, created["id"], finished=False)

    response = await client.patch(f"{URL}/{created['id']}", headers=headers, json={"name": "X"})

    assert response.status_code == 409
    assert "tratamiento activo" in response.json()["detail"]


async def test_delete_unused_medication_returns_204_and_removes_it(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)

    response = await client.delete(f"{URL}/{created['id']}", headers=headers)

    assert response.status_code == 204
    assert response.content == b""
    assert (await client.get(f"{URL}/{created['id']}", headers=headers)).status_code == 404
    assert (await client.get(URL, headers=headers)).json() == []
    # Nothing references it, so the row is gone for real.
    db_session.expunge_all()
    assert await db_session.scalar(select(Medication.id)) is None


async def test_delete_is_refused_while_an_active_treatment_uses_it(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)
    await add_treatment(client, headers, created["id"], finished=False)

    response = await client.delete(f"{URL}/{created['id']}", headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "No se puede eliminar un medicamento utilizado en un tratamiento activo."
    )
    assert (await client.get(f"{URL}/{created['id']}", headers=headers)).status_code == 200


async def test_delete_with_only_finished_treatments_keeps_the_history(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """I took it for a year and deleted it: the history still says what it was."""
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers, name="Ibuprofeno", presentation="Comprimidos 400 mg")
    treatment = await add_treatment(client, headers, created["id"], finished=True)

    response = await client.delete(f"{URL}/{created['id']}", headers=headers)

    assert response.status_code == 204
    # Gone from the catalog...
    assert (await client.get(URL, headers=headers)).json() == []
    for method in ("get", "delete"):
        gone = await client.request(method, f"{URL}/{created['id']}", headers=headers)
        assert gone.status_code == 404
        assert gone.json()["detail"] == "Medicamento no encontrado."
    patched = await client.patch(f"{URL}/{created['id']}", headers=headers, json={"name": "X"})
    assert patched.status_code == 404
    # ...but still in the history, in the list and in the detail.
    [listed] = (await client.get("/api/v1/treatments", headers=headers)).json()
    detail = (await client.get(f"/api/v1/treatments/{treatment['id']}", headers=headers)).json()
    for item in (listed, detail):
        assert item["medication"]["id"] == created["id"]
        assert item["medication"]["name"] == "Ibuprofeno"
        assert item["medication"]["presentation"] == "Comprimidos 400 mg"
        assert item["medication"]["deleted_at"] is not None


async def test_a_deleted_medication_cannot_start_a_new_treatment(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)
    await add_treatment(client, headers, created["id"], finished=True)
    await client.delete(f"{URL}/{created['id']}", headers=headers)

    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={
            "medication_id": created["id"],
            "quantity": "1",
            "frequency_hours": 8,
            "start_date": account_today(DEFAULT_TIMEZONE).isoformat(),
            "is_continuous": True,
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Medicamento no encontrado."


async def test_a_deleted_medication_can_be_added_again(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)
    await add_treatment(client, headers, created["id"], finished=True)
    await client.delete(f"{URL}/{created['id']}", headers=headers)

    again = await create(client, headers)

    assert again["id"] != created["id"]
    assert [m["id"] for m in (await client.get(URL, headers=headers)).json()] == [again["id"]]


# --- Duplicates ---


@pytest.mark.parametrize(
    "payload",
    [
        DEMO,
        {"name": "medicamento demo", "presentation": "COMPRIMIDOS 500 MG"},
        {"name": "  Medicamento Demo  ", "presentation": "Comprimidos 500 mg"},
    ],
)
async def test_create_refuses_a_duplicate_ignoring_case(
    client: AsyncClient, payload: dict[str, str]
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    await create(client, headers)

    response = await client.post(URL, headers=headers, json=payload)

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Ya tenés un medicamento cargado con ese nombre y esa presentación."
    )
    assert len((await client.get(URL, headers=headers)).json()) == 1


async def test_same_name_with_another_presentation_is_not_a_duplicate(
    client: AsyncClient,
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    await create(client, headers)

    await create(client, headers, presentation="Jarabe 120 ml")

    assert len((await client.get(URL, headers=headers)).json()) == 2


async def test_patch_refuses_turning_into_a_duplicate(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    await create(client, headers)
    other = await create(client, headers, presentation="Jarabe 120 ml")

    response = await client.patch(
        f"{URL}/{other['id']}", headers=headers, json={"presentation": "comprimidos 500 MG"}
    )

    assert response.status_code == 409


async def test_patch_to_its_own_values_is_not_a_duplicate(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)

    response = await client.patch(
        f"{URL}/{created['id']}", headers=headers, json={"name": "MEDICAMENTO DEMO"}
    )

    assert response.status_code == 200


async def test_two_accounts_can_have_the_same_medication(client: AsyncClient) -> None:
    await create(client, await register(client, "synthetic.owner@example.com"))

    await create(client, await register(client, "synthetic.other@example.com"))


async def test_the_database_also_refuses_a_live_duplicate(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """The partial unique index covers two requests racing past the service check."""
    headers = await register(client, "synthetic.owner@example.com")
    created = await create(client, headers)
    owner = (await db_session.get(Medication, created["id"])).user_id

    db_session.add(
        Medication(user_id=owner, name="MEDICAMENTO DEMO", presentation=DEMO["presentation"])
    )
    with pytest.raises(IntegrityError):
        await db_session.commit()
    await db_session.rollback()


# --- HU02: one account never reaches another account's medications ---


async def test_another_account_gets_404_on_get_patch_and_delete(client: AsyncClient) -> None:
    owner = await register(client, "synthetic.owner@example.com")
    created = await create(client, owner)
    other = await register(client, "synthetic.other@example.com")

    for medication_id in (created["id"], created["id"] + 1000):
        responses = [
            await client.get(f"{URL}/{medication_id}", headers=other),
            await client.patch(f"{URL}/{medication_id}", headers=other, json={"name": "Robado"}),
            await client.delete(f"{URL}/{medication_id}", headers=other),
        ]
        # Foreign and missing answer the same, so nothing reveals it exists.
        for response in responses:
            assert response.status_code == 404
            assert response.json()["detail"] == "Medicamento no encontrado."

    assert (await client.get(f"{URL}/{created['id']}", headers=owner)).json() == created


async def test_list_only_returns_own_medications(client: AsyncClient) -> None:
    owner = await register(client, "synthetic.owner@example.com")
    other = await register(client, "synthetic.other@example.com")
    mine = await create(client, owner, name="Propio")
    await create(client, other, name="Ajeno")

    response = await client.get(URL, headers=owner)

    assert [m["id"] for m in response.json()] == [mine["id"]]


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("post", "", DEMO),
        ("get", "", None),
        ("get", "/1", None),
        ("patch", "/1", {"name": "X"}),
        ("delete", "/1", None),
    ],
)
async def test_every_endpoint_requires_a_token(
    client: AsyncClient, method: str, path: str, body: dict | None
) -> None:
    response = await client.request(method, f"{URL}{path}", json=body)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


async def test_the_database_refuses_a_treatment_with_a_foreign_medication(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """B11: the composite foreign key ties a treatment to its owner's medication."""
    owner = await register(client, "synthetic.owner@example.com")
    created = await create(client, owner)
    await register(client, "synthetic.other@example.com")
    other_id = await db_session.scalar(
        text("SELECT id FROM users WHERE email = 'synthetic.other@example.com'")
    )

    with pytest.raises(IntegrityError):
        db_session.add(
            Treatment(
                user_id=uuid.UUID(str(other_id)),
                medication_id=created["id"],
                quantity=Decimal("1"),
                frequency_hours=8,
                start_date=date(2026, 1, 1),
                end_date=None,
                is_continuous=True,
            )
        )
        await db_session.flush()
    await db_session.rollback()


# --- B12: optional paging, everything by default ---


async def test_paging_is_optional_and_bounded(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    for name in ("Alfa", "Beta", "Gamma"):
        await create(client, headers, name=name)

    async def names(query: str) -> list[str]:
        response = await client.get(f"{URL}{query}", headers=headers)
        assert response.status_code == 200
        return [m["name"] for m in response.json()]

    assert await names("") == ["Alfa", "Beta", "Gamma"]
    assert await names("?limit=2") == ["Alfa", "Beta"]
    assert await names("?limit=2&offset=2") == ["Gamma"]
    assert await names("?offset=1") == ["Beta", "Gamma"]
    for query, message in (
        ("?limit=0", "Debe ser mayor o igual a 1."),
        ("?limit=201", "Debe ser menor o igual a 200."),
        ("?offset=-1", "Debe ser mayor o igual a 0."),
    ):
        response = await client.get(f"{URL}{query}", headers=headers)
        assert response.status_code == 422
        assert response.json()["detail"][0]["msg"] == message
