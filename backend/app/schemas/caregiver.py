from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Literal, Self

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool

from app.models.caregiver import MAX_EMAIL_LENGTH, CaregiverLinkStatus, CaregiverPermission
from app.models.dose import DoseStatus

if TYPE_CHECKING:
    from app.models.caregiver import CaregiverLink


class CaregiverPermissions(BaseModel):
    """What a caregiver can see of the patient (HU22). Everything starts unshared."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "active_treatments": True,
                "upcoming_doses": True,
                "skipped_doses": False,
                "stock": False,
                "dose_alerts": True,
            }
        },
    )

    active_treatments: StrictBool = Field(
        default=False,
        title="Tratamientos activos",
        description="Medicamento, cantidad, frecuencia, horarios y fechas de cada uno.",
    )
    upcoming_doses: StrictBool = Field(
        default=False,
        title="Próximas tomas",
        description="Las tomas pendientes de los próximos 7 días.",
    )
    skipped_doses: StrictBool = Field(
        default=False,
        title="Tomas omitidas",
        description=(
            "Las tomas registradas como omitidas en los últimos 30 días, con el motivo "
            "elegido. El texto libre del motivo «Otro» no se comparte."
        ),
    )
    stock: StrictBool = Field(
        default=False,
        title="Stock",
        description=(
            "Cuántas unidades le quedan de cada medicamento de su catálogo, según el stock "
            "que registra (HU18)."
        ),
    )
    dose_alerts: StrictBool = Field(
        default=False,
        title="Alertas de tomas sin registrar",
        description=(
            "Un aviso al cuidador cuando una toma sigue sin registrar un tiempo después "
            "de su horario (HU24), por las notificaciones y el correo que el cuidador "
            "tenga activados. Nombra el medicamento y la hora de la toma."
        ),
    )

    @classmethod
    def of(cls, link: "CaregiverLink") -> Self:
        return cls(
            **{permission.value: link.shares(permission) for permission in CaregiverPermission}
        )


class CaregiverInvitationCreate(BaseModel):
    """Who to invite as caregiver (HU21)."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"example": {"email": "cuidador.demo@example.com"}},
    )

    email: EmailStr = Field(
        title="Correo de la persona invitada",
        description=(
            "Si ya tiene cuenta en MediTrace, ve la invitación al entrar. Si no, "
            "recibe un correo para crear la cuenta con este mismo correo y aceptarla."
        ),
        max_length=MAX_EMAIL_LENGTH,
    )
    permissions: CaregiverPermissions = Field(
        default_factory=CaregiverPermissions,
        description=(
            "Qué va a poder ver cuando acepte. Lo que no se envía queda sin compartir; "
            "se puede cambiar después."
        ),
    )


class CaregiverRead(BaseModel):
    """One person invited by the account: «Mis cuidadores»."""

    id: int
    status: CaregiverLinkStatus = Field(
        description="`pending`, `accepted`, `declined` o `revoked` (acceso revocado)."
    )
    email: str = Field(description="Correo al que se envió la invitación.")
    full_name: str | None = Field(
        default=None, description="Nombre de la cuenta que aceptó. Vacío hasta que acepta."
    )
    invited_at: datetime
    responded_at: datetime | None = None
    revoked_at: datetime | None = Field(default=None, description="Cuándo se revocó el acceso.")
    permissions: CaregiverPermissions = Field(description="Qué puede ver (HU22).")


class CaregiverInvitationRead(CaregiverRead):
    """The invitation just sent."""

    email_sent: bool = Field(
        description=(
            "Si salió el correo con la invitación. Es `false` cuando el servidor no "
            "tiene configurado el envío de correos o falló: en ese caso hay que pasarle "
            "a la persona `invitation_link`."
        )
    )
    invitation_link: str = Field(
        description=(
            "El enlace de la invitación, el mismo del correo. Lleva el código que se "
            "pide para aceptarla, así que es personal. Solo se devuelve acá: si se "
            "pierde, se cancela la invitación y se invita de nuevo."
        )
    )


MAX_INVITATION_CODE_LENGTH = 128


class CaregiverInvitationAccept(BaseModel):
    """The code of the invitation link: it proves the link reached whoever accepts."""

    model_config = ConfigDict(extra="forbid")

    code: str = Field(
        min_length=1,
        max_length=MAX_INVITATION_CODE_LENGTH,
        title="Código de la invitación",
        description="El valor de `codigo` en el enlace de la invitación.",
    )


