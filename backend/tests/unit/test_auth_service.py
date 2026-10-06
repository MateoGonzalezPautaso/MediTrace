import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import (
    decoy_password_hash,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.user import UserLoginRequest
from app.services.auth_service import (
    INVALID_CREDENTIALS_DETAIL,
    authenticate_user,
    logout_session,
    refresh_session,
)

CREDENTIALS = {"email": "ana.perez@example.com", "password": "Synthetic#2026"}
OTHER_CREDENTIALS = {"email": "bruno.sosa@example.com", "password": "Synthetic#2026"}


async def _create_user(
    db: AsyncSession,
    *,
    email: str = CREDENTIALS["email"],
    password: str = CREDENTIALS["password"],
    full_name: str = "Ana PÃ©rez",
    is_active: bool = True,
) -> User:
    user = User(
        email=email.lower(),
        full_name=full_name,
        hashed_password=hash_password(password),
        is_active=is_active,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


def _login(**overrides: str) -> UserLoginRequest:
    return UserLoginRequest(**{**CREDENTIALS, **overrides})


async def test_login_returns_access_token_for_valid_credentials(
    db_session: AsyncSession,
) -> None:
    user = await _create_user(db_session)

    session = await authenticate_user(db_session, _login())

    assert session.response.user.id == user.id
    assert session.response.token.access_token
    assert session.response.token.token_type == "bearer"


async def test_login_issues_a_refresh_token_that_is_not_stored_in_plain_text(
    db_session: AsyncSession,
) -> None:
    user = await _create_user(db_session)

    session = await authenticate_user(db_session, _login())

    result = await db_session.execute(select(RefreshToken))
    stored = result.scalars().all()

    assert len(stored) == 1
    assert stored[0].user_id == user.id
    assert stored[0].token_hash == hash_refresh_token(session.refresh_token)
    assert stored[0].token_hash != session.refresh_token
    assert stored[0].revoked_at is None


async def test_login_accepts_email_in_any_case(db_session: AsyncSession) -> None:
    await _create_user(db_session)

    session = await authenticate_user(db_session, _login(email="ANA.PEREZ@example.com"))

    assert session.response.user.email == "ana.perez@example.com"


async def test_login_normalizes_the_email_before_comparing(
    db_session: AsyncSession,
) -> None:
    await _create_user(db_session, email="Ana.Perez@Example.com")

    session = await authenticate_user(db_session, _login())

    assert session.response.user.email == "ana.perez@example.com"


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"password": "OtraClave#2026"}, id="wrong-password"),
        pytest.param({"email": "bruno.sosa@example.com"}, id="unknown-email"),
    ],
)
async def test_login_rejects_invalid_credentials_with_the_same_message(
    db_session: AsyncSession,
    overrides: dict[str, str],
) -> None:
    await _create_user(db_session)

    with pytest.raises(HTTPException) as error:
        await authenticate_user(db_session, _login(**overrides))

    assert error.value.status_code == 401
    assert error.value.detail == INVALID_CREDENTIALS_DETAIL


async def test_login_error_does_not_reveal_whether_the_email_exists(
    db_session: AsyncSession,
) -> None:
    """AC3: the two failures must be indistinguishable to the caller."""
    await _create_user(db_session)

    async def failure_message(**overrides: str) -> tuple[int, str]:
        with pytest.raises(HTTPException) as error:
            await authenticate_user(db_session, _login(**overrides))
        return error.value.status_code, error.value.detail

    wrong_password = await failure_message(password="OtraClave#2026")
    unknown_email = await failure_message(email="bruno.sosa@example.com")

    assert wrong_password == unknown_email


async def test_login_does_not_persist_a_token_when_credentials_fail(
    db_session: AsyncSession,
) -> None:
    await _create_user(db_session)

    with pytest.raises(HTTPException):
        await authenticate_user(db_session, _login(password="OtraClave#2026"))

    result = await db_session.execute(select(RefreshToken))
    assert result.scalars().all() == []


async def test_login_rejects_a_disabled_account(db_session: AsyncSession) -> None:
    await _create_user(db_session, is_active=False)

    with pytest.raises(HTTPException) as error:
        await authenticate_user(db_session, _login())

    assert error.value.status_code == 403
    assert "deshabilitada" in error.value.detail


async def test_login_password_is_never_echoed_back(db_session: AsyncSession) -> None:
    await _create_user(db_session)

    session = await authenticate_user(db_session, _login())

    assert CREDENTIALS["password"] not in session.response.model_dump_json()
    assert "hashed_password" not in session.response.model_dump_json()


async def test_refresh_returns_a_new_access_token(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)
    login = await authenticate_user(db_session, _login())

    session = await refresh_session(db_session, login.refresh_token)

    assert session.response.user.id == user.id
    assert session.refresh_token != login.refresh_token


async def test_refresh_revokes_the_token_it_consumed(db_session: AsyncSession) -> None:
    await _create_user(db_session)
    login = await authenticate_user(db_session, _login())

    await refresh_session(db_session, login.refresh_token)

    result = await db_session.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_refresh_token(login.refresh_token)
        )
    )
    consumed = result.scalar_one()
    assert consumed.revoked_at is not None
    assert consumed.revoked_reason == "rotated"


