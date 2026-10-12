import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.privacy import POLICY_VERSION
from app.core.security import generate_refresh_token
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.services.auth_service import hash_refresh_token

REGISTRATION = {
    "email": "ana.perez@example.com",
    "full_name": "Ana Pérez",
    "password": "Synthetic#2026",
    "consent": {"granted": True, "policy_version": POLICY_VERSION},
}
CREDENTIALS = {"email": "ana.perez@example.com", "password": "Synthetic#2026"}

settings = get_settings()
REFRESH_COOKIE = settings.refresh_cookie_name


async def _register(
    client: AsyncClient, payload: dict[str, str] | None = None
) -> dict:
    response = await client.post(
        "/api/v1/auth/register", json=payload or REGISTRATION
    )
    assert response.status_code == 201, response.text
    return response.json()


def _auth(access_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token}"}


async def _access_token(client: AsyncClient) -> str:
    body = await _register(client)
    return body["token"]["access_token"]


async def test_login_returns_the_account_and_an_access_token(
    client: AsyncClient,
) -> None:
    await _register(client)

    response = await client.post("/api/v1/auth/login", json=CREDENTIALS)

    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email"] == "ana.perez@example.com"
    assert body["user"]["full_name"] == "Ana Pérez"
    assert body["token"]["access_token"]
    assert body["token"]["token_type"] == "bearer"


async def test_login_sends_the_refresh_token_in_an_http_only_cookie(
    client: AsyncClient,
) -> None:
    await _register(client)

    response = await client.post("/api/v1/auth/login", json=CREDENTIALS)

    header = response.headers["set-cookie"]
    assert REFRESH_COOKIE in header
    assert "HttpOnly" in header
    assert "Path=/api/v1/auth" in header
    assert "SameSite=strict" in header


async def test_login_never_puts_the_refresh_token_in_the_body(
    client: AsyncClient,
) -> None:
    await _register(client)

    response = await client.post("/api/v1/auth/login", json=CREDENTIALS)

    assert response.json()["token"].keys() == {"access_token", "token_type", "expires_in"}
    assert "refresh" not in response.text


async def test_login_works_with_a_mixed_case_email(client: AsyncClient) -> None:
    await _register(client)

    response = await client.post(
        "/api/v1/auth/login", json={**CREDENTIALS, "email": "Ana.Perez@Example.com"}
    )

    assert response.status_code == 200


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({"password": "OtraClave#2026"}, id="wrong-password"),
        pytest.param({"email": "bruno.sosa@example.com"}, id="unknown-email"),
    ],
)
async def test_login_rejects_bad_credentials_with_401(
    client: AsyncClient, payload: dict[str, str]
) -> None:
    await _register(client)

    response = await client.post(
        "/api/v1/auth/login", json={**CREDENTIALS, **payload}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Credenciales inválidas."


async def test_login_error_is_identical_for_both_failures(
    client: AsyncClient,
) -> None:
    """AC3: nothing in the response distinguishes an unknown account."""
    await _register(client)

    wrong_password = await client.post(
        "/api/v1/auth/login", json={**CREDENTIALS, "password": "OtraClave#2026"}
    )
    unknown_email = await client.post(
        "/api/v1/auth/login",
        json={**CREDENTIALS, "email": "bruno.sosa@example.com"},
    )

    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()


async def test_login_never_leaks_the_password_hash(client: AsyncClient) -> None:
    await _register(client)

    response = await client.post("/api/v1/auth/login", json=CREDENTIALS)

    assert "hashed_password" not in response.text
    assert CREDENTIALS["password"] not in response.text


async def test_login_requires_both_fields(client: AsyncClient) -> None:
    for missing in ("email", "password"):
        payload = {k: v for k, v in CREDENTIALS.items() if k != missing}

        response = await client.post("/api/v1/auth/login", json=payload)

        assert response.status_code == 422, missing


async def test_login_rejects_a_malformed_email(client: AsyncClient) -> None:
    await _register(client)

    response = await client.post(
        "/api/v1/auth/login", json={**CREDENTIALS, "email": "not-an-email"}
    )

    assert response.status_code == 422


async def test_login_rejects_a_disabled_account(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _register(client)
    await db_session.execute(update(User).values(is_active=False))
    await db_session.commit()

    response = await client.post("/api/v1/auth/login", json=CREDENTIALS)

    assert response.status_code == 403


async def test_me_requires_a_token(client: AsyncClient) -> None:
    """AC4: no credentials, no data."""
    await _register(client)

    response = await client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


async def test_me_rejects_an_empty_authorization_header(client: AsyncClient) -> None:
    response = await client.get("/api/v1/auth/me", headers={"Authorization": ""})

    assert response.status_code == 401


@pytest.mark.parametrize(
    "token",
    [
        pytest.param("no-es-un-jwt", id="garbage"),
        pytest.param("a.b.c", id="jwt-shaped-but-invalid"),
    ],
)
async def test_me_rejects_a_forged_token(client: AsyncClient, token: str) -> None:
    await _register(client)

    response = await client.get("/api/v1/auth/me", headers=_auth(token))

    assert response.status_code == 401


async def test_me_rejects_a_token_signed_with_another_key(
    client: AsyncClient,
) -> None:
    """A token that looks right but was not signed by this server."""
    await _register(client)
    forged = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "another-secret-entirely-000000000000000",
        algorithm=settings.jwt_algorithm,
    )

    response = await client.get("/api/v1/auth/me", headers=_auth(forged))

    assert response.status_code == 401


async def test_me_rejects_an_expired_token(client: AsyncClient) -> None:
    await _register(client)
    expired = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "exp": datetime.now(timezone.utc) - timedelta(hours=1),
        },
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )

    response = await client.get("/api/v1/auth/me", headers=_auth(expired))

    assert response.status_code == 401


