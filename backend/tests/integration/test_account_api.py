"""«Mi perfil»: change the name and the avatar color, the password, and close other sessions."""

from typing import get_args

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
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
NEW_PASSWORD = "Sintetica#2027"
REFRESH_COOKIE = get_settings().refresh_cookie_name


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _register(client: AsyncClient) -> str:
    response = await client.post("/api/v1/auth/register", json=REGISTRATION)
    assert response.status_code == 201, response.text
    return response.json()["token"]["access_token"]


async def _login(client: AsyncClient) -> tuple[str, str]:
    """A new session, as if from another device: its access token and its cookie."""
    response = await client.post("/api/v1/auth/login", json=CREDENTIALS)
    assert response.status_code == 200, response.text
    return response.json()["token"]["access_token"], client.cookies.get(REFRESH_COOKIE)


def _use_cookie(client: AsyncClient, cookie: str) -> None:
    client.cookies.clear()
    client.cookies.set(REFRESH_COOKIE, cookie)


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
    assert (await client.post("/api/v1/auth/password", json={})).status_code == 401
    assert (await client.get("/api/v1/auth/sessions")).status_code == 401
    assert (await client.post("/api/v1/auth/sessions/close-others")).status_code == 401


async def test_changing_the_password_keeps_this_session_and_closes_the_others(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _register(client)
    _, laptop = await _login(client)
    token, phone = await _login(client)
    assert (await client.get("/api/v1/auth/sessions", headers=_auth(token))).json() == {
        "other_sessions": 2
    }

    response = await client.post(
        "/api/v1/auth/password",
        json={"current_password": CREDENTIALS["password"], "new_password": NEW_PASSWORD},
        headers=_auth(token),
    )

    assert response.status_code == 200, response.text
    assert response.json()["closed_sessions"] == 2
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200
    _use_cookie(client, laptop)
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401
    old = await client.post("/api/v1/auth/login", json=CREDENTIALS)
    assert old.status_code == 401
    new = await client.post("/api/v1/auth/login", json={**CREDENTIALS, "password": NEW_PASSWORD})
    assert new.status_code == 200
    assert ("password_changed", "success") in await _actions(db_session)
    assert phone


async def test_a_wrong_current_password_is_refused_and_recorded(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register(client)

    wrong = await client.post(
        "/api/v1/auth/password",
        json={"current_password": "Equivocada#2026", "new_password": NEW_PASSWORD},
        headers=_auth(token),
    )
    same = await client.post(
        "/api/v1/auth/password",
        json={"current_password": CREDENTIALS["password"], "new_password": CREDENTIALS["password"]},
        headers=_auth(token),
    )
    short = await client.post(
        "/api/v1/auth/password",
        json={"current_password": CREDENTIALS["password"], "new_password": "corta"},
        headers=_auth(token),
    )

    assert wrong.status_code == 422
    assert wrong.json()["detail"][0]["loc"] == ["body", "current_password"]
    assert same.json()["detail"][0]["loc"] == ["body", "new_password"]
    assert short.json()["detail"][0]["loc"] == ["body", "new_password"]
    assert "Equivocada" not in wrong.text
    assert ("password_changed", "failure") in await _actions(db_session)
    assert (await client.post("/api/v1/auth/login", json=CREDENTIALS)).status_code == 200


async def test_closes_the_other_sessions_only(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _register(client)
    _, laptop = await _login(client)
    token, phone = await _login(client)

    response = await client.post("/api/v1/auth/sessions/close-others", headers=_auth(token))

    assert response.json()["closed_sessions"] == 2
    assert (await client.get("/api/v1/auth/sessions", headers=_auth(token))).json() == {
        "other_sessions": 0
    }
    assert (await client.post("/api/v1/auth/refresh")).status_code == 200
    _use_cookie(client, laptop)
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401
    assert ("other_sessions_closed", "success") in await _actions(db_session)
    assert phone


async def test_without_a_cookie_every_session_counts_as_another(client: AsyncClient) -> None:
    await _register(client)
    token, _ = await _login(client)
    client.cookies.clear()

    assert (await client.get("/api/v1/auth/sessions", headers=_auth(token))).json() == {
        "other_sessions": 2
    }
