import re
import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator

from app.schemas.summary import SummarySnapshot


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


class ShareLinkEmail(ShareToken):
    recipient: Annotated[EmailStr, Field(max_length=254)]


class ShareEmailResult(BaseModel):
    sent: bool


class SharedSummaryRead(SummarySnapshot):
    version: int
    generated_at: datetime
    expires_at: datetime
    accessed_at: datetime
