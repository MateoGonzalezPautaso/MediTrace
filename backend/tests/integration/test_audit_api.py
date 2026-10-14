"""The audit trail promised by the privacy notice ("Datos de acceso y auditoría").

Every login, failed or not, and every change to the account's data leaves an event
the person can read back from ``GET /auth/me/activity``. Events carry codes and
ids only, never content.
"""

from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.audit import AuditEvent
from app.models.user import User

ACTIVITY = "/api/v1/auth/me/activity"
PASSWORD = "Synthetic#2026"
MEDICATION_NAME = "Medicamento Sintético Auditado"


async def _register(client: AsyncClient, email: str = "auditada@example.com") -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Persona Sintética",
            "password": PASSWORD,
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']['access_token']}"}


async def _login(client: AsyncClient, email: str, password: str = PASSWORD) -> int:
    response = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    return response.status_code


async def _activity(client: AsyncClient, headers: dict[str, str], **params: int) -> list[dict]:
    response = await client.get(ACTIVITY, headers=headers, params=params)
    assert response.status_code == 200
    return response.json()


async def _all_rows(db: AsyncSession) -> list[AuditEvent]:
    return list(await db.scalars(select(AuditEvent)))


def _actions(events: list[dict]) -> list[str]:
    return [event["action"] for event in events]


async def test_registration_records_the_account_and_the_consent(client: AsyncClient) -> None:
    headers = await _register(client)

    events = await _activity(client, headers)

    assert sorted(_actions(events)) == ["account_registered", "consent_granted"]
    consent = next(event for event in events if event["action"] == "consent_granted")
    assert consent["resource_type"] == "privacy_policy"
    assert consent["resource_id"] == POLICY_VERSION
    assert consent["action_label"] == "Aceptación de las condiciones de privacidad"


async def test_logins_are_recorded_including_failed_ones(client: AsyncClient) -> None:
    headers = await _register(client)

    assert await _login(client, "auditada@example.com", "Contraseña#Equivocada1") == 401
    assert await _login(client, "auditada@example.com") == 200

    events = await _activity(client, headers)
    logins = [event for event in events if event["action"] == "login"]
    assert [(event["outcome"], event["reason"]) for event in logins] == [
        ("success", None),
        ("failure", "invalid_credentials"),
    ]
    assert logins[1]["action_label"] == "Inicio de sesión"


async def test_a_failed_login_with_an_unknown_email_stores_neither_account_nor_email(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    assert await _login(client, "nadie.registrado@example.com") == 401

    rows = await _all_rows(db_session)
    assert len(rows) == 1
    assert rows[0].user_id is None
    assert (rows[0].action, rows[0].outcome) == ("login", "failure")
    stored = " ".join(str(getattr(rows[0], column.key)) for column in AuditEvent.__table__.c)
    assert "nadie.registrado" not in stored


async def test_logout_is_recorded(client: AsyncClient) -> None:
    headers = await _register(client)

    response = await client.post("/api/v1/auth/logout")

    assert response.status_code == 200
    assert _actions(await _activity(client, headers))[0] == "logout"


async def test_reusing_a_rotated_refresh_token_is_recorded(client: AsyncClient) -> None:
    headers = await _register(client)
    stolen = client.cookies.get("meditrace_refresh")
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200

    client.cookies.set("meditrace_refresh", stolen, path="/api/v1/auth")
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401

    latest = (await _activity(client, headers))[0]
    assert latest["action"] == "session_reuse_detected"
    assert latest["outcome"] == "failure"


async def test_changes_to_health_data_are_recorded_with_ids_but_without_content(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _register(client)
    medication = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={"name": MEDICATION_NAME, "presentation": "Comprimidos"},
    )
    medication_id = medication.json()["id"]
    await client.patch(
        f"/api/v1/medications/{medication_id}",
        headers=headers,
        json={"presentation": "Gotas"},
    )
    treatment = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": medication_id,
            "quantity": "1",
            "frequency_hours": 24,
            "start_date": "2026-01-01",
            "is_continuous": True,
        },
    )
    treatment_id = treatment.json()["id"]
    schedule = await client.put(
        f"/api/v1/treatments/{treatment_id}/schedule",
        headers=headers,
        json={"times": ["08:00"]},
    )
    assert schedule.status_code == 200

    events = await _activity(client, headers)

    recorded = [
        (event["action"], event["resource_type"], event["resource_id"])
        for event in events
        if event["resource_type"] in {"medication", "treatment"}
    ]
    assert recorded == [
        ("schedule_updated", "treatment", str(treatment_id)),
        ("treatment_created", "treatment", str(treatment_id)),
        ("medication_updated", "medication", str(medication_id)),
        ("medication_created", "medication", str(medication_id)),
    ]
    for row in await _all_rows(db_session):
        stored = " ".join(str(getattr(row, column.key)) for column in AuditEvent.__table__.c)
        assert MEDICATION_NAME not in stored
        assert "Gotas" not in stored


