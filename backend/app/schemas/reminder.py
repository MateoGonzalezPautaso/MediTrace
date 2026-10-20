import datetime as dt
from decimal import Decimal
from typing import Annotated, Self

from pydantic import BaseModel, EmailStr, Field, StringConstraints, model_validator

from app.models.reminder import MAX_PUSH_KEY_LENGTH
from app.schemas.validation import field_error

PushKey = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_PUSH_KEY_LENGTH)
]
# Push services answer on https; their URLs fit well under this.
PushEndpoint = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2048)
]


class ReminderChannelsRead(BaseModel):
    """What this server can send. Without configuration a channel is not offered."""

    push_available: bool = Field(
        description="El servidor puede enviar notificaciones del navegador (Web Push)."
    )
    push_public_key: str | None = Field(
        default=None,
        description="Clave pública VAPID para suscribir el navegador; `null` sin Web Push.",
    )
    email_available: bool = Field(description="El servidor puede enviar correos.")


class ReminderSettingsRead(BaseModel):
    """The reminder settings of the account."""

    email_enabled: bool = Field(description="Recibir también los recordatorios por correo.")
    email: str = Field(
        description=(
            "Correo para los recordatorios. Si nunca se guardó, el de la cuenta."
        ),
        examples=["ana.perez@example.com"],
    )
    push_subscriptions: int = Field(
        description="Navegadores con las notificaciones activadas para esta cuenta."
    )
    channels: ReminderChannelsRead


class ReminderSettingsUpdate(BaseModel):
    email_enabled: bool
    email: EmailStr | None = Field(
        default=None, description="Obligatorio para activar el correo.", max_length=255
    )

    @model_validator(mode="after")
    def validate_email_when_enabled(self) -> Self:
        if self.email_enabled and self.email is None:
            raise field_error(
                type(self).__name__,
                "email",
                "Ingresá el correo donde querés recibir los recordatorios.",
            )
        return self


class PushSubscriptionKeys(BaseModel):
    p256dh: PushKey
    auth: PushKey


class PushSubscriptionCreate(BaseModel):
    """The subscription the browser returns from ``PushManager.subscribe``."""

    endpoint: PushEndpoint
    keys: PushSubscriptionKeys

    @model_validator(mode="after")
    def validate_endpoint(self) -> Self:
        if not self.endpoint.startswith("https://"):
            raise field_error(
                type(self).__name__, "endpoint", "La suscripción del navegador no es válida."
            )
        return self


class PushSubscriptionDelete(BaseModel):
    endpoint: PushEndpoint


class ReminderTestRead(BaseModel):
    """Which channels accepted a test reminder."""

    push_delivered: int = Field(description="Navegadores que aceptaron la notificación.")
    email_delivered: bool = Field(description="El servidor de correo aceptó el mensaje.")


class NextReminderDose(BaseModel):
    id: int
    scheduled_at: dt.datetime = Field(description="Instante de la toma, en UTC.")
    local_time: str = Field(description="Horario de la toma en la zona de la cuenta (HH:MM).")
    remind_at: dt.datetime = Field(
        description="Cuándo sale el recordatorio, en UTC: el horario o la hora a la que se pospuso."
    )
    remind_time: str = Field(description="`remind_at` en la zona de la cuenta (HH:MM).")
    postponed: bool = Field(description="La persona pospuso la toma (HU13).")
    medication_name: str
    presentation: str
    quantity: Decimal


class NextReminderRead(BaseModel):
    """The next dose that will be reminded, if there is one in the coming days."""

    dose: NextReminderDose | None = Field(
        default=None,
        description="Toma del próximo recordatorio, sin registrar o pospuesta; `null` si no hay.",
    )
    date: dt.date | None = Field(
        default=None, description="Día del recordatorio en el calendario de la cuenta."
    )
    push_subscriptions: int
    email_enabled: bool
