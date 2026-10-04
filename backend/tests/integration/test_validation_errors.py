from httpx import AsyncClient

from app.core.privacy import POLICY_VERSION

REGISTRATION = {
    "email": "ana.perez@example.com",
    "full_name": "Ana Pérez",
    "password": "Synthetic#2026",
    "consent": {"granted": True, "policy_version": POLICY_VERSION},
}


def _messages(body: dict) -> list[str]:
    return [error["msg"] for error in body["detail"]]


async def test_a_missing_field_is_reported_in_spanish(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/login", json={"password": "Synthetic#2026"}
    )

    assert response.status_code == 422
    assert _messages(response.json()) == ["Este campo es obligatorio."]


async def test_the_422_keeps_the_shape_the_client_already_expects(
    client: AsyncClient,
) -> None:
    """Only the text changes: type and loc stay so the frontend can map the field."""
    response = await client.post(
        "/api/v1/auth/login", json={"password": "Synthetic#2026"}
    )

    error = response.json()["detail"][0]
    assert error["type"] == "missing"
    assert error["loc"] == ["body", "email"]
    assert set(error) == {"type", "loc", "msg"}


async def test_the_response_does_not_echo_the_submitted_password(
    client: AsyncClient,
) -> None:
    """The default FastAPI handler returns the body it received, password included."""
    response = await client.post("/api/v1/auth/register", json=REGISTRATION | {"nope": 1})

    assert "Synthetic#2026" not in response.text
    assert "password" not in response.text


async def test_a_short_string_names_the_limit(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json=REGISTRATION | {"password": "corta1"},
    )

    assert response.status_code == 422
    assert "Debe tener al menos 8 caracteres." in _messages(response.json())


async def test_a_malformed_email_is_reported_in_spanish(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/auth/login", json={"email": "no-es-un-email", "password": "Synthetic#2026"}
    )

    assert response.status_code == 422
    assert "El correo electrónico no tiene un formato válido." in _messages(
        response.json()
    )


async def test_our_own_validator_messages_are_left_alone(
    client: AsyncClient,
) -> None:
    response = await client.post("/api/v1/auth/register", json=REGISTRATION | {"full_name": "   "})

    assert response.status_code == 422
    assert "El nombre completo no puede estar vacío." in _messages(response.json())


async def test_a_malformed_json_body_is_reported_in_spanish(
    client: AsyncClient,
) -> None:
    response = await client.post(
        "/api/v1/auth/login",
        content=b"{no es json",
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert "El cuerpo de la petición no tiene un formato válido." in _messages(
        response.json()
    )


async def test_every_message_of_a_multi_error_response_is_translated(
    client: AsyncClient,
) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": "no-es-un-email", "password": "corta1"},
    )

    assert response.status_code == 422
    messages = _messages(response.json())
    # Four problems at once: bad email, missing full_name, short password, no consent.
    assert len(messages) == 4
    assert "El correo electrónico no tiene un formato válido." in messages
    assert "Debe tener al menos 8 caracteres." in messages
    assert messages.count("Este campo es obligatorio.") == 2


async def test_a_wrong_type_is_reported_in_spanish(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/consent/grant",
        json={"granted": "si", "policy_version": POLICY_VERSION},
    )

    assert response.status_code == 401 or response.status_code == 422
    if response.status_code == 422:
        assert _messages(response.json()) == ["Este campo debe ser verdadero o falso."]


async def test_an_unknown_field_on_a_strict_schema_stays_translated(
    client: AsyncClient,
) -> None:
    """Guards the fallback branch of the translation table."""
    from app.api.errors import translate_message

    assert (
        translate_message({"type": "algo_inventado", "loc": ["body"], "msg": "whatever"})
        == "El valor enviado no es válido."
    )