class CaredPersonRead(BaseModel):
    """A person who invited the account to be their caregiver: «Personas que cuido»."""

    id: int
    status: CaregiverLinkStatus = Field(
        description="`pending` (la invitación espera tu respuesta) o `accepted`."
    )
    full_name: str = Field(description="Nombre de quien te invitó.")
    email: str = Field(description="Correo de la cuenta de quien te invitó.")
    invited_at: datetime
    responded_at: datetime | None = None
    permissions: CaregiverPermissions = Field(
        description="Qué te comparte, o qué te va a compartir si aceptás (HU22)."
    )


class SharedTreatment(BaseModel):
    """An active treatment as a caregiver sees it: no ids of the patient's rows."""

    medication_name: str
    presentation: str
    quantity: Decimal
    schedule_type: Literal["fixed", "as_needed"]
    frequency_hours: int | None
    times: list[str] = Field(description="Horarios en HH:MM, en la zona horaria de la persona.")
    start_date: date
    end_date: date | None
    is_continuous: bool


class SharedDose(BaseModel):
    """A dose as a caregiver sees it."""

    scheduled_at: datetime
    local_date: date = Field(description="Día de la toma en la zona horaria de la persona.")
    local_time: str = Field(description="Horario en HH:MM, en la zona horaria de la persona.")
    medication_name: str
    presentation: str
    quantity: Decimal
    status: DoseStatus
    status_label: str
    remind_at: datetime | None = Field(
        default=None, description="Si está pospuesta, cuándo se le vuelve a recordar."
    )
    skip_reason_label: str | None = Field(
        default=None,
        description="Motivo de una omisión, si la persona lo eligió. Nunca el texto libre.",
    )


class CaregiverAlertRead(BaseModel):
    """An alert sent to the caregiver about a dose that stayed unregistered (HU24).

    The status is the current one, not the one at the time of the alert: if the
    person registered the dose afterwards, it says so.
    """

    id: int
    alerted_at: datetime = Field(description="Cuándo se envió la alerta.")
    scheduled_at: datetime
    local_date: date = Field(description="Día de la toma en la zona horaria de la persona.")
    local_time: str = Field(description="Horario en HH:MM, en la zona horaria de la persona.")
    postponed_to: str | None = Field(
        default=None,
        description="Si la había pospuesto, la hora (HH:MM) a la que la pospuso.",
    )
    medication_name: str
    presentation: str
    quantity: Decimal
    status: DoseStatus = Field(description="Estado actual de la toma.")
    status_label: str
    registered_at: datetime | None = Field(
        default=None, description="Cuándo la persona registró la toma, si ya lo hizo."
    )
    last_sync_at: datetime | None = Field(
        default=None,
        description=(
            "Última vez que el MediTrace de la persona se conectó antes de la alerta. "
            "Vacío si no hay registro de los últimos días."
        ),
    )


class SharedStock(BaseModel):
    """The stock of one medication as a caregiver sees it: no ids of the patient's rows."""

    medication_name: str
    presentation: str
    stock_quantity: Decimal | None = Field(
        description="Unidades disponibles. `null` si la persona todavía no indicó el stock."
    )
    stock_updated_at: datetime | None = Field(
        description="Cuándo la persona indicó o modificó el stock, en UTC."
    )


class CaredPersonOverview(BaseModel):
    """What a caregiver can see of a person they care for (HU22).

    A section is ``null`` when the person does not share it: the server does not
    even read it. Everything is ``null`` while ``sharing_paused`` is true.
    """

    id: int
    full_name: str
    email: str
    permissions: CaregiverPermissions
    timezone: str = Field(description="Zona horaria de la persona, para leer días y horarios.")
    today: date = Field(description="Hoy en la zona horaria de la persona.")
    sharing_paused: bool = Field(
        description=(
            "La persona no tiene aceptadas las condiciones de privacidad vigentes, así "
            "que por ahora no se comparte nada aunque tenga categorías elegidas."
        )
    )
    active_treatments: list[SharedTreatment] | None = None
    upcoming_doses: list[SharedDose] | None = Field(
        default=None, description="Pendientes de los próximos 7 días, la más cercana primero."
    )
    skipped_doses: list[SharedDose] | None = Field(
        default=None, description="Omitidas en los últimos 30 días, la más reciente primero."
    )
    stock: list[SharedStock] | None = Field(
        default=None, description="Stock de cada medicamento del catálogo, por nombre."
    )
    dose_alerts: list[CaregiverAlertRead] | None = Field(
        default=None,
        description=(
            "Alertas de tomas sin registrar de los últimos 7 días, la más reciente primero."
        ),
    )
