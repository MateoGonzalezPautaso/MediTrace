import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import validation_error
from app.core.privacy import (
    AVAILABLE_OPTIONS,
    DATA_CATEGORIES,
    NOTICE_SUMMARY,
    POLICY_EFFECTIVE_FROM,
    POLICY_VERSION,
    REVOCATION_CONSEQUENCES,
    REVOCATION_MESSAGE,
)
from app.models.audit import AuditAction
from app.models.consent_record import ConsentEvent, ConsentRecord
from app.models.user import User
from app.schemas.consent import (
    ConsentGrantRequest,
    ConsentHistoryRead,
    ConsentOptionRead,
    ConsentRecordRead,
    ConsentRevocationRead,
    ConsentStateRead,
    DataCategoryRead,
    PrivacyNoticeRead,
)
from app.services.audit_service import record_audit

CONSENT_REQUIRED_DETAIL = (
    "Necesita aceptar las condiciones de privacidad para crear una cuenta."
)
STALE_POLICY_VERSION_DETAIL = (
    "Las condiciones de privacidad cambiaron. Volvé a leerlas y aceptá la versión "
    "actual para continuar."
)
ALREADY_GRANTED_DETAIL = (
    "Ya aceptaste la versión actual de las condiciones de privacidad."
)
NO_CONSENT_DETAIL = "No hay un consentimiento registrado para esta cuenta."
NOTHING_TO_REVOKE_DETAIL = (
    "El consentimiento ya está revocado, no hay nada más que revocar."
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


@dataclass(frozen=True)
class ConsentStatus:
    """The consent state of an account, read out of the ledger.

    ``grant`` and ``revocation`` are the two rows that explain the state. When the
    ledger is empty both are ``None``, which reads as "not granted": registration
    is the only path that writes a grant, so a missing row means there is no
    acceptance on record.
    """

    grant: ConsentRecord | None
    revocation: ConsentRecord | None

    @property
    def granted(self) -> bool:
        return self.grant is not None and self.revocation is None

    @property
    def is_current_version(self) -> bool:
        return self.grant is not None and self.grant.policy_version == POLICY_VERSION


def _revocation_options() -> list[ConsentOptionRead]:
    return [
        ConsentOptionRead(
            code=option.code,
            label=option.label,
            description=option.description,
            available=option.available,
        )
        for option in AVAILABLE_OPTIONS
    ]


def build_privacy_notice() -> PrivacyNoticeRead:
    """Return the conditions the user has to read before registering.

    Includes what a revocation implies, the same text the revocation response
    repeats, so it can be shown before the person confirms it.
    """
    return PrivacyNoticeRead(
        policy_version=POLICY_VERSION,
        effective_from=POLICY_EFFECTIVE_FROM,
        summary=NOTICE_SUMMARY,
        data_categories=[
            DataCategoryRead(
                category=category.category,
                purpose=category.purpose,
                required=category.required,
            )
            for category in DATA_CATEGORIES
        ],
        revocation_consequences=list(REVOCATION_CONSEQUENCES),
        revocation_options=_revocation_options(),
    )


def _validate_acceptance(
    consent: ConsentGrantRequest, field_path: tuple[str, ...] = ()
) -> str:
    """Check an acceptance and return the version that gets stored.

    ``field_path`` is where the consent object sits in the request body, so the
    422 points at its ``granted`` field: ``("consent",)`` inside a registration,
    nothing for ``POST /consent/grant``, whose body is the consent itself.

    Raises:
        BusinessValidationError: 422 when consent was not granted.
        HTTPException: 409 when the accepted version is not the current one.
    """
    if not consent.granted:
        raise validation_error((*field_path, "granted"), CONSENT_REQUIRED_DETAIL)

    if consent.policy_version != POLICY_VERSION:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=STALE_POLICY_VERSION_DETAIL,
        )

    return POLICY_VERSION


def validate_registration_consent(consent: ConsentGrantRequest) -> str:
    """Check the acceptance sent with a registration and return the version stored.

    Runs before anything is written, so a registration without consent never
    reaches the database.

    Raises:
        BusinessValidationError: 422 at ``consent.granted`` when consent was not granted.
        HTTPException: 409 when the accepted version is not the current one.
    """
    return _validate_acceptance(consent, ("consent",))


def build_grant(user_id: uuid.UUID, policy_version: str) -> ConsentRecord:
    """Build the ledger row that records an acceptance."""
    return ConsentRecord(
        user_id=user_id,
        event=ConsentEvent.GRANTED,
        policy_version=policy_version,
        created_at=_utc_now(),
    )


def build_revocation(
    grant: ConsentRecord,
    reason: str | None = None,
) -> ConsentRecord:
    """Build the ledger row that cancels an existing acceptance."""
    return ConsentRecord(
        user_id=grant.user_id,
        event=ConsentEvent.REVOKED,
        policy_version=grant.policy_version,
        reason=reason,
        revoked_record_id=grant.id,
        created_at=_utc_now(),
    )


async def list_consent_records(
    db: AsyncSession, user_id: uuid.UUID
) -> list[ConsentRecord]:
    """Return every ledger row of an account, newest first.

    ``id`` breaks ties so the order is stable even if two rows shared a timestamp.
    """
    result = await db.execute(
        select(ConsentRecord)
        .where(ConsentRecord.user_id == user_id)
        .order_by(ConsentRecord.created_at.desc(), ConsentRecord.id.desc())
    )
    return list(result.scalars().all())


