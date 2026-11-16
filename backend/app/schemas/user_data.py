from datetime import date, datetime, time
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

from app.schemas.audit import AuditEventRead
from app.schemas.medication import MedicationRead
from app.schemas.user import MAX_PASSWORD_LENGTH, _check_password_bytes


class AccountDeletionInfo(BaseModel):
    policy_version: str
    consequences: list[str]


class AccountDeletionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmed: StrictBool
    policy_version: str = Field(min_length=1, max_length=32)
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH, repr=False)

    @field_validator("password")
    @classmethod
    def password_must_fit_bcrypt(cls, value: str) -> str:
        return _check_password_bytes(value)


class AccountDeletionResult(BaseModel):
    message: str = "Eliminamos tu cuenta y los datos asociados. La acción es irreversible."
    completed_at: datetime


class DataExportRequest(BaseModel):
    """Volver a ingresar la contraseña protege los datos de salud si alguien usa una
    sesión abierta que no es suya."""

    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH, repr=False)

    @field_validator("password")
    @classmethod
    def password_must_fit_bcrypt(cls, value: str) -> str:
        return _check_password_bytes(value)


class _ExportItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ExportAccount(_ExportItem):
    email: str
    full_name: str
    timezone: str
    avatar_color: str | None
    created_at: datetime


class ExportConsentRecord(_ExportItem):
    event: str
    policy_version: str
    reason: str | None
    created_at: datetime


class ExportTreatment(_ExportItem):
    id: int
    medication_id: int
    quantity: Decimal
    schedule_type: str
    frequency_hours: int | None
    start_date: date
    end_date: date | None
    is_continuous: bool
    times: list[time]
    created_at: datetime


class ExportDose(_ExportItem):
    id: int
    treatment_id: int
    # Los de la toma si quedaron fijados; si no, los del tratamiento.
    medication_id: int
    quantity: Decimal
    status: str
    scheduled_at: datetime | None
    occurred_at: datetime | None
    registered_at: datetime | None
    postponed_until: datetime | None
    skip_reason: str | None
    skip_note: str | None
    stock_deducted_quantity: Decimal


class ExportStockAlert(_ExportItem):
    medication_id: int
    remaining_doses: int
    threshold_doses: int
    created_at: datetime
    resolved_at: datetime | None
    sent_at: datetime | None


class ExportReminderSettings(_ExportItem):
    email_enabled: bool
    email: str | None
    email_verified: bool
    updated_at: datetime


class ExportPushSubscription(_ExportItem):
    """Solo cuándo se activaron: el identificador del navegador y las claves son
    credenciales, no datos que la persona necesite conservar."""

    created_at: datetime


class ExportCaregiverInvitation(_ExportItem):
    """Cuidadores que la persona invitó. Solo lo que ella misma indicó: nunca el
    nombre, el identificador ni los datos de la cuenta de la otra persona."""

    invited_email: str
    status: str
    invited_at: datetime
    responded_at: datetime | None
    revoked_at: datetime | None
    share_active_treatments: bool
    share_upcoming_doses: bool
    share_skipped_doses: bool
    share_stock: bool
    share_dose_alerts: bool


class UserDataExport(BaseModel):
    """Contenido del archivo que descarga la persona. Todo pertenece a su cuenta."""

    format_version: str
    generated_at: datetime
    account: ExportAccount
    consent_history: list[ExportConsentRecord]
    medications: list[MedicationRead]
    treatments: list[ExportTreatment]
    doses: list[ExportDose]
    stock_alerts: list[ExportStockAlert]
    reminder_settings: ExportReminderSettings | None
    push_subscriptions: list[ExportPushSubscription]
    caregiver_invitations: list[ExportCaregiverInvitation]
    activity_log: list[AuditEventRead]
