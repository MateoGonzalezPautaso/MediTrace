"""Derechos sobre los datos personales: exportación de una copia (solo de la cuenta
que la pide) y HU31, borrado físico atómico incluidas las referencias de auditoría."""

import logging
import uuid
from collections import defaultdict
from datetime import datetime, time

from fastapi import HTTPException, status
from sqlalchemy import String, cast, delete, func, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased
from starlette.concurrency import run_in_threadpool

from app.api.deps import UNAUTHORIZED_DETAIL
from app.api.errors import CodedHTTPException, validation_error
from app.api.http import SERVER_ERROR_DETAIL
from app.core.database import AccountDataBusyError, hold_exclusive_gate
from app.core.security import verify_password
from app.core.timezone import utc_now
from app.models.audit import AuditAction, AuditEvent
from app.models.caregiver import CaregiverLink
from app.models.consent_record import ConsentRecord
from app.models.dose import Dose
from app.models.medication import Medication
from app.models.refresh_token import RefreshToken
from app.models.reminder import PushSubscription, ReminderPreference
from app.models.stock_alert import StockAlert
from app.models.summary import GeneratedSummary
from app.models.summary_share import SummaryShareLink
from app.models.treatment import Treatment
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.audit import AuditEventRead
from app.schemas.medication import MedicationRead
from app.schemas.user_data import (
    AccountDeletionInfo,
    AccountDeletionRequest,
    AccountDeletionResult,
    DataExportRequest,
    ExportAccount,
    ExportCaregiverInvitation,
    ExportConsentRecord,
    ExportDose,
    ExportPushSubscription,
    ExportReminderSettings,
    ExportStockAlert,
    ExportTreatment,
    UserDataExport,
)
from app.services.audit_service import record_audit
from app.services.export_pdf_service import render_export_pdf
from app.services.reminder_service import email_confirmed

logger = logging.getLogger(__name__)

DELETION_POLICY_VERSION = "1.0"
EXPORT_FORMAT_VERSION = "1.0"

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
        (AuditEvent.resource_type == "summary_share_link")
        & AuditEvent.resource_id.in_(
            select(cast(SummaryShareLink.id, String)).join(GeneratedSummary)
            .where(GeneratedSummary.user_id == user_id)
        ),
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

