from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.core.timezone import DEFAULT_TIMEZONE, account_today
from app.models.treatment_schedule import TreatmentSchedule

# Relative dates: a fixed end date would turn the treatment into a finished one,
# whose schedule can no longer be changed, once the calendar passes it.
VALID_TREATMENT = {
    "quantity": "1",
    "frequency_hours": 8,
    "start_date": (account_today(DEFAULT_TIMEZONE) - timedelta(days=5)).isoformat(),
    "end_date": (account_today(DEFAULT_TIMEZONE) + timedelta(days=14)).isoformat(),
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
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "times"]
    assert f"cada {frequency_hours} horas" in error["msg"]
    assert await db_session.scalar(select(TreatmentSchedule.id)) is None


@pytest.mark.parametrize("frequency_hours", [5, 36, 48])
async def test_interval_that_does_not_repeat_daily_takes_only_the_first_time(
    client: AsyncClient, frequency_hours: int
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=frequency_hours)

    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["07:00", "12:00"]}
    )

    assert response.status_code == 422
    assert response.json()["detail"] == [
        {
            "type": "value_error",
            "loc": ["body", "times"],
            "msg": (
                f"El tratamiento es cada {frequency_hours} horas: indicá un solo horario, "
                "el de la primera toma. Las siguientes se calculan desde la fecha de inicio."
            ),
        }
    ]

    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["07:00"]}
    )
    assert response.status_code == 200
    assert response.json()["required_times"] == 1


@pytest.mark.parametrize(
    ("payload", "message", "loc"),
    [
        ({"times": []}, "Indicá al menos un horario.", ["body", "times"]),
        ({"times": ["08:00", "08:00", "16:00"]}, "No repitas el mismo horario.",
         ["body", "times"]),
        ({"times": ["8 de la mañana", "16:00", "00:00"]},
         "Ingresá un horario válido, por ejemplo 08:00.", ["body", "times", 0]),
        ({}, "Este campo es obligatorio.", ["body", "times"]),
    ],
)
async def test_invalid_times_are_reported_in_spanish_and_not_saved(
    client: AsyncClient,
    db_session: AsyncSession,
    payload: dict[str, list[str]],
    message: str,
    loc: list[str | int],
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers)
    response = await client.put(schedule_url(treatment_id), headers=headers, json=payload)
    assert response.status_code == 422
    errors = response.json()["detail"]
    # The loc names the field (or the exact time) so the form can mark it.
    assert {"msg": message, "loc": loc} in [
        {"msg": error["msg"], "loc": error["loc"]} for error in errors
    ]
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
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=24)
    await client.put(schedule_url(treatment_id), headers=headers, json={"times": ["08:00"]})
    await db_session.execute(text("DELETE FROM treatments WHERE id = :id"), {"id": treatment_id})
    assert await db_session.scalar(select(TreatmentSchedule.id)) is None


@pytest.mark.parametrize(
    ("frequency_hours", "times"),
    [
        (8, ["08:00", "16:00", "00:00"]),
        (8, ["07:30", "15:00", "23:00"]),
        (12, ["08:00", "20:00"]),
        (12, ["08:00", "21:00"]),
        (6, ["06:00", "12:00", "18:00", "00:00"]),
        (1, [f"{hour:02d}:00" for hour in range(24)]),
    ],
)
async def test_accepts_times_spread_every_frequency(
    client: AsyncClient, frequency_hours: int, times: list[str]
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=frequency_hours)

    response = await client.put(schedule_url(treatment_id), headers=headers, json={"times": times})

    assert response.status_code == 200, response.text


@pytest.mark.parametrize(
    ("frequency_hours", "times", "tolerance"),
    [
        (8, ["08:00", "09:00", "10:00"], 60),
        (8, ["08:00", "16:00", "22:00"], 60),
        (12, ["08:00", "10:00"], 60),
        (12, ["08:00", "21:30"], 60),
        (1, [f"{hour:02d}:00" for hour in range(23)] + ["23:20"], 15),
    ],
)
async def test_rejects_times_not_spread_every_frequency(
    client: AsyncClient,
    db_session: AsyncSession,
    frequency_hours: int,
    times: list[str],
    tolerance: int,
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=frequency_hours)

    response = await client.put(schedule_url(treatment_id), headers=headers, json={"times": times})

    assert response.status_code == 422
    assert response.json()["detail"] == [
        {
            "type": "value_error",
            "loc": ["body", "times"],
            "msg": (
                f"Los horarios tienen que estar separados cada {frequency_hours} horas "
                f"(con hasta {tolerance} minutos de diferencia)."
            ),
        }
    ]
    assert await db_session.scalar(select(TreatmentSchedule.id)) is None


@pytest.mark.parametrize(
    ("frequency_hours", "times"),
    [(5, ["07:00"]), (24, ["03:00"]), (48, ["23:59"])],
)
async def test_spacing_is_not_checked_when_the_interval_does_not_repeat_daily(
    client: AsyncClient, frequency_hours: int, times: list[str]
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    treatment_id = await add_treatment(client, headers, frequency_hours=frequency_hours)

    response = await client.put(schedule_url(treatment_id), headers=headers, json={"times": times})

    assert response.status_code == 200


async def test_schedule_of_a_finished_treatment_cannot_be_changed(
    client: AsyncClient,
) -> None:
    headers = await register(client, "synthetic.owner@example.com")
    medication = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": "Medicamento de prueba", "presentation": "Comprimidos"},
    )
    treatment = await client.post(
        "/api/v1/treatments", headers=headers,
        json={**VALID_TREATMENT, "medication_id": medication.json()["id"],
              "frequency_hours": 24, "start_date": "2026-01-01", "end_date": "2026-01-31"},
    )
    assert treatment.status_code == 201
    treatment_id = treatment.json()["id"]

    response = await client.put(
        schedule_url(treatment_id), headers=headers, json={"times": ["08:00"]}
    )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "El tratamiento ya finalizó: no se pueden modificar sus horarios."
    )
    # It can still be read.
    assert (await client.get(schedule_url(treatment_id), headers=headers)).status_code == 200