async def test_deleting_a_medication_is_recorded(client: AsyncClient) -> None:
    headers = await _register(client)
    medication = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={"name": MEDICATION_NAME, "presentation": "Comprimidos"},
    )
    medication_id = medication.json()["id"]

    response = await client.delete(f"/api/v1/medications/{medication_id}", headers=headers)

    assert response.status_code == 204
    latest = (await _activity(client, headers))[0]
    assert (latest["action"], latest["resource_id"]) == ("medication_deleted", str(medication_id))


async def test_a_refused_change_leaves_no_event(client: AsyncClient) -> None:
    headers = await _register(client)
    payload = {"name": MEDICATION_NAME, "presentation": "Comprimidos"}
    first = await client.post("/api/v1/medications", headers=headers, json=payload)
    assert first.status_code == 201

    duplicate = await client.post("/api/v1/medications", headers=headers, json=payload)

    assert duplicate.status_code == 409
    created = [e for e in await _activity(client, headers) if e["action"] == "medication_created"]
    assert len(created) == 1


async def test_revoking_consent_is_recorded_without_the_free_text_reason(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _register(client)
    reason = "Motivo sintético que no debe copiarse"

    response = await client.post(
        "/api/v1/consent/revoke", headers=headers, json={"reason": reason}
    )

    assert response.status_code == 200
    latest = (await _activity(client, headers))[0]
    assert latest["action"] == "consent_revoked"
    for row in await _all_rows(db_session):
        assert row.reason != reason


async def test_the_activity_is_readable_after_revoking_consent(client: AsyncClient) -> None:
    headers = await _register(client)
    await client.post("/api/v1/consent/revoke", headers=headers, json={})

    response = await client.get(ACTIVITY, headers=headers)

    assert response.status_code == 200


async def test_each_account_only_sees_its_own_activity(client: AsyncClient) -> None:
    first = await _register(client, "primera@example.com")
    await _register(client, "segunda@example.com")
    assert await _login(client, "segunda@example.com", "Contraseña#Equivocada1") == 401

    events = await _activity(client, first)

    assert sorted(_actions(events)) == ["account_registered", "consent_granted"]


async def test_the_activity_requires_a_token(client: AsyncClient) -> None:
    response = await client.get(ACTIVITY)

    assert response.status_code == 401


async def test_the_activity_is_paginated_newest_first(client: AsyncClient) -> None:
    headers = await _register(client)
    for _ in range(3):
        assert await _login(client, "auditada@example.com") == 200

    first_page = await _activity(client, headers, limit=2)
    second_page = await _activity(client, headers, limit=2, offset=2)

    assert len(first_page) == 2
    assert {event["id"] for event in first_page}.isdisjoint(e["id"] for e in second_page)
    timestamps = [event["created_at"] for event in first_page + second_page]
    assert timestamps == sorted(timestamps, reverse=True)


async def test_the_activity_rejects_an_invalid_page(client: AsyncClient) -> None:
    headers = await _register(client)

    for params in ({"limit": 0}, {"limit": 201}, {"offset": -1}):
        response = await client.get(ACTIVITY, headers=headers, params=params)
        assert response.status_code == 422


async def test_deleting_the_account_keeps_the_events_but_drops_the_link(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """What HU31 relies on: the trail stays anonymous until the retention purge."""
    await _register(client)

    await db_session.execute(delete(User))
    await db_session.commit()
    db_session.expire_all()

    rows = await _all_rows(db_session)
    assert rows
    assert all(row.user_id is None for row in rows)
