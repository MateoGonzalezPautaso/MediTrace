from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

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
