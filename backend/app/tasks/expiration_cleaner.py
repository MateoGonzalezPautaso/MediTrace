"""Housekeeping for credentials that can no longer be used.

Refresh tokens are never updated in place after they die, so without a purge the
table only grows. A token is deleted once it has been *expired* for longer than
``REFRESH_TOKEN_RETENTION_DAYS``, whether or not it was revoked:

* An expired token cannot start a session any more, so keeping it only serves
  reuse detection, and that window is what the retention covers.
* A revoked but unexpired token is kept on purpose: if it comes back, the lookup
  finds it and the whole family is revoked (see ``auth_service.refresh_session``).

The purge is called opportunistically on every login for that account, and can be
wired to a scheduler for a global sweep later without changes.

Audit events follow the retention of the privacy notice: they are deleted once
they are older than ``AUDIT_RETENTION_DAYS``, for every account at once.
"""

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.audit import AuditEvent
from app.models.refresh_token import RefreshToken


async def purge_stale_refresh_tokens(
    db: AsyncSession,
    *,
    user_id: uuid.UUID | None = None,
    retention_days: int | None = None,
    now: datetime | None = None,
) -> int:
    """Delete refresh tokens that expired more than ``retention_days`` ago.

    Does not commit, so it joins the caller's transaction.

    Args:
        user_id: limit the purge to one account; ``None`` sweeps every account.
        retention_days: defaults to ``REFRESH_TOKEN_RETENTION_DAYS``.
        now: reference time, injectable for tests.

    Returns:
        The number of rows deleted.
    """
    days = get_settings().refresh_token_retention_days if retention_days is None else retention_days
    cutoff = (now or datetime.now(timezone.utc)) - timedelta(days=days)

    statement = delete(RefreshToken).where(RefreshToken.expires_at < cutoff)
    if user_id is not None:
        statement = statement.where(RefreshToken.user_id == user_id)

    result = await db.execute(statement)
    return result.rowcount or 0


async def purge_expired_audit_events(
    db: AsyncSession,
    *,
    retention_days: int | None = None,
    now: datetime | None = None,
) -> int:
    """Delete audit events older than ``retention_days``, across every account.

    Does not commit, so it joins the caller's transaction. Deleting by age is the
    only way events leave the table: the app never edits or removes them otherwise.

    Args:
        retention_days: defaults to ``AUDIT_RETENTION_DAYS``.
        now: reference time, injectable for tests.

    Returns:
        The number of rows deleted.
    """
    days = get_settings().audit_retention_days if retention_days is None else retention_days
    cutoff = (now or datetime.now(timezone.utc)) - timedelta(days=days)
    result = await db.execute(delete(AuditEvent).where(AuditEvent.created_at < cutoff))
    return result.rowcount or 0