async def get_consent_status(
    db: AsyncSession, user_id: uuid.UUID
) -> ConsentStatus:
    """Read the current consent state out of the ledger.

    The last row decides: a ``granted`` row means consent is standing, a
    ``revoked`` row means it was withdrawn. The grant that a revocation cancels is
    followed through ``revoked_record_id`` so the response can still report when
    and which version were accepted.
    """
    records = await list_consent_records(db, user_id)
    if not records:
        return ConsentStatus(grant=None, revocation=None)

    last = records[0]

    if last.event == ConsentEvent.GRANTED:
        return ConsentStatus(grant=last, revocation=None)

    grant: ConsentRecord | None = None
    if last.revoked_record_id is not None:
        result = await db.execute(
            select(ConsentRecord).where(ConsentRecord.id == last.revoked_record_id)
        )
        grant = result.scalar_one_or_none()

    return ConsentStatus(grant=grant, revocation=last)


def build_consent_state(status_: ConsentStatus, user_id: uuid.UUID) -> ConsentStateRead:
    """Describe the consent state of an account."""
    return ConsentStateRead(
        granted=status_.granted,
        policy_version=status_.grant.policy_version if status_.grant else None,
        granted_at=_as_utc(status_.grant.created_at) if status_.grant else None,
        revoked_at=(
            _as_utc(status_.revocation.created_at) if status_.revocation else None
        ),
        revoked_reason=status_.revocation.reason if status_.revocation else None,
        is_current_version=status_.is_current_version,
        user_id=user_id,
    )


async def read_consent_state(db: AsyncSession, user_id: uuid.UUID) -> ConsentStateRead:
    """Read the consent state of an account."""
    status_ = await get_consent_status(db, user_id)
    return build_consent_state(status_, user_id)


async def read_consent_history(
    db: AsyncSession, user_id: uuid.UUID
) -> ConsentHistoryRead:
    """Return the whole ledger of an account, newest first."""
    records = await list_consent_records(db, user_id)
    return ConsentHistoryRead(
        user_id=user_id,
        current_version=POLICY_VERSION,
        records=[ConsentRecordRead.model_validate(record) for record in records],
    )


async def _lock_account(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Serialize ledger writes of one account with ``SELECT ... FOR UPDATE``.

    Grant and revoke read the last row and then append one. Without a lock, two
    concurrent requests could both read the same state and both append, leaving
    two revocations of one grant (or two identical grants) in the ledger. Locking
    the account row makes the second request wait until the first commits and
    then read the new state. SQLite ignores ``FOR UPDATE``; it already serializes
    writers on its own.
    """
    await db.execute(select(User.id).where(User.id == user_id).with_for_update())


async def grant_consent(
    db: AsyncSession,
    user_id: uuid.UUID,
    consent: ConsentGrantRequest,
) -> ConsentStateRead:
    """Append an acceptance to the ledger of an already registered account.

    Re-granting is how the user accepts conditions published after the original
    registration: nothing is overwritten, the previous acceptance stays in the
    history. Accepting the version that is already standing is refused, since
    there is nothing to record.

    Raises:
        BusinessValidationError: 422 at ``granted`` when consent was not granted.
        HTTPException: 409 when the accepted version is out of date or already standing.
    """
    policy_version = _validate_acceptance(consent)

    await _lock_account(db, user_id)
    current = await get_consent_status(db, user_id)
    if current.granted and current.grant is not None:
        if current.grant.policy_version == policy_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=ALREADY_GRANTED_DETAIL,
            )

    db.add(build_grant(user_id, policy_version))
    record_audit(
        db,
        AuditAction.CONSENT_GRANTED,
        user_id=user_id,
        resource_type="privacy_policy",
        resource_id=policy_version,
    )
    await db.commit()

    return await read_consent_state(db, user_id)


async def revoke_consent(
    db: AsyncSession,
    user_id: uuid.UUID,
    reason: str | None = None,
) -> ConsentRevocationRead:
    """Append a withdrawal to the ledger and explain what it implies.

    Not idempotent: revoking an already revoked consent is refused with 409 and
    nothing is appended, so the ledger keeps a single revocation per grant and the
    original withdrawal date is not lost.

    Raises:
        HTTPException: 404 when the account has no consent on record, 409 when
            the consent is already revoked.
    """
    await _lock_account(db, user_id)
    current = await get_consent_status(db, user_id)

    if current.grant is None and current.revocation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=NO_CONSENT_DETAIL,
        )

    if not current.granted:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=NOTHING_TO_REVOKE_DETAIL,
        )

    revocation = build_revocation(current.grant, reason)
    db.add(revocation)
    # The reason is free text written by the person: it stays in the consent
    # ledger and is not copied to the audit trail.
    record_audit(
        db,
        AuditAction.CONSENT_REVOKED,
        user_id=user_id,
        resource_type="privacy_policy",
        resource_id=revocation.policy_version,
    )
    await db.commit()

    return ConsentRevocationRead(
        message=REVOCATION_MESSAGE,
        revoked_at=_as_utc(revocation.created_at),
        policy_version=revocation.policy_version,
        consequences=list(REVOCATION_CONSEQUENCES),
        available_options=_revocation_options(),
    )
