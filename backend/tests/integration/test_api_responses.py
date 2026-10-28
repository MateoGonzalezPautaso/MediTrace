"""Answers of the API outside its endpoints: ids past the columns, unexpected errors,
unknown routes, security headers and the interactive documentation."""

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.main import app, docs_settings
from app.schemas.validation import MAX_DB_ID
from app.services import treatment_service

from .test_treatment_api import add_medication, register

TOO_BIG = MAX_DB_ID + 1


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", f"/api/v1/treatments/{TOO_BIG}"),
        ("GET", f"/api/v1/treatments/{TOO_BIG}/schedule"),
        ("GET", f"/api/v1/medications/{TOO_BIG}"),
        ("POST", f"/api/v1/doses/{TOO_BIG}/taken"),
        ("DELETE", f"/api/v1/caregivers/invitations/{TOO_BIG}"),
    ],
)
async def test_an_id_past_the_integer_column_is_a_422(
    client: AsyncClient, method: str, path: str
) -> None:
    """BACKEND-7: PostgreSQL rejected these ids with an error that reached the client as 500."""
    headers, _ = await register(client, "ids.grandes@example.com")

    response = await client.request(method, path, headers=headers)

    assert response.status_code == 422
    assert response.json()["detail"][0]["msg"] == f"Debe ser menor o igual a {MAX_DB_ID}."


async def test_the_largest_id_that_fits_is_still_a_404(client: AsyncClient) -> None:
    headers, _ = await register(client, "id.maximo@example.com")

    response = await client.get(f"/api/v1/treatments/{MAX_DB_ID}", headers=headers)

    assert response.status_code == 404


async def test_a_medication_id_past_the_column_is_a_422_on_the_field(client: AsyncClient) -> None:
    headers, _ = await register(client, "medicamento.grande@example.com")
    await add_medication(client, headers)

    response = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": TOO_BIG, "quantity": "1", "frequency_hours": 8,
            "start_date": "2026-10-07", "end_date": None, "is_continuous": True,
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "medication_id"]


async def test_an_unexpected_error_is_a_json_500_with_cors(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A11Y-4: without CORS headers the browser saw a network error and the app said
    «Revisá tu conexión» about a server problem."""
    headers, _ = await register(client, "error.500@example.com")
    origin = get_settings().cors_origins[0]

    async def boom(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("synthetic failure")

    monkeypatch.setattr(treatment_service, "list_treatments", boom)
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://testserver") as raw:
        response = await raw.get("/api/v1/treatments", headers={**headers, "Origin": origin})

    assert response.status_code == 500
    assert response.json() == {
        "detail": "Tuvimos un problema en el servidor. Probá de nuevo en unos minutos."
    }
    assert response.headers["access-control-allow-origin"] == origin
    assert "synthetic failure" not in response.text


async def test_unknown_routes_answer_in_spanish(client: AsyncClient) -> None:
    """DOC-6: api.md promises a Spanish detail; Starlette's own 404 and 405 were in English."""
    missing = await client.get("/api/v1/no-existe")
    wrong_method = await client.put("/api/v1/auth/login")

    assert missing.status_code == 404
    assert missing.json() == {"detail": "No encontramos esa dirección de la API."}
    assert wrong_method.status_code == 405
    assert wrong_method.json() == {"detail": "Esa dirección de la API no acepta este método."}
    assert "allow" in wrong_method.headers


async def test_a_404_of_the_app_keeps_its_own_message(client: AsyncClient) -> None:
    headers, _ = await register(client, "propio.404@example.com")

    response = await client.get("/api/v1/treatments/999", headers=headers)

    assert response.status_code == 404
    assert response.json()["detail"] != "No encontramos esa dirección de la API."


async def test_every_answer_carries_the_security_headers(client: AsyncClient) -> None:
    """SEG-11, the API part: JSON never runs scripts nor is framed."""
    response = await client.get("/api/v1/no-existe")

    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert response.headers["x-frame-options"] == "DENY"
    csp = response.headers["content-security-policy"]
    assert csp == "default-src 'none'; frame-ancestors 'none'"


@pytest.mark.parametrize(
    ("is_development", "expected"),
    [
        (True, {"docs_url": "/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}),
        (False, {"docs_url": None, "redoc_url": None, "openapi_url": None}),
    ],
)
def test_the_interactive_documentation_is_only_published_in_development(
    is_development: bool, expected: dict[str, str | None]
) -> None:
    """SEG-10: outside development, /docs and /openapi.json published the whole API."""
    assert docs_settings(is_development) == expected
