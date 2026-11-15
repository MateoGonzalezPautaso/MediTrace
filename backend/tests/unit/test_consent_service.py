import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.consent_record import ConsentEvent, ConsentRecord
from app.models.user import User
from app.schemas.consent import ConsentGrantRequest
from app.services.consent_service import (
    ALREADY_GRANTED_DETAIL,
    CONSENT_REQUIRED_DETAIL,
    NOTHING_TO_REVOKE_DETAIL,
    STALE_POLICY_VERSION_DETAIL,
    ConsentStatus,
    build_consent_state,
    build_grant,
    build_privacy_notice,
    build_revocation,
    get_consent_status,
    grant_consent,
    list_consent_records,
    read_consent_history,
    read_consent_state,
    revoke_consent,
    validate_registration_consent,
)

OTHER_VERSION = "0.9"


def _grant(**overrides: object) -> ConsentGrantRequest:
    values: dict[str, object] = {"granted": True, "policy_version": POLICY_VERSION}
    values.update(overrides)
    return ConsentGrantRequest(**values)


def _utc(value: datetime) -> datetime:
    """SQLite returns naive datetimes; the service normalizes them."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def _new_user_id(db: AsyncSession) -> uuid.UUID:
    """Create a synthetic account so consent rows satisfy their foreign key."""
    user = User(
        email=f"persona-{uuid.uuid4().hex[:12]}@example.com",
        full_name="Persona Sintética",
        hashed_password="not-a-real-hash",
    )
    db.add(user)
    await db.commit()
    return user.id


async def _persist(db: AsyncSession, record: ConsentRecord) -> ConsentRecord:
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return record


async def _seed_grant(
    db: AsyncSession,
    user_id: uuid.UUID | None = None,
    policy_version: str = POLICY_VERSION,
) -> ConsentRecord:
    return await _persist(db, build_grant(user_id or await _new_user_id(db), policy_version))


# --- AC2 and AC3: the acceptance has to be explicit and has to be the current one ---


def test_validate_registration_consent_returns_the_stored_version() -> None:
    assert validate_registration_consent(_grant()) == POLICY_VERSION


def test_validate_registration_consent_rejects_a_refused_consent() -> None:
    with pytest.raises(RequestValidationError) as error:
        validate_registration_consent(_grant(granted=False))

    # Same shape as a schema error, pointed at the checkbox of the registration.
    assert error.value.errors() == [
        {
            "type": "value_error",
            "loc": ("body", "consent", "granted"),
            "msg": CONSENT_REQUIRED_DETAIL,
        }
    ]


def test_validate_registration_consent_rejects_an_outdated_version() -> None:
    with pytest.raises(HTTPException) as error:
        validate_registration_consent(_grant(policy_version=OTHER_VERSION))

    assert error.value.status_code == 409
    assert error.value.detail == STALE_POLICY_VERSION_DETAIL


def test_validate_registration_consent_refuses_before_the_version_check() -> None:
    """A refusal must not be rescued by also sending a valid version."""
    with pytest.raises(RequestValidationError) as error:
        validate_registration_consent(_grant(granted=False, policy_version=OTHER_VERSION))

    assert [issue["loc"] for issue in error.value.errors()] == [("body", "consent", "granted")]


def test_the_granted_field_has_no_default() -> None:
    """Leaving the checkbox out is not the same as ticking it."""
    assert ConsentGrantRequest.model_fields["granted"].is_required()


# --- AC1: what is disclosed before registering ---


def test_privacy_notice_states_every_data_category_with_a_purpose() -> None:
    notice = build_privacy_notice()

    assert notice.policy_version == POLICY_VERSION
    assert notice.data_categories
    for category in notice.data_categories:
        assert category.category.strip()
        assert category.purpose.strip()


def test_privacy_notice_marks_health_data_as_required() -> None:
    notice = build_privacy_notice()

    health = next(c for c in notice.data_categories if c.category == "Datos de salud")

    assert health.required is True


# --- AC4: the acceptance records the date and the version ---


def test_build_grant_stamps_the_date_on_the_server() -> None:
    before = datetime.now(timezone.utc)

    grant = build_grant(uuid.uuid4(), POLICY_VERSION)

    assert grant.event == ConsentEvent.GRANTED
    assert grant.policy_version == POLICY_VERSION
    assert grant.reason is None
    assert grant.revoked_record_id is None
    assert _utc(grant.created_at) >= before - timedelta(seconds=1)


# --- Reading the ledger ---


async def test_an_empty_ledger_is_not_granted(db_session: AsyncSession) -> None:
    status_ = await get_consent_status(db_session, uuid.uuid4())

    assert status_.granted is False
    assert status_.grant is None
    assert status_.revocation is None


async def test_the_last_grant_is_the_current_one(db_session: AsyncSession) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    status_ = await get_consent_status(db_session, user_id)

    assert status_.granted is True
    assert status_.revocation is None


async def test_a_revocation_wins_over_the_grant_it_cancels(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)
    await _persist(db_session, build_revocation(grant, "ya no quiero"))

    status_ = await get_consent_status(db_session, user_id)

    assert status_.granted is False
    assert status_.grant is not None
    assert status_.grant.id == grant.id
    assert status_.revocation is not None
    assert status_.revocation.revoked_record_id == grant.id


async def test_a_later_grant_reinstates_the_consent(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Re-granting after a revocation must bring the state back."""
    # Make "later" explicit: Windows can return the same wall-clock instant for
    # consecutive writes, leaving their order to unrelated random UUIDs.
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    instants = iter(start + timedelta(seconds=offset) for offset in range(3))
    monkeypatch.setattr("app.services.consent_service._utc_now", lambda: next(instants))
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)
    await _persist(db_session, build_revocation(grant))
    await _seed_grant(db_session, user_id)

    status_ = await get_consent_status(db_session, user_id)

    assert status_.granted is True
    assert status_.revocation is None