async def test_refresh_keeps_the_token_in_the_same_family(db_session: AsyncSession) -> None:
    await _create_user(db_session)
    login = await authenticate_user(db_session, _login())

    rotated = await refresh_session(db_session, login.refresh_token)

    original = await db_session.execute(select(RefreshToken))
    rotated_token = await db_session.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_refresh_token(rotated.refresh_token)
        )
    )
    families = {
        row.family_id
        for row in (*original.scalars().all(), rotated_token.scalar_one())
    }
    assert len(families) == 1


async def test_refresh_works_across_several_rotations(db_session: AsyncSession) -> None:
    await _create_user(db_session)
    current = await authenticate_user(db_session, _login())

    for _ in range(5):
        current = await refresh_session(db_session, current.refresh_token)

    assert current.response.token.access_token


async def test_refresh_rejects_a_consumed_token(db_session: AsyncSession) -> None:
    await _create_user(db_session)
    login = await authenticate_user(db_session, _login())
    await refresh_session(db_session, login.refresh_token)

    with pytest.raises(HTTPException) as error:
        await refresh_session(db_session, login.refresh_token)

    assert error.value.status_code == 401


async def test_reusing_a_rotated_token_revokes_the_whole_family(
    db_session: AsyncSession,
) -> None:
    """The classic theft signal: an old token coming back kills the live session."""
    await _create_user(db_session)
    login = await authenticate_user(db_session, _login())
    attacker_copy = await refresh_session(db_session, login.refresh_token)

    with pytest.raises(HTTPException):
        await refresh_session(db_session, login.refresh_token)

    with pytest.raises(HTTPException) as error:
        await refresh_session(db_session, attacker_copy.refresh_token)

    assert error.value.status_code == 401


async def test_refresh_rejects_an_unknown_token(db_session: AsyncSession) -> None:
    await _create_user(db_session)

    with pytest.raises(HTTPException) as error:
        await refresh_session(db_session, generate_refresh_token())

    assert error.value.status_code == 401


async def test_refresh_rejects_an_expired_token(db_session: AsyncSession) -> None:
    await _create_user(db_session)
    login = await authenticate_user(db_session, _login())

    await db_session.execute(
        update(RefreshToken).values(
            expires_at=datetime.now(timezone.utc) - timedelta(days=1)
        )
    )
    await db_session.commit()

    with pytest.raises(HTTPException) as error:
        await refresh_session(db_session, login.refresh_token)

    assert error.value.status_code == 401


async def test_refresh_rejects_a_token_of_a_disabled_account(
    db_session: AsyncSession,
) -> None:
    user = await _create_user(db_session)
    login = await authenticate_user(db_session, _login())

    await db_session.execute(
        update(User).where(User.id == user.id).values(is_active=False)
    )
    await db_session.commit()

    with pytest.raises(HTTPException) as error:
        await refresh_session(db_session, login.refresh_token)

    assert error.value.status_code == 401


async def test_logout_revokes_the_token(db_session: AsyncSession) -> None:
    await _create_user(db_session)
    login = await authenticate_user(db_session, _login())

    await logout_session(db_session, login.refresh_token)

    with pytest.raises(HTTPException) as error:
        await refresh_session(db_session, login.refresh_token)

    assert error.value.status_code == 401


async def test_logout_ignores_an_unknown_token(db_session: AsyncSession) -> None:
    await logout_session(db_session, generate_refresh_token())


async def test_logout_ignores_a_missing_token(db_session: AsyncSession) -> None:
    await logout_session(db_session, None)


async def test_two_logins_get_independent_families(db_session: AsyncSession) -> None:
    """Closing one session must not kick the user out of the other one."""
    await _create_user(db_session)
    first = await authenticate_user(db_session, _login())
    second = await authenticate_user(db_session, _login())

    await logout_session(db_session, first.refresh_token)

    assert (await refresh_session(db_session, second.refresh_token)).response.user


def test_generated_refresh_tokens_are_unique() -> None:
    assert len({generate_refresh_token() for _ in range(100)}) == 100


def test_refresh_tokens_carry_no_claims() -> None:
    """An opaque token reveals nothing, not even who it belongs to."""
    token = generate_refresh_token()
    assert "." not in token
    assert token != hash_refresh_token(token)


def test_hashing_a_refresh_token_is_stable() -> None:
    token = generate_refresh_token()
    assert hash_refresh_token(token) == hash_refresh_token(token)


def test_decoy_hash_is_a_valid_bcrypt_hash() -> None:
    assert verify_password("anything", decoy_password_hash()) is False


def test_decoy_hash_is_computed_once() -> None:
    assert decoy_password_hash() is decoy_password_hash()


async def test_refresh_token_hash_is_unique(db_session: AsyncSession) -> None:
    """Two logins must never collide on the unique column."""
    await _create_user(db_session)
    await authenticate_user(db_session, _login())
    await authenticate_user(db_session, _login())

    result = await db_session.execute(select(RefreshToken))
    hashes = [row.token_hash for row in result.scalars().all()]

    assert len(hashes) == 2
    assert len(set(hashes)) == 2


async def test_a_session_belongs_to_the_user_that_created_it(
    db_session: AsyncSession,
) -> None:
    first = await _create_user(db_session, email="ana.perez@example.com")
    second = await _create_user(
        db_session, email="bruno.sosa@example.com", full_name="Bruno Sosa"
    )
    assert first.id != second.id and isinstance(second.id, uuid.UUID)

    session = await authenticate_user(
        db_session, _login(email="bruno.sosa@example.com")
    )

    assert session.response.user.id == second.id
    assert OTHER_CREDENTIALS["email"] == "bruno.sosa@example.com"
