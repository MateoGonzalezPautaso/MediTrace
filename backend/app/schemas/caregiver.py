from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.caregiver import MAX_EMAIL_LENGTH, CaregiverLinkStatus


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


class CaregiverRead(BaseModel):
    """One person invited by the account: «Mis cuidadores»."""

    id: int
    status: CaregiverLinkStatus = Field(
        description="`pending` (falta que acepte), `accepted` o `declined` (no aceptó)."
    )
    email: str = Field(description="Correo al que se envió la invitación.")
    full_name: str | None = Field(
        default=None, description="Nombre de la cuenta que aceptó. Vacío hasta que acepta."
    )
    invited_at: datetime
    responded_at: datetime | None = None


class CaregiverInvitationRead(CaregiverRead):
    """The invitation just sent."""

    email_sent: bool = Field(
        description=(
            "Si salió el correo con la invitación. Es `false` cuando el servidor no "
            "tiene configurado el envío de correos o falló: la persona igual ve la "
            "invitación si entra a MediTrace con ese correo."
        )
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