async def export_user_data(
    db: AsyncSession,
    user: User,
    payload: DataExportRequest,
) -> UserDataExport:
    """Reúne una copia de los datos de la cuenta ``user``, y solo de ella.

    Cada consulta filtra por ``user.id``, que sale del token y nunca del pedido. No
    incluye secretos (contraseña, tokens, claves de notificaciones) ni datos de otras
    personas: los vínculos en los que la cuenta es la cuidadora, y todo lo que cuenta
    la otra parte de un vínculo, quedan afuera. Registra la exportación en la
    auditoría, sin contenido.

    Raises:
        HTTPException: 422 si la contraseña no es la de la cuenta.
    """
    if not verify_password(payload.password, user.hashed_password):
        raise validation_error(("password",), "La contraseña no es correcta.")

    user_id = user.id

    medications = await db.scalars(
        select(Medication).where(Medication.user_id == user_id).order_by(Medication.id)
    )
    treatments = list(
        await db.scalars(
            select(Treatment).where(Treatment.user_id == user_id).order_by(Treatment.id)
        )
    )
    times: dict[int, list[time]] = defaultdict(list)
    schedule_rows = await db.execute(
        select(TreatmentSchedule.treatment_id, TreatmentSchedule.time_of_day)
        .join(Treatment, Treatment.id == TreatmentSchedule.treatment_id)
        .where(Treatment.user_id == user_id)
        .order_by(TreatmentSchedule.treatment_id, TreatmentSchedule.time_of_day)
    )
    for treatment_id, at in schedule_rows:
        times[treatment_id].append(at)
    doses = await db.scalars(
        select(Dose)
        .where(Dose.user_id == user_id)
        .order_by(func.coalesce(Dose.scheduled_at, Dose.occurred_at), Dose.id)
    )
    stock_alerts = await db.scalars(
        select(StockAlert).where(StockAlert.user_id == user_id).order_by(StockAlert.id)
    )
    reminders = await db.get(ReminderPreference, user_id)
    push_subscriptions = await db.scalars(
        select(PushSubscription)
        .where(PushSubscription.user_id == user_id)
        .order_by(PushSubscription.created_at, PushSubscription.id)
    )
    invitations = await db.scalars(
        select(CaregiverLink)
        .where(CaregiverLink.patient_id == user_id)
        .order_by(CaregiverLink.id)
    )
    consents = await db.scalars(
        select(ConsentRecord)
        .where(ConsentRecord.user_id == user_id)
        .order_by(ConsentRecord.created_at)
    )
    activity = await db.scalars(
        select(AuditEvent)
        .where(AuditEvent.user_id == user_id)
        .order_by(AuditEvent.created_at, AuditEvent.id)
    )

    treatment_by_id = {treatment.id: treatment for treatment in treatments}
    export = UserDataExport(
        format_version=EXPORT_FORMAT_VERSION,
        generated_at=utc_now(),
        account=ExportAccount.model_validate(user),
        consent_history=[ExportConsentRecord.model_validate(row) for row in consents],
        medications=[MedicationRead.model_validate(row) for row in medications],
        treatments=[
            ExportTreatment(
                id=treatment.id,
                medication_id=treatment.medication_id,
                quantity=treatment.quantity,
                schedule_type=treatment.schedule_type,
                frequency_hours=treatment.frequency_hours,
                start_date=treatment.start_date,
                end_date=treatment.end_date,
                is_continuous=treatment.is_continuous,
                times=times[treatment.id],
                created_at=treatment.created_at,
            )
            for treatment in treatments
        ],
        doses=[
            ExportDose(
                id=dose.id,
                treatment_id=dose.treatment_id,
                # Una toma sin medicamento propio sigue al tratamiento (ver ``Dose``).
                medication_id=(
                    dose.medication_id
                    if dose.medication_id is not None
                    else treatment_by_id[dose.treatment_id].medication_id
                ),
                quantity=(
                    dose.quantity
                    if dose.quantity is not None
                    else treatment_by_id[dose.treatment_id].quantity
                ),
                status=dose.status,
                scheduled_at=dose.scheduled_at,
                occurred_at=dose.occurred_at,
                registered_at=dose.registered_at,
                postponed_until=dose.postponed_until,
                skip_reason=dose.skip_reason,
                skip_note=dose.skip_note,
                stock_deducted_quantity=dose.stock_deducted_quantity,
            )
            for dose in doses
        ],
        stock_alerts=[ExportStockAlert.model_validate(row) for row in stock_alerts],
        reminder_settings=(
            None
            if reminders is None
            else ExportReminderSettings(
                email_enabled=reminders.email_enabled,
                email=reminders.email,
                email_verified=email_confirmed(reminders),
                updated_at=reminders.updated_at,
            )
        ),
        push_subscriptions=[
            ExportPushSubscription.model_validate(row) for row in push_subscriptions
        ],
        caregiver_invitations=[
            ExportCaregiverInvitation.model_validate(row) for row in invitations
        ],
        activity_log=[AuditEventRead.model_validate(row) for row in activity],
    )
    return export

async def export_user_data_pdf(
    db: AsyncSession,
    user: User,
    payload: DataExportRequest,
) -> tuple[bytes, datetime]:
    """La copia de los datos de la cuenta como PDF accesible, y cuándo se generó.

    La exportación se registra en la auditoría recién cuando el PDF está listo: si
    falla el armado, la persona no ve en su actividad una exportación que no recibió.
    """
    export = await export_user_data(db, user, payload)
    # Armar el PDF usa CPU un buen rato: en un hilo, para no frenar al resto de la API.
    pdf = await run_in_threadpool(render_export_pdf, export)
    record_audit(db, AuditAction.DATA_EXPORTED, user_id=user.id, resource_type="account")
    await db.commit()
    return pdf, export.generated_at