async def test_state_reports_a_fresh_consent_as_granted(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)

    state = await read_consent_state(db_session, user_id)

    assert state.granted is True
    assert state.policy_version == POLICY_VERSION
    assert state.granted_at == _utc(grant.created_at)
    assert state.revoked_at is None
    assert state.is_current_version is True


async def test_state_reports_a_revoked_consent(db_session: AsyncSession) -> None:
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)
    await _persist(db_session, build_revocation(grant, "Ya no quiero usar el servicio"))

    state = await read_consent_state(db_session, user_id)

    assert state.granted is False
    assert state.revoked_reason == "Ya no quiero usar el servicio"
    assert state.granted_at == _utc(grant.created_at)


def test_state_of_an_account_without_a_consent_row_is_not_granted() -> None:
    user_id = uuid.uuid4()

    state = build_consent_state(ConsentStatus(grant=None, revocation=None), user_id)

    assert state.granted is False
    assert state.granted_at is None
    assert state.policy_version is None
    assert state.user_id == user_id


def test_state_flags_a_consent_taken_on_an_older_version() -> None:
    grant = build_grant(uuid.uuid4(), OTHER_VERSION)

    state = build_consent_state(ConsentStatus(grant=grant, revocation=None), grant.user_id)

    assert state.granted is True
    assert state.is_current_version is False


async def test_state_normalizes_naive_datetimes(db_session: AsyncSession) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    state = await read_consent_state(db_session, user_id)

    assert state.granted_at.tzinfo is not None


# --- The ledger keeps every decision ---


async def test_the_ledger_is_never_overwritten(db_session: AsyncSession) -> None:
    """Every acceptance and withdrawal has to stay on record."""
    user_id = await _new_user_id(db_session)
    first = await _seed_grant(db_session, user_id, OTHER_VERSION)
    await _persist(db_session, build_revocation(first, "primera revocación"))
    await _seed_grant(db_session, user_id)

    records = await list_consent_records(db_session, user_id)

    assert len(records) == 3
    events = [r.event for r in records]
    assert events.count(ConsentEvent.GRANTED) == 2
    assert events.count(ConsentEvent.REVOKED) == 1
    # The first acceptance keeps the version that was current back then.
    assert {r.policy_version for r in records} == {OTHER_VERSION, POLICY_VERSION}


async def test_the_ledger_comes_back_newest_first(db_session: AsyncSession) -> None:
    user_id = await _new_user_id(db_session)
    first = await _seed_grant(db_session, user_id)
    await _persist(db_session, build_revocation(first))

    records = await list_consent_records(db_session, user_id)

    assert records[0].event == ConsentEvent.REVOKED
    assert records[1].event == ConsentEvent.GRANTED


