import pytest
from httpx import AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.treatment_schedule import TreatmentSchedule

VALID_TREATMENT = {
    "quantity": "1",
    "frequency_hours": 8,
    "start_date": "2026-10-07",
    "end_date": "2026-10-21",
    "is_continuous": False,
}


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


async def add_treatment(
    client: AsyncClient, headers: dict[str, str], frequency_hours: int = 8
) -> int:
    response = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": "Medicamento de prueba", "presentation": "Comprimidos"},
    )
    assert response.status_code == 201
    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={**VALID_TREATMENT, "medication_id": response.json()["id"],
              "frequency_hours": frequency_hours},
    )
    assert response.status_code == 201
    return response.json()["id"]


def schedule_url(treatment_id: int) -> str:
    return f"/api/v1/treatments/{treatment_id}/schedule"


async def test_new_treatment_starts_without_times(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers)
    response = await client.get(schedule_url(treatment_id), headers=headers)
    assert response.status_code == 200
    assert response.json() == {
        "treatment_id": treatment_id, "frequency_hours": 8, "times": [], "required_times": 3,
    }


async def test_saves_times_associated_to_the_treatment(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers)
    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["22:00", "06:00", "14:00"]}
    )
    assert response.status_code == 200
    assert response.json()["times"] == ["06:00", "14:00", "22:00"]
    db_session.expunge_all()
    saved = await db_session.scalars(
        select(TreatmentSchedule.treatment_id).where(TreatmentSchedule.treatment_id == treatment_id)
    )
    assert len(list(saved)) == 3
    response = await client.get(schedule_url(treatment_id), headers=headers)
    assert response.json()["times"] == ["06:00", "14:00", "22:00"]


async def test_modifying_replaces_previous_times(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=12)
    await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["08:00", "20:00"]}
    )
    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["09:30", "21:30"]}
    )
    assert response.status_code == 200
    assert response.json()["times"] == ["09:30", "21:30"]
    assert await db_session.scalar(select(func.count(TreatmentSchedule.id))) == 2


@pytest.mark.parametrize(
    ("frequency_hours", "times"),
    [(8, ["08:00", "20:00"]), (24, ["08:00", "20:00"]), (12, ["08:00"])],
)
async def test_rejects_amount_of_times_that_does_not_match_frequency(
    client: AsyncClient, db_session: AsyncSession, frequency_hours: int, times: list[str]
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=frequency_hours)
    response = await client.put(schedule_url(treatment_id), headers=headers, json={"times": times})
    assert response.status_code == 422
    assert f"cada {frequency_hours} horas" in response.json()["detail"]
    assert await db_session.scalar(select(TreatmentSchedule.id)) is None


async def test_does_not_check_amount_when_interval_does_not_repeat_daily(
    client: AsyncClient,
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=5)
    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["07:00", "12:00"]}
    )
    assert response.status_code == 200
    assert response.json()["required_times"] is None


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({"times": []}, "Indicá al menos un horario."),
        ({"times": ["08:00", "08:00", "16:00"]}, "No repitas el mismo horario."),
        ({"times": ["8 de la mañana", "16:00", "00:00"]},
         "Ingresá un horario válido, por ejemplo 08:00."),
        ({}, "Este campo es obligatorio."),
    ],
)
async def test_invalid_times_are_reported_in_spanish_and_not_saved(
    client: AsyncClient, db_session: AsyncSession, payload: dict[str, list[str]], message: str
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers)
    response = await client.put(schedule_url(treatment_id), headers=headers, json=payload)
    assert response.status_code == 422
    errors = response.json()["detail"]
    assert message in [error["msg"] for error in errors]
    assert all("input" not in error for error in errors)
    assert await db_session.scalar(select(TreatmentSchedule.id)) is None


async def test_failed_modification_keeps_previous_times(client: AsyncClient) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=24)
    await client.put(schedule_url(treatment_id), headers=headers, json={"times": ["08:00"]})
    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["08:00", "20:00"]}
    )
    assert response.status_code == 422
    response = await client.get(schedule_url(treatment_id), headers=headers)
    assert response.json()["times"] == ["08:00"]


async def test_requires_authentication(client: AsyncClient) -> None:
    assert (await client.get(schedule_url(1))).status_code == 401
    assert (await client.put(schedule_url(1), json={"times": ["08:00"]})).status_code == 401


async def test_other_users_and_missing_treatments_are_not_found(client: AsyncClient) -> None:
    owner_headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, owner_headers, frequency_hours=24)
    other_headers = await register(client, "synthetic.other@example.com")
    for selected_id in (treatment_id, treatment_id + 1000):
        for response in (
            await client.get(schedule_url(selected_id), headers=other_headers),
            await client.put(
                schedule_url(selected_id), headers=other_headers, json={"times": ["08:00"]}
            ),
        ):
            assert response.status_code == 404
            assert response.json()["detail"] == "Tratamiento no encontrado."


async def test_times_are_deleted_with_their_treatment(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await db_session.execute(text("PRAGMA foreign_keys=ON"))
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=24)
    await client.put(schedule_url(treatment_id), headers=headers, json={"times": ["08:00"]})
    await db_session.execute(text("DELETE FROM treatments WHERE id = :id"), {"id": treatment_id})
    assert await db_session.scalar(select(TreatmentSchedule.id)) is None
