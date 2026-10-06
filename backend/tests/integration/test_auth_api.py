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
