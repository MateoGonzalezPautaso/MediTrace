"""HU31: atomic physical deletion, including identifiable audit references."""

import logging
import uuid

from fastapi import HTTPException, status
from sqlalchemy import String, cast, delete, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.api.deps import UNAUTHORIZED_DETAIL
from app.api.errors import CodedHTTPException, validation_error
from app.api.http import SERVER_ERROR_DETAIL
from app.core.database import AccountDataBusyError, hold_exclusive_gate
from app.core.security import verify_password
from app.core.timezone import utc_now
from app.models.audit import AuditEvent
from app.models.caregiver import CaregiverLink
from app.models.consent_record import ConsentRecord
from app.models.dose import Dose
from app.models.medication import Medication
from app.models.refresh_token import RefreshToken
from app.models.reminder import PushSubscription, ReminderPreference
from app.models.summary import GeneratedSummary
from app.models.treatment import Treatment
from app.models.user import User
from app.schemas.user_data import AccountDeletionInfo, AccountDeletionRequest, AccountDeletionResult

logger = logging.getLogger(__name__)

DELETION_POLICY_VERSION = "1.0"
BUSY_CODE = "account_deletion_busy"
BUSY_DETAIL = "Ahora hay otras operaciones en curso. Probá de nuevo en un momento."
DELETION_CONSEQUENCES = (
    "La eliminación es definitiva: no vas a poder recuperar tu cuenta ni sus registros.",
    "Borramos tus datos de cuenta, medicamentos, tratamientos, horarios, tomas, stock y "
    "resúmenes generados, incluidos los registros que ya habías eliminado del catálogo.",
    "Borramos tus consentimientos, sesiones y rastros identificables de auditoría, "
    "y cerramos el acceso en todos tus dispositivos.",
    "Se eliminan tus vínculos e invitaciones de cuidadores y dejan de enviarse nuevos "
    "recordatorios y alertas. Las otras personas conservan sus propias cuentas y datos.",
    "No podemos retirar correos o notificaciones que ya se entregaron a sus proveedores.",
)


def deletion_info() -> AccountDeletionInfo:
    return AccountDeletionInfo(
        policy_version=DELETION_POLICY_VERSION,
        consequences=list(DELETION_CONSEQUENCES),
    )


async def delete_account(
    db: AsyncSession,
    user: User,
    payload: AccountDeletionRequest,
) -> AccountDeletionResult:
    """Check the request and the password, then erase the account under the gate.

    The exclusive account-data gate is taken only after the checks, so a wrong
    password or an outdated confirmation never makes anyone wait. Once taken, it
    lasts until the request finishes.

    No per-medication delete service: those intentionally retain health history.
    Delete dependents before medications to satisfy the composite RESTRICT FKs.
    Cross-account events referring to the removed links are erased as well; other
    accounts' unrelated events and all shared catalog rows remain untouched.
    """
    if not payload.confirmed:
        raise validation_error(
            ("confirmed",),
            "Confirmá que querés eliminar tu cuenta y sus datos.",
        )
    if payload.policy_version != DELETION_POLICY_VERSION:
        raise CodedHTTPException(
            409,
            "Las consecuencias cambiaron. Volvé a leerlas antes de confirmar.",
            "deletion_policy_changed",
        )
    if not verify_password(payload.password, user.hashed_password):
        raise validation_error(("password",), "La contraseña no es correcta.")

    user_id, email = user.id, user.email.lower()
    try:
        await hold_exclusive_gate(db)
    except AccountDataBusyError:
        raise CodedHTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, BUSY_DETAIL, BUSY_CODE
        ) from None
    # Another deletion of the same account may have finished while this one waited.
    if await db.scalar(select(User.id).where(User.id == user_id)) is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            UNAUTHORIZED_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        )
    await _erase(db, user_id, email)
    return AccountDeletionResult(completed_at=utc_now())


async def _erase(db: AsyncSession, user_id: uuid.UUID, email: str) -> None:
    """Delete everything of the account in one transaction. Caller holds the gate."""
    links = select(CaregiverLink.id).where(
        or_(
            CaregiverLink.patient_id == user_id,
            CaregiverLink.caregiver_id == user_id,
            CaregiverLink.invited_email == email,
        )
    )
    # Include references to previously cancelled links/deleted resources: their
    # peer-side audit rows may outlive the resource itself. Policy versions are
    # global identifiers and must never erase other accounts' consent events.
    owned_audit = aliased(AuditEvent)
    audit_scope = or_(
        AuditEvent.user_id == user_id,
        tuple_(AuditEvent.resource_type, AuditEvent.resource_id).in_(
            select(owned_audit.resource_type, owned_audit.resource_id).where(
                owned_audit.user_id == user_id,
                owned_audit.resource_type != "privacy_policy",
                owned_audit.resource_id.is_not(None),
            )
        ),
        (AuditEvent.resource_type == "caregiver_link")
        & AuditEvent.resource_id.in_(
            select(cast(CaregiverLink.id, String)).where(CaregiverLink.id.in_(links))
        ),
        (AuditEvent.resource_type.in_(("account", "user")))
        & (AuditEvent.resource_id == str(user_id)),
    )
    for model, resource_type in (
        (Medication, "medication"),
        (Treatment, "treatment"),
        (Dose, "dose"),
        (GeneratedSummary, "summary"),
        (PushSubscription, "push_subscription"),
    ):
        audit_scope = or_(
            audit_scope,
            (
                (AuditEvent.resource_type == resource_type)
                & AuditEvent.resource_id.in_(
                    select(cast(model.id, String)).where(model.user_id == user_id)
                )
            ),
        )
    try:
        # HU31 deliberately does not insert a persistent, identifiable deletion event.
        await db.execute(delete(AuditEvent).where(audit_scope))
        await db.execute(delete(CaregiverLink).where(CaregiverLink.id.in_(links)))
        await db.execute(delete(Dose).where(Dose.user_id == user_id))
        await db.execute(delete(Treatment).where(Treatment.user_id == user_id))
        await db.execute(delete(Medication).where(Medication.user_id == user_id))
        await db.execute(delete(GeneratedSummary).where(GeneratedSummary.user_id == user_id))
        for model in (ReminderPreference, PushSubscription, ConsentRecord, RefreshToken):
            await db.execute(delete(model).where(model.user_id == user_id))
        await db.execute(delete(User).where(User.id == user_id))
        await db.commit()
    except Exception:
        await db.rollback()
        # SQL/driver tracebacks can carry personal identifiers or bound values.
        logger.error("Account deletion failed; the transaction was rolled back.")
        raise HTTPException(500, SERVER_ERROR_DETAIL) from None
    except BaseException:
        await db.rollback()
        raise
