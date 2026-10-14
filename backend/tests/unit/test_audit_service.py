from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.audit import AuditAction, AuditEvent, AuditOutcome
from app.models.user import User
from app.schemas.audit import ACTION_LABELS
from app.schemas.user import UserLoginRequest
from app.services.audit_service import record_audit
from app.services.auth_service import authenticate_user
from app.tasks.expiration_cleaner import purge_expired_audit_events

NOW = datetime(2026, 10, 12, 12, 0, tzinfo=timezone.utc)


async def _user(db: AsyncSession) -> User:
    user = User(
        email="persona.auditada@example.com",
        full_name="Persona Sintética",
        hashed_password=hash_password("Synthetic#2026"),
    )
    db.add(user)
    await db.commit()
    return user


def _event(user: User | None, age: timedelta) -> AuditEvent:
    return AuditEvent(
        user_id=None if user is None else user.id,
        action=AuditAction.LOGIN.value,
        outcome=AuditOutcome.SUCCESS.value,
        created_at=NOW - age,
    )


def test_every_action_has_a_label() -> None:
    assert set(ACTION_LABELS) == set(AuditAction)


async def test_record_audit_joins_the_transaction_without_committing(
    db_session: AsyncSession,
) -> None:
    user = await _user(db_session)

    record_audit(db_session, AuditAction.LOGOUT, user_id=user.id)
    await db_session.rollback()

    assert list(await db_session.scalars(select(AuditEvent))) == []


async def test_record_audit_stores_ids_as_text(db_session: AsyncSession) -> None:
    user = await _user(db_session)

    event = record_audit(
        db_session,
        AuditAction.MEDICATION_DELETED,
        user_id=user.id,
        resource_type="medication",
        resource_id=42,
    )
    await db_session.commit()

    assert event.resource_id == "42"
    assert event.outcome == "success"
    assert event.created_at is not None


async def test_purge_deletes_only_events_older_than_the_retention(
    db_session: AsyncSession,
) -> None:
    user = await _user(db_session)
    db_session.add_all(
        [
            _event(user, timedelta(days=400)),
            _event(None, timedelta(days=366)),
            _event(user, timedelta(days=364)),
            _event(user, timedelta(minutes=1)),
        ]
    )
    await db_session.commit()

    deleted = await purge_expired_audit_events(db_session, retention_days=365, now=NOW)
    await db_session.commit()

    assert deleted == 2
    remaining = list(await db_session.scalars(select(AuditEvent)))
    assert len(remaining) == 2
    assert all(NOW - event.created_at.replace(tzinfo=timezone.utc) < timedelta(days=365)
               for event in remaining)


async def test_a_login_purges_expired_events(db_session: AsyncSession) -> None:
    user = await _user(db_session)
    db_session.add(_event(user, timedelta(days=4000)))
    await db_session.commit()

    await authenticate_user(
        db_session,
        UserLoginRequest(email="persona.auditada@example.com", password="Synthetic#2026"),
    )

    events = list(await db_session.scalars(select(AuditEvent)))
    assert [(event.action, event.outcome) for event in events] == [("login", "success")]
