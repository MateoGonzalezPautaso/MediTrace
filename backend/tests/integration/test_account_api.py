"""«Mi perfil»: change the name and the avatar color."""

from typing import get_args

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.audit import AuditEvent
from app.models.user import AVATAR_COLORS
from app.schemas.user import AvatarColor

REGISTRATION = {
    "email": "ana.perez@example.com",
    "full_name": "Ana Pérez",
    "password": "Synthetic#2026",
    "consent": {"granted": True, "policy_version": POLICY_VERSION},
}
CREDENTIALS = {"email": "ana.perez@example.com", "password": "Synthetic#2026"}


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _register(client: AsyncClient) -> str:
    response = await client.post("/api/v1/auth/register", json=REGISTRATION)
    assert response.status_code == 201, response.text
    return response.json()["token"]["access_token"]


async def _actions(db_session: AsyncSession) -> list[tuple[str, str]]:
    events = (
        await db_session.execute(select(AuditEvent).order_by(AuditEvent.created_at))
    ).scalars()
    return [(event.action, event.outcome) for event in events]


def test_the_palette_names_match_the_schema() -> None:
    assert tuple(get_args(AvatarColor)) == AVATAR_COLORS


async def test_changes_the_name_and_the_avatar_color(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register(client)

    response = await client.patch(
        "/api/v1/auth/me",
        json={"full_name": "  Ana María Pérez ", "avatar_color": "violet"},
        headers=_auth(token),
    )

    assert response.status_code == 200, response.text
    assert response.json()["full_name"] == "Ana María Pérez"
    assert response.json()["avatar_color"] == "violet"
    me = (await client.get("/api/v1/auth/me", headers=_auth(token))).json()
    assert (me["full_name"], me["avatar_color"]) == ("Ana María Pérez", "violet")
    assert ("account_updated", "success") in await _actions(db_session)


async def test_only_the_fields_sent_change_and_null_resets_the_color(client: AsyncClient) -> None:
    token = await _register(client)
    await client.patch("/api/v1/auth/me", json={"avatar_color": "amber"}, headers=_auth(token))

    renamed = await client.patch(
        "/api/v1/auth/me", json={"full_name": "Ana P."}, headers=_auth(token)
    )
    assert renamed.json()["avatar_color"] == "amber"

    reset = await client.patch("/api/v1/auth/me", json={"avatar_color": None}, headers=_auth(token))
    assert (reset.json()["full_name"], reset.json()["avatar_color"]) == ("Ana P.", None)


async def test_rejects_an_empty_change_a_blank_name_and_an_unknown_color(
    client: AsyncClient,
) -> None:
    token = await _register(client)

    empty = await client.patch("/api/v1/auth/me", json={}, headers=_auth(token))
    blank = await client.patch("/api/v1/auth/me", json={"full_name": "   "}, headers=_auth(token))
    null_name = await client.patch(
        "/api/v1/auth/me", json={"full_name": None}, headers=_auth(token)
    )
    color = await client.patch(
        "/api/v1/auth/me", json={"avatar_color": "#ff0000"}, headers=_auth(token)
    )
    email = await client.patch(
        "/api/v1/auth/me", json={"email": "otra@example.com"}, headers=_auth(token)
    )

    for response in (empty, blank, null_name, color, email):
        assert response.status_code == 422, response.text
    assert blank.json()["detail"][0]["loc"] == ["body", "full_name"]
    assert color.json()["detail"][0]["loc"] == ["body", "avatar_color"]
    assert (await client.get("/api/v1/auth/me", headers=_auth(token))).json()[
        "full_name"
    ] == "Ana Pérez"


async def test_requires_a_session(client: AsyncClient) -> None:
    assert (await client.patch("/api/v1/auth/me", json={"full_name": "Ana"})).status_code == 401
