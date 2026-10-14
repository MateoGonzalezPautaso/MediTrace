"""Writing health data requires a standing consent on the current conditions.

Reading stays open after a revocation: the revocation notice promises the person
can still see what they had registered.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.consent_record import ConsentEvent, ConsentRecord

CONSENT_REQUIRED_BODY = {
    "detail": (
        "Para cargar o modificar datos de salud necesitás aceptar las condiciones de "
        "privacidad vigentes."
    ),
    "code": "consent_required",
}


async def register(client: AsyncClient) -> tuple[dict[str, str], str]:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "synthetic.owner@example.com",
            "full_name": "Synthetic Test User",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    assert response.status_code == 201
    body = response.json()
    return {"Authorization": f"Bearer {body['token']['access_token']}"}, body["user"]["id"]


async def seed_data(client: AsyncClient, headers: dict[str, str]) -> tuple[int, int]:
    """A medication and a continuous treatment with its daily time."""
    medication = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": "Medicamento de prueba", "presentation": "Comprimidos"},
    )
    assert medication.status_code == 201
    treatment = await client.post(
        "/api/v1/treatments", headers=headers,
        json={
            "medication_id": medication.json()["id"],
            "quantity": "1",
            "frequency_hours": 24,
            "start_date": "2026-01-01",
            "is_continuous": True,
        },
    )
    assert treatment.status_code == 201
    treatment_id = treatment.json()["id"]
    schedule = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule", headers=headers, json={"times": ["08:00"]}
    )
    assert schedule.status_code == 200
    return medication.json()["id"], treatment_id


async def writes(
    client: AsyncClient, headers: dict[str, str], medication_id: int, treatment_id: int
) -> dict[str, Response]:
    """One call to every write endpoint of medications, treatments and schedules."""
    return {
        "POST /medications": await client.post(
            "/api/v1/medications", headers=headers,
            json={"name": "Otro medicamento", "presentation": "Jarabe"},
        ),
        "PATCH /medications/{id}": await client.patch(
            f"/api/v1/medications/{medication_id}", headers=headers, json={"name": "Nuevo"}
        ),
        "DELETE /medications/{id}": await client.delete(
            f"/api/v1/medications/{medication_id}", headers=headers
        ),
        "POST /treatments": await client.post(
            "/api/v1/treatments", headers=headers,
            json={
                "medication_id": medication_id,
                "quantity": "1",
                "frequency_hours": 12,
                "start_date": "2026-01-01",
                "is_continuous": True,
            },
        ),
        "PATCH /treatments/{id}": await client.patch(
            f"/api/v1/treatments/{treatment_id}", headers=headers, json={"quantity": "2"}
        ),
        "PUT /treatments/{id}/schedule": await client.put(
            f"/api/v1/treatments/{treatment_id}/schedule", headers=headers,
            json={"times": ["09:00"]},
        ),
    }


async def reads(
    client: AsyncClient, headers: dict[str, str], medication_id: int, treatment_id: int
) -> dict[str, Response]:
    return {
        "GET /medications": await client.get("/api/v1/medications", headers=headers),
        "GET /medications/{id}": await client.get(
            f"/api/v1/medications/{medication_id}", headers=headers
        ),
        "GET /treatments": await client.get("/api/v1/treatments", headers=headers),
        "GET /treatments/{id}": await client.get(
            f"/api/v1/treatments/{treatment_id}", headers=headers
        ),
        "GET /treatments/{id}/schedule": await client.get(
            f"/api/v1/treatments/{treatment_id}/schedule", headers=headers
        ),
    }


async def test_after_revoking_every_write_is_refused_with_the_contract(
    client: AsyncClient,
) -> None:
    headers, _ = await register(client)
    medication_id, treatment_id = await seed_data(client, headers)
    assert (await client.post("/api/v1/consent/revoke", headers=headers)).status_code == 200

    for name, response in (await writes(client, headers, medication_id, treatment_id)).items():
        assert response.status_code == 403, name
        assert response.json() == CONSENT_REQUIRED_BODY, name


async def test_after_revoking_the_data_can_still_be_read(client: AsyncClient) -> None:
    headers, _ = await register(client)
    medication_id, treatment_id = await seed_data(client, headers)
    await client.post("/api/v1/consent/revoke", headers=headers)

    responses = await reads(client, headers, medication_id, treatment_id)

    for name, response in responses.items():
        assert response.status_code == 200, name
    assert responses["GET /treatments/{id}/schedule"].json()["times"] == ["08:00"]


async def test_a_refused_write_changes_nothing(client: AsyncClient) -> None:
    headers, _ = await register(client)
    medication_id, treatment_id = await seed_data(client, headers)
    before = await reads(client, headers, medication_id, treatment_id)
    await client.post("/api/v1/consent/revoke", headers=headers)

    await writes(client, headers, medication_id, treatment_id)

    after = await reads(client, headers, medication_id, treatment_id)
    assert {k: v.json() for k, v in after.items()} == {k: v.json() for k, v in before.items()}


async def test_granting_again_unlocks_the_writes(client: AsyncClient) -> None:
    headers, _ = await register(client)
    medication_id, treatment_id = await seed_data(client, headers)
    await client.post("/api/v1/consent/revoke", headers=headers)
    granted = await client.post(
        "/api/v1/consent/grant", headers=headers,
        json={"granted": True, "policy_version": POLICY_VERSION},
    )
    assert granted.status_code == 200

    response = await client.patch(
        f"/api/v1/medications/{medication_id}", headers=headers,
        json={"presentation": "Comprimidos 500 mg"},
    )
    assert response.status_code == 409  # still used by an active treatment, not 403
    response = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": "Otro medicamento", "presentation": "Jarabe"},
    )
    assert response.status_code == 201
    response = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule", headers=headers, json={"times": ["09:00"]}
    )
    assert response.status_code == 200


async def test_a_consent_on_an_outdated_version_blocks_writes(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, user_id = await register(client)
    medication_id, treatment_id = await seed_data(client, headers)
    # The latest decision on record accepted conditions that are no longer current.
    db_session.add(
        ConsentRecord(
            user_id=uuid.UUID(user_id),
            event=ConsentEvent.GRANTED,
            policy_version="0.9",
            created_at=datetime.now(timezone.utc) + timedelta(seconds=1),
        )
    )
    await db_session.commit()

    for name, response in (await writes(client, headers, medication_id, treatment_id)).items():
        assert response.status_code == 403, name
        assert response.json()["code"] == "consent_required", name
    for name, response in (await reads(client, headers, medication_id, treatment_id)).items():
        assert response.status_code == 200, name


@pytest.mark.parametrize(
    ("method", "url"),
    [
        ("post", "/api/v1/medications"),
        ("patch", "/api/v1/medications/1"),
        ("delete", "/api/v1/medications/1"),
        ("post", "/api/v1/treatments"),
        ("patch", "/api/v1/treatments/1"),
        ("put", "/api/v1/treatments/1/schedule"),
    ],
)
async def test_without_a_token_writes_are_401_not_403(
    client: AsyncClient, method: str, url: str
) -> None:
    response = await client.request(method, url, json={})
    assert response.status_code == 401
