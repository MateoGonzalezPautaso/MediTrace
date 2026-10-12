import uuid
from datetime import datetime, timedelta, timezone

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.consent_record import ConsentEvent, ConsentRecord

REGISTRATION = {
    "email": "ana.perez@example.com",
    "full_name": "Ana Pérez",
    "password": "Synthetic#2026",
    "consent": {"granted": True, "policy_version": POLICY_VERSION},
}
NOTICE_URL = "/api/v1/consent/notice"
STATE_URL = "/api/v1/consent/me"
HISTORY_URL = "/api/v1/consent/history"
GRANT_URL = "/api/v1/consent/grant"
REVOKE_URL = "/api/v1/consent/revoke"
PASSWORD = "Synthetic#2026"


def _utc(value: datetime) -> datetime:
    """SQLite hands back naive datetimes."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _auth(access_token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token}"}


async def _register(client: AsyncClient, payload: dict | None = None) -> dict:
    response = await client.post("/api/v1/auth/register", json=payload or REGISTRATION)
    assert response.status_code == 201, response.text
    return response.json()


async def _registered(client: AsyncClient, payload: dict | None = None) -> dict[str, str]:
    body = await _register(client, payload)
    return _auth(body["token"]["access_token"])


async def _records(db_session: AsyncSession) -> list[ConsentRecord]:
    result = await db_session.execute(
        select(ConsentRecord).order_by(ConsentRecord.created_at)
    )
    return list(result.scalars().all())


# --- AC1: the conditions are public and state the data and the purposes ---


async def test_notice_is_readable_without_a_session(client: AsyncClient) -> None:
    response = await client.get(NOTICE_URL)

    assert response.status_code == 200
    body = response.json()
    assert body["policy_version"] == POLICY_VERSION
    assert body["summary"].strip()
    assert len(body["data_categories"]) >= 3
    for category in body["data_categories"]:
        assert category["category"].strip()
        assert category["purpose"].strip()


async def test_notice_includes_health_data_with_its_purpose(
    client: AsyncClient,
) -> None:
    response = await client.get(NOTICE_URL)

    categories = response.json()["data_categories"]
    names = {c["category"] for c in categories}

    assert "Datos de salud" in names
    health = next(c for c in categories if c["category"] == "Datos de salud")
    assert health["required"] is True


# --- AC2 and AC3: no registration without an explicit consent ---


async def test_register_is_refused_without_a_consent_block(client: AsyncClient) -> None:
    payload = {k: v for k, v in REGISTRATION.items() if k != "consent"}

    response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 422
    assert "consent" in str(response.json()["detail"])


async def test_register_is_refused_when_consent_is_false(client: AsyncClient) -> None:
    payload = {
        **REGISTRATION,
        "consent": {"granted": False, "policy_version": POLICY_VERSION},
    }

    response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 422
    # Same list shape as any other 422, pointed at the consent checkbox.
    assert response.json()["detail"] == [
        {
            "type": "value_error",
            "loc": ["body", "consent", "granted"],
            "msg": "Necesita aceptar las condiciones de privacidad para crear una cuenta.",
        }
    ]


async def test_register_does_not_write_any_ledger_row_without_consent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    payload = {
        **REGISTRATION,
        "consent": {"granted": False, "policy_version": POLICY_VERSION},
    }

    await client.post("/api/v1/auth/register", json=payload)

    assert await _records(db_session) == []


async def test_register_is_refused_on_an_outdated_policy_version(
    client: AsyncClient,
) -> None:
    payload = {**REGISTRATION, "consent": {"granted": True, "policy_version": "0.9"}}

    response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 409
    assert "cambiaron" in response.json()["detail"]


async def test_register_is_refused_when_the_policy_version_is_missing(
    client: AsyncClient,
) -> None:
    payload = {**REGISTRATION, "consent": {"granted": True}}

    response = await client.post("/api/v1/auth/register", json=payload)

    assert response.status_code == 422


# --- AC4: the date and the version of the accepted conditions are recorded ---


async def test_registration_appends_the_first_ledger_row(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    before = datetime.now(timezone.utc)

    body = await _register(client)

    records = await _records(db_session)
    assert len(records) == 1
    record = records[0]
    assert record.user_id == uuid.UUID(body["user"]["id"])
    assert record.event == ConsentEvent.GRANTED
    assert record.policy_version == POLICY_VERSION
    # The server stamps the moment of the acceptance, not the client.
    assert _utc(record.created_at) >= before - timedelta(seconds=5)
    assert _utc(record.created_at) <= datetime.now(timezone.utc) + timedelta(seconds=5)


async def test_the_recorded_date_cannot_be_forged_by_the_client(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    payload = {
        **REGISTRATION,
        "consent": {
            "granted": True,
            "policy_version": POLICY_VERSION,
            "created_at": "1990-01-01T00:00:00Z",
        },
    }

    await client.post("/api/v1/auth/register", json=payload)

    record = (await _records(db_session))[0]
    assert _utc(record.created_at).year >= 2026


async def test_two_accounts_have_separate_ledgers(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _register(client)
    await _register(
        client,
        {**REGISTRATION, "email": "bruno.sosa@example.com", "full_name": "Bruno Sosa"},
    )

    records = await _records(db_session)

    assert len(records) == 2
    assert len({r.user_id for r in records}) == 2


# --- Reading the own consent ---


async def test_consent_state_is_readable_with_the_token(client: AsyncClient) -> None:
    headers = await _registered(client)

    response = await client.get(STATE_URL, headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["granted"] is True
    assert body["policy_version"] == POLICY_VERSION
    assert body["granted_at"] is not None
    assert body["revoked_at"] is None
    assert body["is_current_version"] is True


async def test_consent_state_requires_a_token(client: AsyncClient) -> None:
    response = await client.get(STATE_URL)

    assert response.status_code == 401


async def test_consent_state_ignores_an_attempt_to_read_another_account(
    client: AsyncClient,
) -> None:
    ana = await _register(client)
    bruno = await _register(
        client,
        {**REGISTRATION, "email": "bruno.sosa@example.com", "full_name": "Bruno Sosa"},
    )

    response = await client.get(
        f"{STATE_URL}?user_id={bruno['user']['id']}",
        headers=_auth(ana["token"]["access_token"]),
    )

    assert response.json()["user_id"] == ana["user"]["id"]


# --- The ledger endpoint ---


async def test_history_shows_the_whole_sequence(client: AsyncClient) -> None:
    headers = await _registered(client)
    await client.post(REVOKE_URL, headers=headers, json={"reason": "primera"})
    await client.post(GRANT_URL, headers=headers, json=REGISTRATION["consent"])

    response = await client.get(HISTORY_URL, headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert body["current_version"] == POLICY_VERSION
    assert [r["event"] for r in body["records"]] == [
        ConsentEvent.GRANTED,
        ConsentEvent.REVOKED,
        ConsentEvent.GRANTED,
    ]
    assert body["records"][1]["reason"] == "primera"


async def test_history_requires_a_token(client: AsyncClient) -> None:
    response = await client.get(HISTORY_URL)

    assert response.status_code == 401


# --- Granting again ---


async def test_grant_is_refused_when_the_version_already_stands(
    client: AsyncClient,
) -> None:
    headers = await _registered(client)

    response = await client.post(GRANT_URL, headers=headers, json=REGISTRATION["consent"])

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Ya aceptaste la versión actual de las condiciones de privacidad."
    )


async def test_grant_is_refused_on_an_outdated_version(client: AsyncClient) -> None:
    headers = await _registered(client)

    response = await client.post(
        GRANT_URL, headers=headers, json={"granted": True, "policy_version": "0.9"}
    )

    assert response.status_code == 409


async def test_grant_is_refused_when_consent_is_false(client: AsyncClient) -> None:
    headers = await _registered(client)

    response = await client.post(
        GRANT_URL, headers=headers, json={"granted": False, "policy_version": POLICY_VERSION}
    )

    assert response.status_code == 422
    # The body of /consent/grant is the consent itself, so the field is ``granted``.
    assert [(e["loc"], e["type"]) for e in response.json()["detail"]] == [
        (["body", "granted"], "value_error")
    ]


async def test_grant_requires_a_token(client: AsyncClient) -> None:
    response = await client.post(GRANT_URL, json=REGISTRATION["consent"])

    assert response.status_code == 401


async def test_the_account_can_grant_again_after_revoking(client: AsyncClient) -> None:
    """A revocation is no longer a dead end."""
    headers = await _registered(client)
    await client.post(REVOKE_URL, headers=headers, json={})

    response = await client.post(GRANT_URL, headers=headers, json=REGISTRATION["consent"])

    assert response.status_code == 200
    assert response.json()["granted"] is True
    assert response.json()["revoked_at"] is None


# --- AC5 and AC6: revocation, its consequences and the options left ---


async def test_revoke_returns_the_consequences_and_the_options(
    client: AsyncClient,
) -> None:
    headers = await _registered(client)

    response = await client.post(REVOKE_URL, headers=headers, json={})

    assert response.status_code == 200
    body = response.json()
    assert body["message"].strip()
    assert body["revoked_at"] is not None
    assert len(body["consequences"]) >= 3
    assert all(c.strip() for c in body["consequences"])
    assert len(body["available_options"]) >= 2
    assert all(
        o["label"].strip() and o["description"].strip()
        for o in body["available_options"]
    )


async def test_notice_states_the_revocation_consequences_before_revoking(
    client: AsyncClient,
) -> None:
    """HU03: the person reads what revoking implies before confirming it, without a session."""
    response = await client.get(NOTICE_URL)

    assert response.status_code == 200
    body = response.json()
    assert len(body["revocation_consequences"]) >= 3
    assert all(c.strip() for c in body["revocation_consequences"])
    assert {o["code"] for o in body["revocation_options"]} >= {
        "contact_privacy_team",
        "delete_account",
    }
    for option in body["revocation_options"]:
        assert set(option) == {"code", "label", "description", "available"}
        assert option["label"].strip() and option["description"].strip()
    # Account deletion is not implemented: it must not be offered as available.
    deletion = next(o for o in body["revocation_options"] if o["code"] == "delete_account")
    assert deletion["available"] is False


async def test_notice_and_revocation_promise_the_same_consequences(
    client: AsyncClient,
) -> None:
    """What is shown before confirming is exactly what the revocation then reports."""
    notice = (await client.get(NOTICE_URL)).json()
    headers = await _registered(client)

    revocation = (await client.post(REVOKE_URL, headers=headers)).json()

    assert notice["revocation_consequences"] == revocation["consequences"]
    assert notice["revocation_options"] == revocation["available_options"]


async def test_revoke_works_without_a_body(client: AsyncClient) -> None:
    headers = await _registered(client)

    response = await client.post(REVOKE_URL, headers=headers)

    assert response.status_code == 200


async def test_revoke_stores_the_optional_reason(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _registered(client)

    response = await client.post(
        REVOKE_URL, headers=headers, json={"reason": "Prefiero no seguir"}
    )

    assert response.status_code == 200
    revocations = [r for r in await _records(db_session) if r.event == ConsentEvent.REVOKED]
    assert revocations[0].reason == "Prefiero no seguir"


async def test_revoke_keeps_the_original_acceptance_on_record(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _registered(client)
    original = (await _records(db_session))[0]

    await client.post(REVOKE_URL, headers=headers, json={})

    records = await _records(db_session)
    assert len(records) == 2
    assert records[0].id == original.id
    assert _utc(records[0].created_at) == _utc(original.created_at)


async def test_state_reflects_the_revocation(client: AsyncClient) -> None:
    headers = await _registered(client)
    await client.post(REVOKE_URL, headers=headers, json={})

    response = await client.get(STATE_URL, headers=headers)

    body = response.json()
    assert body["granted"] is False
    assert body["revoked_at"] is not None


async def test_revoking_twice_is_refused(client: AsyncClient) -> None:
    """The ledger keeps a single revocation per grant."""
    headers = await _registered(client)
    await client.post(REVOKE_URL, headers=headers, json={})

    response = await client.post(REVOKE_URL, headers=headers, json={})

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "El consentimiento ya está revocado, no hay nada más que revocar."
    )


async def test_revoke_requires_a_token(client: AsyncClient) -> None:
    response = await client.post(REVOKE_URL, json={})

    assert response.status_code == 401


async def test_revoke_only_affects_the_own_account(client: AsyncClient) -> None:
    headers = await _registered(client)
    other = await _register(
        client,
        {**REGISTRATION, "email": "bruno.sosa@example.com", "full_name": "Bruno Sosa"},
    )

    await client.post(REVOKE_URL, headers=headers, json={})

    response = await client.get(
        STATE_URL, headers=_auth(other["token"]["access_token"])
    )
    assert response.json()["granted"] is True


async def test_the_account_can_still_log_in_after_revoking(client: AsyncClient) -> None:
    """Revoking stops the processing, it does not delete the account."""
    await _registered(client)
    headers = await _registered(
        client, {**REGISTRATION, "email": "bruno.sosa@example.com", "full_name": "Bruno Sosa"}
    )
    await client.post(REVOKE_URL, headers=headers, json={})

    response = await client.post(
        "/api/v1/auth/login",
        json={"email": "bruno.sosa@example.com", "password": PASSWORD},
    )

    assert response.status_code == 200
    assert response.json()["user"]["is_active"] is True
