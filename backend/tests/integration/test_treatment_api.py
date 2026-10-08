from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.treatment import Treatment

VALID_TREATMENT = {
    "quantity": "0.5",
    "frequency_hours": 8,
    "start_date": "2026-10-07",
    "end_date": "2026-10-21",
    "is_continuous": False,
}


async def register(client: AsyncClient, email: str) -> tuple[dict[str, str], str]:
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
    body = response.json()
    return {"Authorization": f"Bearer {body['token']['access_token']}"}, body["user"]["id"]


async def add_medication(client: AsyncClient, headers: dict[str, str]) -> int:
    response = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": "Medicamento de prueba", "presentation": "Comprimidos"},
    )
    assert response.status_code == 201
    return response.json()["id"]


@pytest.mark.parametrize("continuous", [False, True])
async def test_creates_and_persists_treatment_for_authenticated_user(
    client: AsyncClient, db_session: AsyncSession, continuous: bool
) -> None:
    headers, user_id = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    payload = {
        **VALID_TREATMENT, "medication_id": medication_id,
        "is_continuous": continuous,
        "end_date": None if continuous else VALID_TREATMENT["end_date"],
    }
    response = await client.post("/api/v1/treatments", headers=headers, json=payload)
    assert response.status_code == 201
    body = response.json()
    assert body["user_id"] == user_id
    for field, value in payload.items():
        if field == "quantity":
            assert Decimal(body[field]) == Decimal(str(value))
        else:
            assert body[field] == value
    db_session.expunge_all()
    saved = await db_session.scalar(select(Treatment).where(Treatment.id == body["id"]))
    assert saved is not None
    assert str(saved.user_id) == user_id
    assert saved.quantity == Decimal("0.5")
    assert saved.frequency_hours == 8
    assert saved.is_continuous is continuous


async def test_requires_authentication(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/treatments", json={**VALID_TREATMENT, "medication_id": 1}
    )
    assert response.status_code == 401


async def test_rejects_missing_and_other_users_medications(client: AsyncClient) -> None:
    owner_headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, owner_headers)
    other_headers, _ = await register(client, "synthetic.other@example.com")
    for selected_id in (medication_id, medication_id + 1000):
        response = await client.post(
            "/api/v1/treatments", headers=other_headers,
            json={**VALID_TREATMENT, "medication_id": selected_id},
        )
        assert response.status_code == 404
        assert response.json()["detail"] == "Medicamento no encontrado."


async def test_validation_errors_do_not_persist_treatments(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    payload = {**VALID_TREATMENT, "medication_id": medication_id}
    invalid_payloads = [
        {**payload, "end_date": "2026-10-06"},
        {**payload, "quantity": 0},
        {**payload, "user_id": "another-account"},
        {key: value for key, value in payload.items() if key != "frequency_hours"},
    ]
    for invalid_payload in invalid_payloads:
        response = await client.post("/api/v1/treatments", headers=headers, json=invalid_payload)
        assert response.status_code == 422
        assert all("input" not in error for error in response.json()["detail"])
    assert await db_session.scalar(select(Treatment.id)) is None


@pytest.mark.parametrize("continuous", [False, True])
async def test_medication_in_active_treatment_cannot_be_edited_or_deleted(
    client: AsyncClient, continuous: bool
) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={
            **VALID_TREATMENT, "medication_id": medication_id,
            "end_date": None if continuous else "9999-12-31",
            "is_continuous": continuous,
        },
    )
    assert response.status_code == 201
    assert (await client.patch(
        f"/api/v1/medications/{medication_id}", headers=headers,
        json={"name": "Nuevo nombre"},
    )).status_code == 409
    assert (await client.delete(
        f"/api/v1/medications/{medication_id}", headers=headers,
    )).status_code == 409


async def test_finished_treatment_preserves_medication_history(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await db_session.execute(text("PRAGMA foreign_keys=ON"))
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={**VALID_TREATMENT, "medication_id": medication_id,
              "start_date": "2000-01-01", "end_date": "2000-01-02"},
    )
    assert response.status_code == 201
    response = await client.delete(f"/api/v1/medications/{medication_id}", headers=headers)
    assert response.status_code == 409
    assert "historial" in response.json()["detail"]
