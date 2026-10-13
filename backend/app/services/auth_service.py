import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import NoReturn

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
from app.core.timezone import DEFAULT_TIMEZONE, is_valid_timezone
from app.models.audit import AuditAction, AuditOutcome
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.user import (
    AuthResponse,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
)
from app.services.audit_service import record_audit
from app.services.consent_service import build_grant, validate_registration_consent
from app.tasks.expiration_cleaner import purge_expired_audit_events, purge_stale_refresh_tokens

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


async def register_user(db: AsyncSession, payload: UserRegisterRequest) -> Session:
    """Create a new account and start its first session.

    The consent is validated before anything is written and appended to the ledger
    in the same transaction as the account, so a registration can never end up
    without a consent row on record. The first refresh token is written in that same
    transaction too, so a new account gets the same session a login would give.

    Raises:
        BusinessValidationError: 422 at ``consent.granted`` when consent was not granted.
        HTTPException: 409 when the accepted conditions are out of date or the
            email is already registered.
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
        # The zone only decides how times are read, so an odd value from the
        # browser falls back to the default instead of blocking the registration.
        timezone=(
            payload.timezone
            if payload.timezone and is_valid_timezone(payload.timezone)
            else DEFAULT_TIMEZONE
        ),
    )
    db.add(user)

    try:
        # The consent needs the generated user id, which only exists once the
        # account row is inserted.
        await db.flush()
        db.add(build_grant(user.id, policy_version))
        record_audit(db, AuditAction.ACCOUNT_REGISTERED, user_id=user.id)
        record_audit(
            db,
            AuditAction.CONSENT_GRANTED,
            user_id=user.id,
            resource_type="privacy_policy",
            resource_id=policy_version,
        )
        refresh_token = await _issue_refresh_token(db, user.id)
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Ya existe una cuenta registrada con ese correo electrónico.",
        ) from None

    await db.refresh(user)

    return Session(
        response=AuthResponse(user=user, token=build_token_response(user.id)),
        refresh_token=refresh_token,
    )


async def authenticate_user(db: AsyncSession, payload: UserLoginRequest) -> Session:
    """Validate credentials and start a session.

    Every attempt leaves an audit event, the failed ones too, so the person can
    see attempts on their account. An unknown email writes one as well (without an
    account and without the email): both failures then do the same work, and the
    response time does not tell whether the email is registered.

    Raises:
        HTTPException: 401 when the credentials do not match, 403 when the
            account exists but is disabled.
    """
    user = await get_user_by_email(db, payload.email)

    if user is None:
        # Spend the same bcrypt time as a real comparison would, otherwise the
        # response is measurably faster for an unregistered email.
        verify_password(payload.password, decoy_password_hash())
        await _record_failed_login(db, None, "invalid_credentials")
        raise _unauthorized(INVALID_CREDENTIALS_DETAIL)

    if not verify_password(payload.password, user.hashed_password):
        await _record_failed_login(db, user.id, "invalid_credentials")
        raise _unauthorized(INVALID_CREDENTIALS_DETAIL)

    if not user.is_active:
        await _record_failed_login(db, user.id, "account_disabled")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="La cuenta está deshabilitada.",
        )

    # Opportunistic housekeeping: this account's dead tokens, and the audit events
    # of every account that outlived the retention (an indexed delete by date).
    await purge_stale_refresh_tokens(db, user_id=user.id)
    await purge_expired_audit_events(db)
    refresh_token = await _issue_refresh_token(db, user.id)
    record_audit(db, AuditAction.LOGIN, user_id=user.id)
    await db.commit()

    return Session(
        response=AuthResponse(user=user, token=build_token_response(user.id)),
        refresh_token=refresh_token,
    )


async def _record_failed_login(
    db: AsyncSession, user_id: uuid.UUID | None, reason: str
) -> None:
    """Commit the audit event of a refused login before the error is raised."""
    record_audit(
        db,
        AuditAction.LOGIN,
        user_id=user_id,
        outcome=AuditOutcome.FAILURE,
        reason=reason,
    )
    await db.commit()


async def refresh_session(db: AsyncSession, plain_token: str) -> Session:
    """Rotate a refresh token and mint a new access token.

    The token is consumed with a single conditional ``UPDATE ... RETURNING``: only
    a row that is still unrevoked and unexpired matches, and the database lets
    exactly one concurrent request flip it. Every other request presenting the
    same token sees zero rows and falls into the reuse path below, which revokes
    the whole family. Two refreshes racing with the same cookie therefore end the
    session, so the client must not send them in parallel.

    Raises:
        HTTPException: 401 when the token is unknown, expired, already used, or
            belongs to a session that was revoked.
    """
    token_hash = hash_refresh_token(plain_token)
    now = _utc_now()

    consumed = (
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.token_hash == token_hash,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.expires_at > now,
            )
            .values(revoked_at=now, revoked_reason="rotated")
            .returning(RefreshToken.user_id, RefreshToken.family_id)
        )
    ).first()

    if consumed is None:
        await _reject_unusable_token(db, token_hash)

    user_id, family_id = consumed
    user = await get_user_by_id(db, user_id)
    if user is None or not user.is_active:
        await db.rollback()
        raise _unauthorized()

    rotated_token = await _issue_refresh_token(db, user.id, family_id=family_id)
    await db.commit()

    return Session(
        response=AuthResponse(user=user, token=build_token_response(user.id)),
        refresh_token=rotated_token,
    )


async def _reject_unusable_token(db: AsyncSession, token_hash: str) -> NoReturn:
    """Explain why a refresh token could not be consumed, and always refuse it.

    Raises:
        HTTPException: 401 in every case. When the token exists but was already
            revoked (rotated, logged out, or lost a race), the whole family is
            revoked first, because a used token coming back means it leaked.
    """
    stored = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    ).scalar_one_or_none()

    if stored is not None and stored.revoked_at is not None:
        await _revoke_family(db, stored.family_id, reason="reuse_detected")
        record_audit(
            db,
            AuditAction.SESSION_REUSE_DETECTED,
            user_id=stored.user_id,
            outcome=AuditOutcome.FAILURE,
            reason="refresh_token_reused",
        )
        await db.commit()
    else:
        # Unknown or merely expired: nothing to revoke.
        await db.rollback()

    raise _unauthorized()


async def logout_session(db: AsyncSession, plain_token: str | None) -> None:
    """Revoke the token family behind the given refresh token.

    Unknown or missing tokens are ignored so that logout stays idempotent.

    Only the refresh side is revoked. Access tokens are stateless JWTs, so one
    issued before the logout stays valid until it expires, at most
    ``ACCESS_TOKEN_EXPIRE_MINUTES`` later (15 minutes by default). The frontend
    drops it from memory on logout; revoking it server side would need a denylist.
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
    record_audit(db, AuditAction.LOGOUT, user_id=stored.user_id)
    await db.commit()