async def test_me_rejects_a_token_without_expiry(client: AsyncClient) -> None:
    """Signed with the right key, but a token without exp would never die."""
    body = await _register(client)
    forever = jwt.encode(
        {"sub": body["user"]["id"]}, settings.secret_key, algorithm=settings.jwt_algorithm
    )

    response = await client.get("/api/v1/auth/me", headers=_auth(forever))

    assert response.status_code == 401


async def test_me_rejects_a_token_of_a_deleted_account(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    access_token = await _access_token(client)
    await db_session.execute(update(User).values(is_active=False))
    await db_session.commit()

    response = await client.get("/api/v1/auth/me", headers=_auth(access_token))

    assert response.status_code == 401


async def test_me_returns_the_authenticated_account(client: AsyncClient) -> None:
    access_token = await _access_token(client)

    response = await client.get("/api/v1/auth/me", headers=_auth(access_token))

    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "ana.perez@example.com"
    assert body["full_name"] == "Ana Pérez"
    assert "password" not in body


async def test_me_never_returns_the_password_hash(client: AsyncClient) -> None:
    access_token = await _access_token(client)

    response = await client.get("/api/v1/auth/me", headers=_auth(access_token))

    assert "hashed_password" not in response.text


async def test_me_ignores_an_attempt_to_pass_another_user_id(
    client: AsyncClient,
) -> None:
    """AC5: the identity comes from the token, so a query param changes nothing."""
    access_token = await _access_token(client)
    other = await _register(
        client,
        {
            "email": "bruno.sosa@example.com",
            "full_name": "Bruno Sosa",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )

    response = await client.get(
        f"/api/v1/auth/me?user_id={other['user']['id']}", headers=_auth(access_token)
    )

    assert response.status_code == 200
    assert response.json()["id"] != other["user"]["id"]
    assert response.json()["email"] == "ana.perez@example.com"


async def test_me_ignores_an_attempt_to_pass_another_email(
    client: AsyncClient,
) -> None:
    access_token = await _access_token(client)

    response = await client.get(
        "/api/v1/auth/me", params={"email": "bruno.sosa@example.com"}, headers=_auth(access_token)
    )

    assert response.json()["email"] == "ana.perez@example.com"


async def test_me_requires_a_bearer_scheme(client: AsyncClient) -> None:
    access_token = await _access_token(client)

    response = await client.get(
        "/api/v1/auth/me", headers={"Authorization": access_token}
    )

    assert response.status_code == 401


async def test_each_account_only_sees_its_own_data(client: AsyncClient) -> None:
    ana = await _register(client)
    bruno = await _register(
        client,
        {
            "email": "bruno.sosa@example.com",
            "full_name": "Bruno Sosa",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )

    ana_view = await client.get(
        "/api/v1/auth/me", headers=_auth(ana["token"]["access_token"])
    )
    bruno_view = await client.get(
        "/api/v1/auth/me", headers=_auth(bruno["token"]["access_token"])
    )

    assert ana_view.json()["email"] == "ana.perez@example.com"
    assert bruno_view.json()["email"] == "bruno.sosa@example.com"


async def test_refresh_returns_a_new_access_token(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    response = await client.post("/api/v1/auth/refresh")

    assert response.status_code == 200
    assert response.json()["token"]["access_token"]
    assert response.json()["user"]["email"] == "ana.perez@example.com"


async def test_refresh_rotates_the_cookie(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    first = client.cookies.get(REFRESH_COOKIE)

    response = await client.post("/api/v1/auth/refresh")

    assert client.cookies.get(REFRESH_COOKIE) != first
    assert "HttpOnly" in response.headers["set-cookie"]


async def test_the_new_access_token_works_on_me(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    refreshed = await client.post("/api/v1/auth/refresh")

    me = await client.get(
        "/api/v1/auth/me",
        headers=_auth(refreshed.json()["token"]["access_token"]),
    )
    assert me.status_code == 200


async def test_refresh_works_repeatedly(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    for _ in range(5):
        assert (await client.post("/api/v1/auth/refresh")).status_code == 200


async def test_refresh_requires_the_cookie(client: AsyncClient) -> None:
    await _register(client)
    # Registering already starts a session, so drop its cookie first.
    client.cookies.clear()

    response = await client.post("/api/v1/auth/refresh")

    assert response.status_code == 401


async def test_refresh_rejects_an_unknown_token(client: AsyncClient) -> None:
    await _register(client)
    client.cookies.set(REFRESH_COOKIE, generate_refresh_token())

    response = await client.post("/api/v1/auth/refresh")

    assert response.status_code == 401


async def test_refresh_rejects_an_expired_token(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    await db_session.execute(
        update(RefreshToken).values(
            expires_at=datetime.now(timezone.utc) - timedelta(days=1)
        )
    )
    await db_session.commit()

    response = await client.post("/api/v1/auth/refresh")

    assert response.status_code == 401


async def test_replaying_a_rotated_token_kills_the_session(client: AsyncClient) -> None:
    """The theft signal: the stolen old token revokes the legitimate session."""
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    stolen = client.cookies.get(REFRESH_COOKIE)

    await client.post("/api/v1/auth/refresh")
    live = client.cookies.get(REFRESH_COOKIE)
    assert live != stolen

    # An attacker replays the old token that should have died at the rotation.
    client.cookies.set(REFRESH_COOKIE, stolen)
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401

    # The whole family is revoked, so the token the browser holds dies too.
    client.cookies.set(REFRESH_COOKIE, live)
    assert (await client.post("/api/v1/auth/refresh")).status_code == 401


async def test_logout_revokes_the_session(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    logout = await client.post("/api/v1/auth/logout")

    assert logout.status_code == 200
    assert "Sesión cerrada" in logout.json()["message"]


async def test_logout_clears_the_cookie(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    response = await client.post("/api/v1/auth/logout")

    assert REFRESH_COOKIE in response.headers["set-cookie"]
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert client.cookies.get(REFRESH_COOKIE) in (None, "")


async def test_refresh_fails_after_logout(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    await client.post("/api/v1/auth/logout")

    assert (await client.post("/api/v1/auth/refresh")).status_code == 401


async def test_logout_is_idempotent(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    await client.post("/api/v1/auth/logout")

    assert (await client.post("/api/v1/auth/logout")).status_code == 200


async def test_logout_without_a_session_succeeds(client: AsyncClient) -> None:
    response = await client.post("/api/v1/auth/logout")

    assert response.status_code == 200


async def test_logout_only_affects_its_own_session(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    first = client.cookies.get(REFRESH_COOKIE)
    await client.post("/api/v1/auth/logout")

    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    second = client.cookies.get(REFRESH_COOKIE)
    assert first != second

    remaining = await db_session.execute(select(RefreshToken))
    assert any(row.revoked_at is None for row in remaining.scalars().all())


async def test_login_after_logout_issues_a_working_session(client: AsyncClient) -> None:
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    await client.post("/api/v1/auth/logout")

    await client.post("/api/v1/auth/login", json=CREDENTIALS)

    assert (await client.post("/api/v1/auth/refresh")).status_code == 200


async def test_stored_refresh_tokens_are_hashed(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """A database dump must not yield usable session tokens."""
    await _register(client)
    await client.post("/api/v1/auth/login", json=CREDENTIALS)
    cookie = client.cookies.get(REFRESH_COOKIE)

    result = await db_session.execute(select(RefreshToken))
    stored = result.scalars().all()

    assert stored
    assert all(row.token_hash != cookie for row in stored)
    assert any(row.token_hash == hash_refresh_token(cookie) for row in stored)
