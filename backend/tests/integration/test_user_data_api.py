
from datetime import datetime, timezone

import pytest
from httpx import AsyncClient

PASSWORD = "Synthetic#2026"


async def register(
    client: AsyncClient,
    email: str,
) -> dict[str, str]:
    from app.core.privacy import POLICY_VERSION

    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Synthetic Test User",
            "password": PASSWORD,
            "consent": {
                "granted": True,
                "policy_version": POLICY_VERSION,
            },
        },
    )

    assert response.status_code == 201
    token = response.json()["token"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_export_requires_authentication(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/user-data/export",
        json={"password": PASSWORD},
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_export_rejects_missing_password(client: AsyncClient) -> None:
    headers = await register(client, "export.missing@example.com")

    response = await client.post(
        "/api/v1/user-data/export",
        headers=headers,
        json={},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_export_rejects_invalid_password(client: AsyncClient) -> None:
    headers = await register(client, "export.invalid@example.com")

    response = await client.post(
        "/api/v1/user-data/export",
        headers=headers,
        json={"password": "WrongPassword#2026"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_export_returns_pdf_with_secure_headers(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.v1.endpoints import user_data

    headers = await register(client, "export.success@example.com")
    generated_at = datetime(2026, 11, 10, tzinfo=timezone.utc)
    expected_pdf = b"%PDF-1.7\nsynthetic-pdf-content"

    async def fake_export_user_data_pdf(db, current_user, payload):
        assert payload.password == PASSWORD
        return expected_pdf, generated_at

    monkeypatch.setattr(
        user_data,
        "export_user_data_pdf",
        fake_export_user_data_pdf,
    )

    response = await client.post(
        "/api/v1/user-data/export",
        headers=headers,
        json={"password": PASSWORD},
    )

    assert response.status_code == 200
    assert response.content == expected_pdf
    assert response.headers["content-type"] == "application/pdf"
    assert (
        response.headers["content-disposition"]
        == 'attachment; filename="meditrace-datos-2026-11-10.pdf"'
    )
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.asyncio
async def test_export_is_rate_limited(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api.v1.endpoints import user_data

    headers = await register(client, "export.ratelimit@example.com")

    async def fake_export_user_data_pdf(db, current_user, payload):
        return b"%PDF-1.7\nsynthetic-pdf-content", datetime(
            2026, 11, 10, tzinfo=timezone.utc
        )

    monkeypatch.setattr(
        user_data,
        "export_user_data_pdf",
        fake_export_user_data_pdf,
    )

    for _ in range(3):
        response = await client.post(
            "/api/v1/user-data/export",
            headers=headers,
            json={"password": PASSWORD},
        )
        assert response.status_code == 200

    response = await client.post(
        "/api/v1/user-data/export",
        headers=headers,
        json={"password": PASSWORD},
    )

    assert response.status_code == 429
