"""M3: repeated attempts on the auth endpoints are answered with 429."""

import pytest
from httpx import AsyncClient, Response

from app.core.config import get_settings
from app.core.privacy import POLICY_VERSION

TOO_MANY = {"detail": "Demasiados intentos. Esperá unos minutos y volvé a intentar."}
PASSWORD = "Synthetic#2026"


def registration(index: int) -> dict:
    return {
        "email": f"synthetic.{index}@example.com",
        "full_name": "Synthetic Test User",
        "password": PASSWORD,
        "consent": {"granted": True, "policy_version": POLICY_VERSION},
    }


def assert_too_many(response: Response, window_seconds: int) -> None:
    assert response.status_code == 429
    assert response.json() == TOO_MANY
    retry_after = int(response.headers["retry-after"])
    assert 1 <= retry_after <= window_seconds


async def test_login_is_limited_per_address_and_account(client: AsyncClient) -> None:
    settings = get_settings()
    await client.post("/api/v1/auth/register", json=registration(1))
    wrong = {"email": "synthetic.1@example.com", "password": "OtraClave#2026"}

    for _ in range(settings.login_rate_limit):
        assert (await client.post("/api/v1/auth/login", json=wrong)).status_code == 401

    # Even the right password is refused while blocked: the limit is on attempts.
    blocked = await client.post(
        "/api/v1/auth/login", json={**wrong, "password": PASSWORD}
    )
    assert_too_many(blocked, settings.login_rate_window_seconds)

    # The email is normalized, so changing its case does not dodge the limit.
    upper = await client.post(
        "/api/v1/auth/login", json={**wrong, "email": "SYNTHETIC.1@example.com"}
    )
    assert upper.status_code == 429

    # Another account from the same address is not affected.
    other = await client.post(
        "/api/v1/auth/login", json={"email": "synthetic.2@example.com", "password": PASSWORD}
    )
    assert other.status_code == 401


async def test_login_is_also_limited_per_address_across_accounts(client: AsyncClient) -> None:
    """SEG-7: 25 different accounts from one address got 25 × 401 and no 429."""
    settings = get_settings()
    attempts = settings.login_ip_rate_limit
    assert attempts > settings.login_rate_limit

    for index in range(attempts):
        wrong = {"email": f"spray.{index}@example.com", "password": "OtraClave#2026"}
        assert (await client.post("/api/v1/auth/login", json=wrong)).status_code == 401

    blocked = await client.post(
        "/api/v1/auth/login", json={"email": "spray.nueva@example.com", "password": PASSWORD}
    )
    assert_too_many(blocked, settings.login_ip_rate_window_seconds)


async def test_register_is_limited_per_address(client: AsyncClient) -> None:
    settings = get_settings()
    for index in range(settings.register_rate_limit):
        response = await client.post("/api/v1/auth/register", json=registration(index))
        assert response.status_code == 201

    response = await client.post(
        "/api/v1/auth/register", json=registration(settings.register_rate_limit)
    )

    assert_too_many(response, settings.register_rate_window_seconds)


async def test_refresh_is_limited_per_address(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "refresh_rate_limit", 3)
    await client.post("/api/v1/auth/register", json=registration(1))

    for _ in range(3):
        assert (await client.post("/api/v1/auth/refresh")).status_code == 200

    assert_too_many(
        await client.post("/api/v1/auth/refresh"), settings.refresh_rate_window_seconds
    )


async def test_the_default_refresh_limit_allows_normal_use(client: AsyncClient) -> None:
    settings = get_settings()
    await client.post("/api/v1/auth/register", json=registration(1))

    for _ in range(settings.refresh_rate_limit):
        assert (await client.post("/api/v1/auth/refresh")).status_code == 200

    assert (await client.post("/api/v1/auth/refresh")).status_code == 429


async def test_limits_can_be_switched_off(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "rate_limit_enabled", False)
    wrong = {"email": "synthetic.1@example.com", "password": "OtraClave#2026"}

    for _ in range(get_settings().login_rate_limit + 3):
        assert (await client.post("/api/v1/auth/login", json=wrong)).status_code == 401
