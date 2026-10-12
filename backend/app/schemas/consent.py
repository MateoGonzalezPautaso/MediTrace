import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class ConsentGrantRequest(BaseModel):
    """Explicit acceptance sent with the registration.

    The client states which version it accepted; the date and the final check are
    the server's job. ``granted`` has no default on purpose: leaving the checkbox
    out must not look the same as ticking it.
    """

    model_config = ConfigDict(
        json_schema_extra={"example": {"granted": True, "policy_version": "1.0"}}
    )

    granted: bool = Field(
        title="Consentimiento otorgado",
        description=(
            "Debe ser true. El registro no se completa sin una acción explícita "
            "de consentimiento."
        ),
    )
    policy_version: str = Field(
        title="Versión de las condiciones aceptadas",
        description="Versión de las condiciones de privacidad que la persona leyó.",
        min_length=1,
        max_length=32,
    )


class DataCategoryRead(BaseModel):
    """A group of data the app processes, with the purpose of the processing."""

    category: str = Field(examples=["Datos de salud"])
    purpose: str
    required: bool = Field(
        description="Si es obligatoria para usar MediTrace o depende de la persona."
    )


class ConsentOptionRead(BaseModel):
    """Something the user can still do after withdrawing consent."""

    code: str
    label: str
    description: str
    available: bool = Field(
        description="False cuando la opción todavía no está implementada."
    )


class PrivacyNoticeRead(BaseModel):
    """What is disclosed before registering, per the acceptance criterion.

    It also says what a revocation implies, so the person can read the
    consequences before confirming it and not only afterwards (HU03).
    """

    policy_version: str
    effective_from: date
    summary: str
    data_categories: list[DataCategoryRead]
    revocation_consequences: list[str] = Field(
        description="Qué pasa con los datos si se revoca el consentimiento."
    )
    revocation_options: list[ConsentOptionRead] = Field(
        description="Qué puede hacer la persona después de revocar el consentimiento."
    )


class ConsentStateRead(BaseModel):
    """Current consent state of the authenticated account."""

    granted: bool = Field(description="Si el consentimiento está vigente.")
    policy_version: str | None = Field(
        description="Versión aceptada en el momento del consentimiento."
    )
    granted_at: datetime | None = Field(
        description="Fecha y hora del consentimiento, fijadas por el servidor."
    )
    revoked_at: datetime | None = None
    revoked_reason: str | None = None
    is_current_version: bool = Field(
        description=(
            "False cuando las condiciones se actualizaron después del consentimiento "
            "y hay que volver a aceptarlas."
        )
    )
    user_id: uuid.UUID


class ConsentRevocationRequest(BaseModel):
    """Optional reason the user gives when withdrawing consent."""

    reason: str | None = Field(
        title="Motivo de la revocación",
        description="Opcional. Se guarda junto con la fecha de revocación.",
        max_length=255,
        default=None,
    )


class ConsentRecordRead(BaseModel):
    """A single row of the consent ledger."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event: str = Field(description="granted o revoked.")
    policy_version: str
    reason: str | None = None
    revoked_record_id: uuid.UUID | None = Field(
        default=None,
        description="En una revocación, el otorgamiento que deja sin efecto.",
    )
    created_at: datetime


class ConsentHistoryRead(BaseModel):
    """Full sequence of consent decisions, newest first."""

    user_id: uuid.UUID
    current_version: str
    records: list[ConsentRecordRead]


class ConsentRevocationRead(BaseModel):
    """Confirmation of the withdrawal, with its consequences and the options left."""

    message: str
    revoked_at: datetime
    policy_version: str
    consequences: list[str] = Field(
        description="Qué pasa con los datos después de revocar el consentimiento."
    )
    available_options: list[ConsentOptionRead]
