import re
import unicodedata
import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator

from app.models.summary_share import MAX_VIEWER_NAME_LENGTH
from app.schemas.summary import SummarySnapshot

MIN_VIEWER_NAME_LENGTH = 2


class ShareLinkCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expires_in_hours: Annotated[int, Field(strict=True, ge=1, le=72)]


class ShareLinkRead(BaseModel):
    id: uuid.UUID
    created_at: datetime
    expires_at: datetime
    url: str
    email_available: bool


class ShareToken(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: SecretStr

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: SecretStr) -> SecretStr:
        if re.fullmatch(r"[A-Za-z0-9_-]{43}", value.get_secret_value()) is None:
            raise ValueError("El enlace no es válido.")
        return value


class SharedSummaryOpen(ShareToken):
    """Opening a shared summary (HU27) with the reader's name (HU29)."""

    viewer_name: str = Field(
        title="Nombre de quien consulta",
        description=(
            "Lo escribe quien abre el enlace y lo ve la persona que lo compartió, junto a "
            "la fecha y hora del acceso. No se verifica."
        ),
        # Generous before normalizing; the validator applies the real limits.
        max_length=4 * MAX_VIEWER_NAME_LENGTH,
    )

    @field_validator("viewer_name")
    @classmethod
    def normalize_viewer_name(cls, value: str) -> str:
        if any(unicodedata.category(char) in {"Cc", "Cf"} and not char.isspace() for char in value):
            raise ValueError("El nombre tiene caracteres que no se pueden usar.")
        name = " ".join(value.split())
        if len(name) < MIN_VIEWER_NAME_LENGTH:
            raise ValueError("Escribí tu nombre para ver el resumen.")
        if len(name) > MAX_VIEWER_NAME_LENGTH:
            raise ValueError(f"El nombre puede tener hasta {MAX_VIEWER_NAME_LENGTH} caracteres.")
        return name


class ShareLinkEmail(ShareToken):
    recipient: Annotated[EmailStr, Field(max_length=254)]


class ShareEmailResult(BaseModel):
    sent: bool


class SharedSummaryRead(SummarySnapshot):
    version: int
    generated_at: datetime
    expires_at: datetime
    accessed_at: datetime
