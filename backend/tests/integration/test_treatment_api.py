from datetime import timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.core.timezone import DEFAULT_TIMEZONE, account_today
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
        # Fechas relativas a hoy: con fechas fijas el tratamiento pasa a «finished»
        # cuando llega el fin y el test falla según el día en que se corre.
        "start_date": day(-7),
        "end_date": None if continuous else day(7),
    }
    response = await client.post("/api/v1/treatments", headers=headers, json=payload)
    assert response.status_code == 201
    body = response.json()
    # Same shape as GET /treatments/{id}: the medication comes embedded.
    assert body["medication"]["id"] == medication_id
    assert body["medication"]["name"] == "Medicamento de prueba"
    assert body["status"] == "active"
    assert "user_id" not in body
    for field, value in payload.items():
        if field == "medication_id":
            continue
        if field == "quantity":
            assert Decimal(body[field]) == Decimal(str(value))
        else:
            assert body[field] == value
    detail = await client.get(f"/api/v1/treatments/{body['id']}", headers=headers)
    assert detail.json() == body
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
            "end_date": None if continuous else "2099-12-31",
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
    """HU04: deleting a medication used only in finished treatments keeps the history."""
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={**VALID_TREATMENT, "medication_id": medication_id,
              "start_date": "2000-01-01", "end_date": "2000-01-02"},
    )
    assert response.status_code == 201
    treatment_id = response.json()["id"]

    response = await client.delete(f"/api/v1/medications/{medication_id}", headers=headers)

    assert response.status_code == 204
    [item] = (await client.get("/api/v1/treatments", headers=headers)).json()
    assert item["id"] == treatment_id
    assert item["medication"]["name"] == "Medicamento de prueba"
    assert item["medication"]["presentation"] == "Comprimidos"
    assert item["medication"]["deleted_at"] is not None


def day(offset: int) -> str:
    """Fecha relativa a hoy, para que los tests no dependan del día en que se corren."""
    return (account_today(DEFAULT_TIMEZONE) + timedelta(days=offset)).isoformat()


async def add_named_medication(client: AsyncClient, headers: dict[str, str], name: str) -> int:
    response = await client.post(
        "/api/v1/medications", headers=headers,
        json={"name": name, "presentation": "Comprimidos 500 mg"},
    )
    assert response.status_code == 201
    return response.json()["id"]


async def add_treatment(
    client: AsyncClient,
    headers: dict[str, str],
    medication_id: int,
    start: int = -10,
    end: int | None = 5,
    **changes: object,
) -> dict:
    payload = {
        **VALID_TREATMENT,
        "medication_id": medication_id,
        "start_date": day(start),
        "end_date": None if end is None else day(end),
        "is_continuous": end is None,
        **changes,
    }
    response = await client.post("/api/v1/treatments", headers=headers, json=payload)
    assert response.status_code == 201
    return response.json()


async def test_list_and_detail_require_authentication(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/treatments")).status_code == 401
    assert (await client.get("/api/v1/treatments/1")).status_code == 401


async def test_list_is_empty_when_user_has_no_treatments(client: AsyncClient) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    response = await client.get("/api/v1/treatments", headers=headers)
    assert response.status_code == 200
    assert response.json() == []


async def test_list_shows_medication_dose_frequency_and_period(client: AsyncClient) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_named_medication(client, headers, "Medicamento Demo")
    created = await add_treatment(
        client, headers, medication_id, start=-3, end=10, quantity="1.5", frequency_hours=12
    )

    response = await client.get("/api/v1/treatments", headers=headers)

    assert response.status_code == 200
    [item] = response.json()
    assert item["id"] == created["id"]
    assert item["medication"]["name"] == "Medicamento Demo"
    assert item["medication"]["presentation"] == "Comprimidos 500 mg"
    assert Decimal(item["quantity"]) == Decimal("1.5")
    assert item["frequency_hours"] == 12
    assert item["start_date"] == day(-3)
    assert item["end_date"] == day(10)
    assert item["is_continuous"] is False


@pytest.mark.parametrize(
    ("start", "end", "expected_status", "expected_label"),
    [
        (-10, None, "active", "Activo"),
        (-10, 5, "active", "Activo"),
        (-10, 0, "active", "Activo"),
        (0, 0, "active", "Activo"),
        (-10, -1, "finished", "Finalizado"),
        (-400, -300, "finished", "Finalizado"),
    ],
)
async def test_status_and_text_label(
    client: AsyncClient,
    start: int,
    end: int | None,
    expected_status: str,
    expected_label: str,
) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    await add_treatment(client, headers, medication_id, start=start, end=end)

    [item] = (await client.get("/api/v1/treatments", headers=headers)).json()

    assert item["status"] == expected_status
    # El estado viaja también como texto: no depende solo del color (WCAG 1.4.1).
    assert item["status_label"] == expected_label
    assert item["is_active"] is (expected_status == "active")


async def test_status_filter_returns_only_requested_group(client: AsyncClient) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)
    active = await add_treatment(client, headers, medication_id, end=5)
    continuous = await add_treatment(client, headers, medication_id, end=None)
    finished = await add_treatment(client, headers, medication_id, start=-10, end=-1)

    async def ids(query: str) -> set[int]:
        response = await client.get(f"/api/v1/treatments{query}", headers=headers)
        assert response.status_code == 200
        return {item["id"] for item in response.json()}

    assert await ids("?status=active") == {active["id"], continuous["id"]}
    assert await ids("?status=finished") == {finished["id"]}
    assert await ids("?status=all") == {active["id"], continuous["id"], finished["id"]}
    assert await ids("") == {active["id"], continuous["id"], finished["id"]}


