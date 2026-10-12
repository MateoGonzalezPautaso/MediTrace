from httpx import AsyncClient

from app.core.privacy import POLICY_VERSION

VALID_REGISTRATION = {
    "email": "ana.perez@example.com",
    "full_name": "Ana Pérez",
    "password": "Synthetic#2026",
    "consent": {"granted": True, "policy_version": POLICY_VERSION},
}


async def test_register_creates_account_and_returns_session(
    client: AsyncClient,
) -> None:
    response = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    assert response.status_code == 201
    body = response.json()
    assert body["user"]["email"] == "ana.perez@example.com"
    assert body["user"]["full_name"] == "Ana Pérez"
    assert body["user"]["is_active"] is True
    assert body["token"]["access_token"]
    assert body["token"]["token_type"] == "bearer"


async def test_register_never_returns_the_password_hash(
    client: AsyncClient,
) -> None:
    response = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    assert "password" not in response.json()["user"]
    assert "hashed_password" not in response.text


async def test_register_normalizes_email_to_lowercase(
    client: AsyncClient,
) -> None:
    payload = {**VALID_REGISTRATION, "email": "Ana.Perez@Example.com"}

    response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 201
    assert response.json()["user"]["email"] == "ana.perez@example.com"


async def test_register_rejects_duplicated_email(client: AsyncClient) -> None:
    await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    response = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    assert response.status_code == 409
    assert "Ya existe una cuenta" in response.json()["detail"]


async def test_register_rejects_duplicated_email_case_insensitively(
    client: AsyncClient,
) -> None:
    await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    response = await client.post(
        "/api/v1/auth/register",
        json={**VALID_REGISTRATION, "email": "ANA.PEREZ@EXAMPLE.COM"},
    )

    assert response.status_code == 409


async def test_register_requires_every_mandatory_field(client: AsyncClient) -> None:
    for missing_field in ("email", "full_name", "password", "consent"):
        payload = {
            key: value
            for key, value in VALID_REGISTRATION.items()
            if key != missing_field
        }

        response = await client.post("/api/v1/auth/register", json=payload)

        assert response.status_code == 422, missing_field
        assert missing_field in str(response.json()["detail"])


async def test_register_rejects_malformed_email(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={**VALID_REGISTRATION, "email": "not-an-email"},
    )

    assert response.status_code == 422


async def test_register_rejects_blank_full_name(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={**VALID_REGISTRATION, "full_name": "   "},
    )

    assert response.status_code == 422


async def test_register_rejects_short_password(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={**VALID_REGISTRATION, "password": "corta1"},
    )

    assert response.status_code == 422


async def test_token_can_be_decoded_and_matches_the_user(
    client: AsyncClient,
) -> None:
    from app.core.security import decode_access_token

    response = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)
    body = response.json()

    payload = decode_access_token(body["token"]["access_token"])

    assert payload["sub"] == body["user"]["id"]


async def test_register_starts_a_session_like_login(client: AsyncClient) -> None:
    """M2: the refresh cookie comes with the registration, not only with login."""
    from app.core.config import get_settings

    settings = get_settings()

    response = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    header = response.headers["set-cookie"]
    assert settings.refresh_cookie_name in header
    assert "HttpOnly" in header
    assert f"Path={settings.refresh_cookie_path}" in header
    assert "refresh" not in response.json()["token"]


async def test_refresh_right_after_register_works(client: AsyncClient) -> None:
    registered = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    response = await client.post("/api/v1/auth/refresh")

    assert response.status_code == 200
    assert response.json()["user"]["id"] == registered.json()["user"]["id"]


async def test_a_failed_registration_sets_no_cookie(client: AsyncClient) -> None:
    await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)
    client.cookies.clear()

    response = await client.post("/api/v1/auth/register", json=VALID_REGISTRATION)

    assert response.status_code == 409
    assert "set-cookie" not in response.headers


PASSWORD_TOO_LONG = (
    "La contraseña puede tener hasta 72 caracteres "
    "(algunos símbolos y letras con tilde ocupan más)."
)


async def test_register_rejects_a_password_over_72_bytes(client: AsyncClient) -> None:
    """40 "ñ" are 40 characters but 80 bytes: bcrypt would ignore the last 8."""
    response = await client.post(
        "/api/v1/auth/register", json={**VALID_REGISTRATION, "password": "ñ" * 40}
    )

    assert response.status_code == 422
    assert [e["msg"] for e in response.json()["detail"]] == [PASSWORD_TOO_LONG]
    assert "ñ" * 40 not in response.text


async def test_register_accepts_exactly_72_bytes(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register", json={**VALID_REGISTRATION, "password": "ñ" * 36}
    )

    assert response.status_code == 201


async def test_login_rejects_a_password_over_72_bytes(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/login", json={"email": VALID_REGISTRATION["email"], "password": "ñ" * 40}
    )

    assert response.status_code == 422
    assert [e["msg"] for e in response.json()["detail"]] == [PASSWORD_TOO_LONG]
