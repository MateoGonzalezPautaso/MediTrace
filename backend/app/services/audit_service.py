"""Audit trail of the logins and the relevant actions on each account.

``record_audit`` only adds the row to the session: it joins the caller's
transaction, so the event is committed together with the change it describes and
disappears with it on a rollback. Failure events (a wrong password) are committed
by the caller before it raises.
"""

import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditAction, AuditEvent, AuditOutcome


def record_audit(
    db: AsyncSession,
    action: AuditAction,
    *,
    user_id: uuid.UUID | None,
    outcome: AuditOutcome = AuditOutcome.SUCCESS,
    reason: str | None = None,
    resource_type: str | None = None,
    resource_id: object | None = None,
) -> AuditEvent:
    """Add an audit event to the current transaction, without committing.

    Never pass content here (names, emails, free text): only codes and ids.
    """
    event = AuditEvent(
        user_id=user_id,
        action=action.value,
        outcome=outcome.value,
        reason=reason,
        resource_type=resource_type,
        resource_id=None if resource_id is None else str(resource_id),
        created_at=datetime.now(timezone.utc),
    )
    db.add(event)
    return event


async def list_account_activity(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    limit: int,
    offset: int = 0,
) -> list[AuditEvent]:
    """Return the events of one account, newest first."""
    result = await db.scalars(
        select(AuditEvent)
        .where(AuditEvent.user_id == user_id)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id)
        .offset(offset)
        .limit(limit)
    )
    return list(result)
