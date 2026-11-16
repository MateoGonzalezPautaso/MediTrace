import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.privacy import POLICY_VERSION
from app.core.security import BCRYPT_MAX_BYTES
from app.schemas.consent import ConsentGrantRequest

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 72
MAX_FULL_NAME_LENGTH = 120
PASSWORD_TOO_LONG_DETAIL = (
    "La contraseña puede tener hasta 72 caracteres "
    "(algunos símbolos y letras con tilde ocupan más)."
)


def _check_password_bytes(value: str) -> str:
    """Reject passwords that bcrypt would silently truncate.

    bcrypt only reads 72 *bytes*. A character limit is not enough: "ñ" or "€"
    take two or three bytes in UTF-8, so the end of such a password would be
    ignored and any suffix would log in.
    """
    if len(value.encode("utf-8")) > BCRYPT_MAX_BYTES:
        raise ValueError(PASSWORD_TOO_LONG_DETAIL)
    return value


class UserRegisterRequest(BaseModel):
    """Payload required to create a MediTrace account.

    ``consent`` is required: the account is not created without an explicit
    acceptance of the privacy conditions.
    """

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "email": "ana.perez@example.com",
                "full_name": "Ana Pérez",
                "password": "Synthetic#2026",
                "consent": {"granted": True, "policy_version": POLICY_VERSION},
                "timezone": "America/Argentina/Buenos_Aires",
            }
        }
    )

    email: EmailStr = Field(
        title="Correo electrónico",
        description=(
            "Identificador único de la cuenta. Debe ser válido y no estar "
            "registrado previamente."
        ),
        max_length=255,
    )
    full_name: str = Field(
        title="Nombre completo",
        description="Nombre y apellido de la persona usuaria.",
        min_length=2,
        max_length=MAX_FULL_NAME_LENGTH,
    )
    password: str = Field(
        title="Contraseña",
        description=(
            f"Debe tener al menos {MIN_PASSWORD_LENGTH} caracteres y ocupar como "
            f"máximo {BCRYPT_MAX_BYTES} bytes en UTF-8. Se almacena cifrada con bcrypt."
        ),
        min_length=MIN_PASSWORD_LENGTH,
        max_length=MAX_PASSWORD_LENGTH,
    )
    consent: ConsentGrantRequest = Field(
        title="Consentimiento informado",
        description=(
            "Acción explícita de consentimiento. Es obligatoria: sin ella el "
            "registro no se completa."
        ),
    )
    timezone: str | None = Field(
        default=None,
        title="Zona horaria",
        description=(
            "Zona IANA del dispositivo, por ejemplo `America/Argentina/Buenos_Aires`. "
            "Con ella se calculan los horarios de las tomas. Si falta o no se reconoce, "
            "se usa la de Argentina."
        ),
        max_length=100,
    )

    @field_validator("full_name")
    @classmethod
    def full_name_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("El nombre completo no puede estar vacío.")
        return value.strip()

    @field_validator("password")
    @classmethod
    def password_must_fit_bcrypt(cls, value: str) -> str:
        return _check_password_bytes(value)


class UserLoginRequest(BaseModel):
    """Credentials required to start a session."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "email": "ana.perez@example.com",
                "password": "Synthetic#2026",
            }
        }
    )

    email: EmailStr = Field(
        title="Correo electrónico",
        description="Correo con el que se registró la cuenta.",
        max_length=255,
    )
    password: str = Field(
        title="Contraseña",
        description="Se compara con el hash almacenado. Nunca se registra en logs.",
        min_length=1,
        max_length=MAX_PASSWORD_LENGTH,
    )

    @field_validator("password")
    @classmethod
    def password_must_fit_bcrypt(cls, value: str) -> str:
        return _check_password_bytes(value)


# Same names as app.models.user.AVATAR_COLORS (a test checks they match).
AvatarColor = Literal["teal", "blue", "green", "amber", "rose", "violet"]


class UserRead(BaseModel):
    """Public representation of a user. Never exposes the password hash."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    is_active: bool
    timezone: str
    created_at: datetime
    avatar_color: AvatarColor | None = None


class TokenResponse(BaseModel):
    """Short lived access token. The refresh token travels in an httpOnly cookie."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "token_type": "bearer",
                "expires_in": 900,
            }
        }
    )

    access_token: str
    token_type: str = "bearer"
    expires_in: int


class AuthResponse(BaseModel):
    """Authenticated user plus its access token."""

    user: UserRead
    token: TokenResponse


class LogoutResponse(BaseModel):
    """Confirmation that the session tokens were revoked."""

    message: str = "Sesión cerrada correctamente."


class UserUpdateRequest(BaseModel):
    """Account data the person can change from «Mi perfil». Only the fields sent change."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"example": {"full_name": "Ana Pérez", "avatar_color": "violet"}},
    )

    full_name: str | None = Field(
        default=None,
        title="Nombre completo",
        description="Nombre y apellido. Si no se manda, no cambia.",
        min_length=2,
        max_length=MAX_FULL_NAME_LENGTH,
    )
    avatar_color: AvatarColor | None = Field(
        default=None,
        title="Color del avatar",
        description="Color de fondo de las iniciales. `null` vuelve al color de siempre.",
    )

    @field_validator("full_name")
    @classmethod
    def full_name_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("El nombre completo no puede estar vacío.")
        if not value.strip():
            raise ValueError("El nombre completo no puede estar vacío.")
        return value.strip()

    @model_validator(mode="after")
    def something_must_change(self) -> "UserUpdateRequest":
        if not self.model_fields_set:
            raise ValueError("Indicá al menos un dato para cambiar.")
        return self


class PasswordChangeRequest(BaseModel):
    """The current password and the new one. Neither is ever logged nor echoed."""

    current_password: str = Field(
        title="Contraseña actual",
        min_length=1,
        max_length=MAX_PASSWORD_LENGTH,
    )
    new_password: str = Field(
        title="Contraseña nueva",
        description=(
            f"Debe tener al menos {MIN_PASSWORD_LENGTH} caracteres y ocupar como "
            f"máximo {BCRYPT_MAX_BYTES} bytes en UTF-8."
        ),
        min_length=MIN_PASSWORD_LENGTH,
        max_length=MAX_PASSWORD_LENGTH,
    )

    @field_validator("current_password", "new_password")
    @classmethod
    def password_must_fit_bcrypt(cls, value: str) -> str:
        return _check_password_bytes(value)


class PasswordChangeResponse(BaseModel):
    """The password changed; the other sessions of the account were closed."""

    message: str = "Cambiaste tu contraseña."
    closed_sessions: int = Field(description="Sesiones de otros dispositivos que se cerraron.")


class SessionsSummary(BaseModel):
    """Open sessions of the account besides the one making the request."""

    other_sessions: int = Field(
        description="Sesiones abiertas en otros dispositivos o navegadores."
    )


class OtherSessionsClosedResponse(BaseModel):
    message: str = "Cerramos las otras sesiones."
    closed_sessions: int
