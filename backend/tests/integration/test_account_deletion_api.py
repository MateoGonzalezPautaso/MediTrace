import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.user import User
from app.services.user_data_service import DELETION_POLICY_VERSION
from tests.account_deletion_helpers import assert_erased, seed_graph, table_counts
from tests.integration.test_auth_session_api import REGISTRATION

URL = "/api/v1/user-data/deletion"
PAYLOAD = {
    "password": REGISTRATION["password"],
    "confirmed": True,
    "policy_version": DELETION_POLICY_VERSION,
}


async def register(
    client: AsyncClient, email: str = "delete@example.com"
) -> tuple[uuid.UUID, dict]:
    response = await client.post("/api/v1/auth/register", json={**REGISTRATION, "email": email})
    assert response.status_code == 201
    body = response.json()
    return uuid.UUID(body["user"]["id"]), {
        "Authorization": f"Bearer {body['token']['access_token']}"
    }


async def test_hard_delete_covers_every_relation_and_preserves_other_people(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner, headers = await register(client)
    cookie = client.cookies.get(get_settings().refresh_cookie_name)
    second = await client.post(
        "/api/v1/auth/login",
        json={
            "email": "delete@example.com",
            "password": REGISTRATION["password"],
        },
    )
    second_access = {"Authorization": f"Bearer {second.json()['token']['access_token']}"}
    second_cookie = client.cookies.get(get_settings().refresh_cookie_name)
    peer, peer_headers = await register(client, "peer@example.com")
    third, _ = await register(client, "third@example.com")
    graph = await seed_graph(db_session, owner, peer, third, "delete@example.com")
    await client.post(
        "/api/v1/consent/revoke", headers=headers, json={"reason": "Prueba sintética"}
    )
    before = await table_counts(db_session)

    info = await client.get(URL + "-info", headers=headers)
    assert info.status_code == 200 and len(info.json()["consequences"]) >= 4
    response = await client.post(URL, headers=headers, json=PAYLOAD)
    assert response.status_code == 200
    assert response.json()["completed_at"]
    assert response.headers["cache-control"] == "no-store"
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert "Path=/api/v1/auth" in response.headers["set-cookie"]
    db_session.expire_all()
    assert await db_session.get(User, owner) is None
    await assert_erased(db_session, owner, "delete@example.com", graph)
    after = await table_counts(db_session)
    assert after["users"] == before["users"] - 1
    assert after["dose_reminders"] == 1 and after["caregiver_alerts"] == 1
    assert after["stock_alerts"] == 1
    assert after["catalog_medications"] == before["catalog_medications"]
    assert (await client.get("/api/v1/auth/me", headers=peer_headers)).status_code == 200
    for token in (headers, second_access):
        assert (await client.get("/api/v1/auth/me", headers=token)).status_code == 401
    for refresh in (cookie, second_cookie):
        client.cookies.clear()
        client.cookies.set(get_settings().refresh_cookie_name, refresh)
        assert (await client.post("/api/v1/auth/refresh")).status_code == 401
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={
                "email": "delete@example.com",
                "password": REGISTRATION["password"],
            },
        )
    ).status_code == 401
    for link_id in graph["caregiver_links"]:
        assert (
            await client.get(
                f"/api/v1/caregivers/cared-people/{link_id}",
                headers=peer_headers,
            )
        ).status_code == 404
    assert (await client.post(URL, headers=headers, json=PAYLOAD)).status_code == 401
    # A fresh registration cannot inherit old invitations or any records.
    new_owner, new_headers = await register(client)
    assert new_owner != owner
    assert (await client.get("/api/v1/medications", headers=new_headers)).json() == []
    assert (await client.get("/api/v1/caregivers/cared-people", headers=new_headers)).json() == []


@pytest.mark.parametrize(
    "patch,expected",
    [
        ({"confirmed": False}, 422),
        ({"confirmed": "true"}, 422),
        ({"password": "Incorrecta#2026"}, 422),
        ({"policy_version": "old"}, 409),
        ({"user_id": "another-account"}, 422),
    ],
)
async def test_invalid_requests_leave_all_data_untouched(
    client: AsyncClient,
    db_session: AsyncSession,
    patch: dict,
    expected: int,
) -> None:
    _owner, headers = await register(client)
    before = await table_counts(db_session)
    response = await client.post(URL, headers=headers, json={**PAYLOAD, **patch})
    assert response.status_code == expected
    assert PAYLOAD["password"] not in response.text
    assert await table_counts(db_session) == before


async def test_requires_session_confirmation_password_and_rate_limits_attempts(
    client: AsyncClient,
) -> None:
    assert (await client.post(URL, json=PAYLOAD)).status_code == 401
    _, headers = await register(client)
    for field in ("confirmed", "password", "policy_version"):
        assert (
            await client.post(
                URL,
                headers=headers,
                json={key: value for key, value in PAYLOAD.items() if key != field},
            )
        ).status_code == 422
    for _ in range(5):
        assert (
            await client.post(
                URL,
                headers=headers,
                json={
                    **PAYLOAD,
                    "password": "Incorrecta#2026",
                },
            )
        ).status_code == 422
    blocked = await client.post(URL, headers=headers, json=PAYLOAD)
    assert blocked.status_code == 429 and "retry-after" in blocked.headers


async def test_a_database_failure_rolls_back_the_whole_deletion(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner, headers = await register(client)
    peer, _ = await register(client, "peer@example.com")
    third, _ = await register(client, "third@example.com")
    await seed_graph(db_session, owner, peer, third, "delete@example.com")
    before = await table_counts(db_session)
    bind = db_session.bind
    assert bind is not None

    def fail_late(_conn, _cursor, statement, _params, _context, _many) -> None:
        if statement.startswith("DELETE FROM users"):
            raise RuntimeError("Synthetic database failure")

    event.listen(bind.sync_engine, "before_cursor_execute", fail_late)
    try:
        response = await client.post(URL, headers=headers, json=PAYLOAD)
        assert response.status_code == 500
        assert "Synthetic database failure" not in response.text
    finally:
        event.remove(bind.sync_engine, "before_cursor_execute", fail_late)
    assert await table_counts(db_session) == before
    assert await db_session.scalar(select(User.id).where(User.id == owner)) == owner
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 200