async def test_status_filter_rejects_unknown_value(client: AsyncClient) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    response = await client.get("/api/v1/treatments?status=pending", headers=headers)
    assert response.status_code == 422


async def test_list_puts_active_first_then_orders_by_medication_name(
    client: AsyncClient,
) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    zeta = await add_named_medication(client, headers, "Zeta")
    alfa = await add_named_medication(client, headers, "Alfa")
    beta = await add_named_medication(client, headers, "Beta")
    await add_treatment(client, headers, zeta, end=5)
    await add_treatment(client, headers, alfa, start=-10, end=-1)  # finalizado
    await add_treatment(client, headers, beta, end=None)

    items = (await client.get("/api/v1/treatments", headers=headers)).json()

    assert [i["medication"]["name"] for i in items] == ["Beta", "Zeta", "Alfa"]
    assert [i["status"] for i in items] == ["active", "active", "finished"]


async def test_list_only_includes_own_treatments(client: AsyncClient) -> None:
    owner_headers, _ = await register(client, "synthetic.owner@example.com")
    other_headers, _ = await register(client, "synthetic.other@example.com")
    owner_medication = await add_medication(client, owner_headers)
    other_medication = await add_medication(client, other_headers)
    owner_treatment = await add_treatment(client, owner_headers, owner_medication)
    await add_treatment(client, other_headers, other_medication)

    items = (await client.get("/api/v1/treatments", headers=owner_headers)).json()

    assert [item["id"] for item in items] == [owner_treatment["id"]]


async def test_detail_returns_same_data_as_list(client: AsyncClient) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_named_medication(client, headers, "Medicamento Demo")
    created = await add_treatment(client, headers, medication_id, start=-10, end=-1)

    response = await client.get(f"/api/v1/treatments/{created['id']}", headers=headers)

    assert response.status_code == 200
    detail = response.json()
    assert detail["medication"]["name"] == "Medicamento Demo"
    assert detail["status"] == "finished"
    assert detail["status_label"] == "Finalizado"
    listed = (await client.get("/api/v1/treatments", headers=headers)).json()
    assert detail == listed[0]


async def test_detail_of_missing_or_foreign_treatment_is_404(client: AsyncClient) -> None:
    owner_headers, _ = await register(client, "synthetic.owner@example.com")
    other_headers, _ = await register(client, "synthetic.other@example.com")
    medication_id = await add_medication(client, owner_headers)
    treatment = await add_treatment(client, owner_headers, medication_id)

    # Ajeno y inexistente responden igual: no se revela que existe en otra cuenta.
    for treatment_id in (treatment["id"], treatment["id"] + 1000):
        response = await client.get(f"/api/v1/treatments/{treatment_id}", headers=other_headers)
        assert response.status_code == 404
        assert response.json()["detail"] == "Tratamiento no encontrado."


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"frequency_hours": 0}, "Debe ser mayor o igual a 1."),
        ({"frequency_hours": 721}, "Debe ser menor o igual a 720."),
        ({"start_date": "1999-12-31"}, "Ingresá una fecha entre el año 2000 y el 2100."),
        ({"end_date": "2101-01-01"}, "Ingresá una fecha entre el año 2000 y el 2100."),
        (
            {"start_date": "0202-01-01", "end_date": "0202-01-02"},
            "Ingresá una fecha entre el año 2000 y el 2100.",
        ),
    ],
)
async def test_frequency_and_dates_are_bounded(
    client: AsyncClient, db_session: AsyncSession, changes: dict, message: str
) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)

    response = await client.post(
        "/api/v1/treatments", headers=headers,
        json={**VALID_TREATMENT, "medication_id": medication_id, **changes},
    )

    assert response.status_code == 422
    assert message in [error["msg"] for error in response.json()["detail"]]
    assert await db_session.scalar(select(Treatment.id)) is None


@pytest.mark.parametrize("frequency_hours", [1, 720])
async def test_frequency_limits_are_inclusive(client: AsyncClient, frequency_hours: int) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    medication_id = await add_medication(client, headers)

    await add_treatment(client, headers, medication_id, frequency_hours=frequency_hours)


async def test_treatment_list_paging_is_optional_and_bounded(client: AsyncClient) -> None:
    headers, _ = await register(client, "synthetic.owner@example.com")
    ids = []
    for name in ("Alfa", "Beta", "Gamma"):
        medication_id = await add_named_medication(client, headers, name)
        ids.append((await add_treatment(client, headers, medication_id))["id"])

    async def listed(query: str) -> list[int]:
        response = await client.get(f"/api/v1/treatments{query}", headers=headers)
        assert response.status_code == 200
        return [item["id"] for item in response.json()]

    assert await listed("") == ids
    assert await listed("?limit=2") == ids[:2]
    assert await listed("?limit=2&offset=2") == ids[2:]
    assert await listed("?status=active&offset=1") == ids[1:]
    for query in ("?limit=0", "?limit=201", "?offset=-1"):
        response = await client.get(f"/api/v1/treatments{query}", headers=headers)
        assert response.status_code == 422
