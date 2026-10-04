import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    decoy_password_hash,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.user import (
    AuthResponse,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
)
from app.services.consent_service import build_grant, validate_registration_consent

settings = get_settings()

# The same message covers every failure so that a caller cannot tell an unknown
# email apart from a wrong password.
INVALID_CREDENTIALS_DETAIL = "Credenciales inválidas."
INVALID_SESSION_DETAIL = "La sesión es inválida o expirada."
UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}


@dataclass
class Session:
    """An authenticated session: what goes in the body and what goes in the cookie."""

    response: AuthResponse
    refresh_token: str


def build_token_response(user_id: uuid.UUID) -> TokenResponse:
    """Create the JWT access token payload for a given user."""
    access_token = create_access_token(subject=str(user_id))
    return TokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_expire_minutes * 60,
    )


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: datetime) -> datetime:
    """Normalize a datetime read from the database to an aware UTC value.

    SQLite drops the timezone, so rows loaded there come back naive.
    """
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _unauthorized(detail: str = INVALID_SESSION_DETAIL) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers=UNAUTHORIZED_HEADERS,
    )


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Return the user matching the given email, if any."""
    result = await db.execute(select(User).where(User.email == email.lower()))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: uuid.UUID) -> User | None:
    """Return the user with the given identifier, if any."""
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def _issue_refresh_token(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    family_id: uuid.UUID | None = None,
) -> str:
    """Persist a new refresh token for the user and return it in plain form.

    The plain value is never stored: only its SHA-256 digest is.
    """
    plain_token = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=hash_refresh_token(plain_token),
            family_id=family_id or uuid.uuid4(),
            expires_at=_utc_now() + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    return plain_token


async def _revoke_family(
    db: AsyncSession,
    family_id: uuid.UUID,
    *,
    reason: str,
) -> None:
    """Revoke every still active token descended from a single login."""
    await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.family_id == family_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=_utc_now(), revoked_reason=reason)
    )


async def register_user(db: AsyncSession, payload: UserRegisterRequest) -> AuthResponse:
    """Create a new account and return its access token.

    The consent is validated before anything is written and appended to the ledger
    in the same transaction as the account, so a registration can never end up
    without a consent row on record.

    Raises:
        HTTPException: 422 when consent was not granted, 409 when the accepted
            conditions are out of date or the email is already registered.
    """
    policy_version = validate_registration_consent(payload.consent)

    normalized_email = payload.email.lower()

    if await get_user_by_email(db, normalized_email) is not None:
        raise HTTPException(
            status_code=409,
            detail="Ya existe una cuenta registrada con ese correo electrónico.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)

    try:
        # The consent needs the generated user id, which only exists once the
        # account row is inserted.
        await db.flush()
        db.add(build_grant(user.id, policy_version))
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Ya existe una cuenta registrada con ese correo electrónico.",
        ) from None

    await db.refresh(user)

    return AuthResponse(user=user, token=build_token_response(user.id))


async def authenticate_user(db: AsyncSession, payload: UserLoginRequest) -> Session:
    """Validate credentials and start a session.

    Raises:
        HTTPException: 401 when the credentials do not match, 403 when the
            account exists but is disabled.
    """
    user = await get_user_by_email(db, payload.email)

    if user is None:
        # Spend the same bcrypt time as a real comparison would, otherwise the
        # response is measurably faster for an unregistered email.
        verify_password(payload.password, decoy_password_hash())
        raise _unauthorized(INVALID_CREDENTIALS_DETAIL)

    if not verify_password(payload.password, user.hashed_password):
        raise _unauthorized(INVALID_CREDENTIALS_DETAIL)

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="La cuenta está deshabilitada.",
        )

    refresh_token = await _issue_refresh_token(db, user.id)
    await db.commit()

    return Session(
        response=AuthResponse(user=user, token=build_token_response(user.id)),
        refresh_token=refresh_token,
    )


async def refresh_session(db: AsyncSession, plain_token: str) -> Session:
    """Rotate a refresh token and mint a new access token.

    Raises:
        HTTPException: 401 when the token is unknown, expired, already used, or
            belongs to a session that was revoked.
    """
    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_refresh_token(plain_token)
        )
    )
    stored = result.scalar_one_or_none()

    if stored is None:
        raise _unauthorized()

    if stored.revoked_at is not None:
        # A rotated or revoked token came back: assume it leaked and kill the
        # whole family, including any session the attacker may hold.
        await _revoke_family(db, stored.family_id, reason="reuse_detected")
        await db.commit()
        raise _unauthorized()

    if _as_utc(stored.expires_at) <= _utc_now():
        raise _unauthorized()

    user = await get_user_by_id(db, stored.user_id)
    if user is None or not user.is_active:
        raise _unauthorized()

    stored.revoked_at = _utc_now()
    stored.revoked_reason = "rotated"
    rotated_token = await _issue_refresh_token(db, user.id, family_id=stored.family_id)
    await db.commit()

    return Session(
        response=AuthResponse(user=user, token=build_token_response(user.id)),
        refresh_token=rotated_token,
    )


async def logout_session(db: AsyncSession, plain_token: str | None) -> None:
    """Revoke the token family behind the given refresh token.

    Unknown or missing tokens are ignored so that logout stays idempotent.
    """
    if not plain_token:
        return

    result = await db.execute(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_refresh_token(plain_token)
        )
    )
    stored = result.scalar_one_or_none()

    if stored is None:
        return

    await _revoke_family(db, stored.family_id, reason="logout")
    await db.commit()
