import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, computed_field

from app.models.audit import AuditAction

# Spanish labels for the account activity. Every action needs one: a test checks it.
ACTION_LABELS: dict[AuditAction, str] = {
    AuditAction.ACCOUNT_REGISTERED: "Creación de la cuenta",
    AuditAction.LOGIN: "Inicio de sesión",
    AuditAction.LOGOUT: "Cierre de sesión",
    AuditAction.SESSION_REUSE_DETECTED: "Sesión cerrada por un uso sospechoso",
    AuditAction.ACCOUNT_UPDATED: "Cambio de los datos de la cuenta",
    AuditAction.PASSWORD_CHANGED: "Cambio de contraseña",
    AuditAction.OTHER_SESSIONS_CLOSED: "Cierre de las sesiones de otros dispositivos",
    AuditAction.CONSENT_GRANTED: "Aceptación de las condiciones de privacidad",
    AuditAction.CONSENT_REVOKED: "Revocación del consentimiento",
    AuditAction.MEDICATION_CREATED: "Alta de un medicamento",
    AuditAction.MEDICATION_UPDATED: "Edición de un medicamento",
    AuditAction.MEDICATION_STOCK_UPDATED: "Actualización del stock de un medicamento",
    AuditAction.MEDICATION_STOCK_ADJUSTED: "Actualización del stock por un registro de toma",
    AuditAction.MEDICATION_DELETED: "Eliminación de un medicamento",
    AuditAction.TREATMENT_CREATED: "Alta de un tratamiento",
    AuditAction.TREATMENT_UPDATED: "Modificación de un tratamiento",
    AuditAction.SCHEDULE_UPDATED: "Cambio de horarios de un tratamiento",
    AuditAction.DOSE_TAKEN: "Registro de una toma realizada",
    AuditAction.DOSE_AS_NEEDED: "Registro de una toma según necesidad",
    AuditAction.DOSE_SKIPPED: "Registro de una toma omitida",
    AuditAction.DOSE_POSTPONED: "Toma pospuesta",
    AuditAction.REMINDER_SETTINGS_UPDATED: "Cambio de los ajustes de recordatorios",
    AuditAction.REMINDER_EMAIL_CONFIRMATION_SENT: "Envío del enlace para confirmar el correo",
    AuditAction.REMINDER_EMAIL_CONFIRMED: "Confirmación del correo de los recordatorios",
    AuditAction.PUSH_SUBSCRIPTION_ADDED: "Activación de notificaciones en un navegador",
    AuditAction.PUSH_SUBSCRIPTION_REMOVED: "Desactivación de notificaciones en un navegador",
    AuditAction.CAREGIVER_INVITED: "Invitación a un cuidador",
    AuditAction.CAREGIVER_INVITATION_CANCELLED: "Cancelación de una invitación a un cuidador",
    AuditAction.CAREGIVER_INVITATION_ACCEPTED: "Aceptación de una invitación para ser cuidador",
    AuditAction.CAREGIVER_INVITATION_DECLINED: "Rechazo de una invitación para ser cuidador",
    AuditAction.CAREGIVER_ADDED: "Un cuidador aceptó tu invitación",
    AuditAction.CAREGIVER_PERMISSIONS_UPDATED: "Cambio de lo que puede ver un cuidador",
    AuditAction.CAREGIVER_ACCESS_REVOKED: "Revocación del acceso de un cuidador",
    AuditAction.CAREGIVER_DATA_VIEWED: "Un cuidador consultó tu información",
    AuditAction.CAREGIVER_ALERT_SENT: "Se avisó a un cuidador de una toma sin registrar",
    AuditAction.SUMMARY_GENERATED: "Generación de un resumen",
    AuditAction.SUMMARY_LINK_CREATED: "Creación de un enlace temporal de resumen",
    AuditAction.SUMMARY_LINK_EMAILED: "Envío de un enlace temporal de resumen",
    AuditAction.SUMMARY_LINK_REVOKED: "Revocación de un enlace temporal de resumen",
    AuditAction.DATA_EXPORTED: "Exportación de tus datos",
}


class AuditEventRead(BaseModel):
    """One entry of the activity of the account."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    action: AuditAction
    outcome: str = Field(description="`success` o `failure`.", examples=["success"])
    reason: str | None = Field(
        default=None,
        description="Código del motivo de una falla, por ejemplo `invalid_credentials`.",
    )
    resource_type: str | None = Field(default=None, examples=["medication"])
    resource_id: str | None = Field(default=None, examples=["12"])
    created_at: datetime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def action_label(self) -> str:
        """Texto de la acción para mostrar en la interfaz."""
        return ACTION_LABELS[self.action]