async def test_history_reports_the_current_version(db_session: AsyncSession) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    history = await read_consent_history(db_session, user_id)

    assert history.user_id == user_id
    assert history.current_version == POLICY_VERSION
    assert len(history.records) == 1
    assert history.records[0].policy_version == POLICY_VERSION


async def test_history_of_an_account_without_records_is_empty(
    db_session: AsyncSession,
) -> None:
    history = await read_consent_history(db_session, uuid.uuid4())

    assert history.records == []


# --- Granting again after the conditions changed ---


async def test_grant_appends_when_the_current_version_is_not_standing(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id, OTHER_VERSION)

    state = await grant_consent(db_session, user_id, _grant())

    assert state.granted is True
    assert state.policy_version == POLICY_VERSION
    assert state.is_current_version is True


async def test_grant_is_refused_when_the_current_version_already_stands(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    with pytest.raises(HTTPException) as error:
        await grant_consent(db_session, user_id, _grant())

    assert error.value.status_code == 409
    assert error.value.detail == ALREADY_GRANTED_DETAIL


async def test_grant_works_again_after_a_revocation(db_session: AsyncSession) -> None:
    """This is what makes a revocation a dead end no more."""
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)
    await _persist(db_session, build_revocation(grant))

    state = await grant_consent(db_session, user_id, _grant())

    assert state.granted is True
    assert state.revoked_at is None
    assert len(await list_consent_records(db_session, user_id)) == 3


async def test_grant_validates_before_writing_anything(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)

    with pytest.raises(HTTPException):
        await grant_consent(db_session, user_id, _grant(policy_version=OTHER_VERSION))

    assert await list_consent_records(db_session, user_id) == []


# --- AC5 and AC6: revocation and its consequences ---


async def test_revoke_appends_a_row_pointing_at_the_grant(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)

    result = await revoke_consent(db_session, user_id, "ya no quiero usarlo")

    stored = await list_consent_records(db_session, user_id)
    assert len(stored) == 2
    revocation = stored[0]
    assert revocation.event == ConsentEvent.REVOKED
    assert revocation.revoked_record_id == grant.id
    assert revocation.reason == "ya no quiero usarlo"
    assert revocation.policy_version == POLICY_VERSION
    assert result.revoked_at == _utc(revocation.created_at)


async def test_revoke_keeps_the_original_acceptance_on_record(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)

    await revoke_consent(db_session, user_id)

    records = await list_consent_records(db_session, user_id)
    original = next(r for r in records if r.event == ConsentEvent.GRANTED)
    assert original.id == grant.id
    assert _utc(original.created_at) == _utc(grant.created_at)
    assert original.policy_version == POLICY_VERSION


async def test_revoke_reports_consequences_and_options(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    result = await revoke_consent(db_session, user_id)

    assert result.message
    assert result.consequences
    for consequence in result.consequences:
        assert consequence.strip()
    assert result.available_options
    for option in result.available_options:
        assert option.label.strip()
        assert option.description.strip()


async def test_revoke_offers_the_implemented_account_deletion(
    db_session: AsyncSession,
) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    result = await revoke_consent(db_session, user_id)

    deletion = next(o for o in result.available_options if o.code == "delete_account")
    assert deletion.available is True


async def test_revoke_without_reason_is_allowed(db_session: AsyncSession) -> None:
    user_id = await _new_user_id(db_session)
    await _seed_grant(db_session, user_id)

    result = await revoke_consent(db_session, user_id)

    records = await list_consent_records(db_session, user_id)
    assert records[0].reason is None
    assert result.revoked_at is not None


async def test_revoke_is_refused_when_already_revoked(db_session: AsyncSession) -> None:
    """The ledger keeps one revocation per grant, so a second one is refused."""
    user_id = await _new_user_id(db_session)
    grant = await _seed_grant(db_session, user_id)
    await _persist(db_session, build_revocation(grant))

    with pytest.raises(HTTPException) as error:
        await revoke_consent(db_session, user_id)

    assert error.value.status_code == 409
    assert error.value.detail == NOTHING_TO_REVOKE_DETAIL
    assert len(await list_consent_records(db_session, user_id)) == 2


async def test_revoke_fails_when_the_account_has_no_consent(
    db_session: AsyncSession,
) -> None:
    with pytest.raises(HTTPException) as error:
        await revoke_consent(db_session, uuid.uuid4())

    assert error.value.status_code == 404
