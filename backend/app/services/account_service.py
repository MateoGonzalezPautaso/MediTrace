"""The account itself: its data in «Mi perfil», its password and its open sessions."""

import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import validation_error
from app.core.security import hash_password, hash_refresh_token, verify_password
from app.models.audit import AuditAction, AuditOutcome
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.user import PasswordChangeRequest, UserUpdateRequest
from app.services.audit_service import record_audit

WRONG_CURRENT_PASSWORD = "La contraseña actual no es correcta."
SAME_PASSWORD = "Elegí una contraseña distinta de la actual."


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


async def update_account(db: AsyncSession, user: User, payload: UserUpdateRequest) -> User:
    """Change only the fields sent: the name and the color of the avatar."""
    fields = payload.model_fields_set
    if "full_name" in fields and payload.full_name is not None:
        user.full_name = payload.full_name
    if "avatar_color" in fields:
        user.avatar_color = payload.avatar_color
    record_audit(db, AuditAction.ACCOUNT_UPDATED, user_id=user.id, resource_type="account")
    await db.commit()
    await db.refresh(user)
    return user


async def _current_family(
    db: AsyncSession, user_id: uuid.UUID, plain_token: str | None
) -> uuid.UUID | None:
    """The session making the request, from its refresh cookie, if it is still open."""
    if not plain_token:
        return None
    return (
        await db.execute(
            select(RefreshToken.family_id).where(
                RefreshToken.token_hash == hash_refresh_token(plain_token),
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.expires_at > _utc_now(),
            )
        )
    ).scalar_one_or_none()


def _other_open_tokens(user_id: uuid.UUID, current: uuid.UUID | None):
    conditions = [
        RefreshToken.user_id == user_id,
        RefreshToken.revoked_at.is_(None),
        RefreshToken.expires_at > _utc_now(),
    ]
    if current is not None:
        conditions.append(RefreshToken.family_id != current)
    return conditions


async def count_other_sessions(db: AsyncSession, user: User, plain_token: str | None) -> int:
    """Open sessions (one per login) besides the one making the request."""
    current = await _current_family(db, user.id, plain_token)
    return (
        await db.execute(
            select(func.count(func.distinct(RefreshToken.family_id))).where(
                *_other_open_tokens(user.id, current)
            )
        )
    ).scalar_one()


async def _close_other_sessions(
    db: AsyncSession, user: User, plain_token: str | None, reason: str
) -> int:
    """Revoke the refresh tokens of every other session; return how many sessions they were.

    Without a usable cookie the current session cannot be told apart, so every
    session is closed: that one could not be renewed anyway. Access tokens already
    issued stay valid until they expire (``ACCESS_TOKEN_EXPIRE_MINUTES``).
    """
    current = await _current_family(db, user.id, plain_token)
    closed = (
        await db.execute(
            select(func.count(func.distinct(RefreshToken.family_id))).where(
                *_other_open_tokens(user.id, current)
            )
        )
    ).scalar_one()
    await db.execute(
        update(RefreshToken)
        .where(*_other_open_tokens(user.id, current))
        .values(revoked_at=_utc_now(), revoked_reason=reason)
    )
    return closed


async def close_other_sessions(db: AsyncSession, user: User, plain_token: str | None) -> int:
    closed = await _close_other_sessions(db, user, plain_token, "other_sessions_closed")
    record_audit(db, AuditAction.OTHER_SESSIONS_CLOSED, user_id=user.id, resource_type="account")
    await db.commit()
    return closed


async def change_password(
    db: AsyncSession, user: User, payload: PasswordChangeRequest, plain_token: str | None
) -> int:
    """Check the current password, store the new one and close the other sessions.

    A wrong current password leaves a failed event, like a failed login, so the
    person sees it in the activity of the account.

    Raises:
        BusinessValidationError: 422 at ``current_password`` when it does not match,
            and at ``new_password`` when it is the same as the current one.
    """
    if not verify_password(payload.current_password, user.hashed_password):
        record_audit(
            db,
            AuditAction.PASSWORD_CHANGED,
            user_id=user.id,
            outcome=AuditOutcome.FAILURE,
            reason="invalid_credentials",
            resource_type="account",
        )
        await db.commit()
        raise validation_error(("current_password",), WRONG_CURRENT_PASSWORD)
    if verify_password(payload.new_password, user.hashed_password):
        raise validation_error(("new_password",), SAME_PASSWORD)

    user.hashed_password = hash_password(payload.new_password)
    closed = await _close_other_sessions(db, user, plain_token, "password_changed")
    record_audit(db, AuditAction.PASSWORD_CHANGED, user_id=user.id, resource_type="account")
    await db.commit()
    return closed
