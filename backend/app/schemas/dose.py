from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator

from app.models.dose import MAX_SKIP_NOTE_LENGTH, DoseStatus, SkipReason
from app.schemas.medication import MedicationRead
from app.schemas.validation import field_error

# Text ready to show: a status never depends on color alone (WCAG 1.4.1).
STATUS_LABELS: dict[DoseStatus, str] = {
    DoseStatus.NOT_REGISTERED: "No registrada",
    DoseStatus.TAKEN: "Realizada",
    DoseStatus.POSTPONED: "Pospuesta",
    DoseStatus.SKIPPED: "Omitida",
}

# The reasons the person can pick when skipping a dose (HU14), in the order shown.
SKIP_REASON_LABELS: dict[SkipReason, str] = {
    SkipReason.FORGOT: "Me la olvidé",
    SkipReason.NOT_AVAILABLE: "No la tenía",
    SkipReason.UNWANTED_EFFECT: "Efecto no deseado",
    SkipReason.PROFESSIONAL_ADVICE: "Indicación profesional",
    SkipReason.OTHER: "Otro",
}


# A dose can be registered as taken or skipped from this long before its time:
# taking it a bit early is common, a record further ahead would be a guess.
EARLY_REGISTRATION_MINUTES = 60
MIN_POSTPONE_MINUTES = 1
MAX_POSTPONE_MINUTES = 24 * 60
# PostgreSQL and SQLite offsets must fit a signed 64-bit integer.
MAX_HISTORY_OFFSET = 2**63 - 1


class DosePostpone(BaseModel):
    """When to remind a dose again: in some minutes, or at an exact instant."""

    model_config = ConfigDict(extra="forbid")

    minutes: int | None = Field(
        default=None,
        ge=MIN_POSTPONE_MINUTES,
        le=MAX_POSTPONE_MINUTES,
        description=(
            "Minutos a esperar. Se cuentan desde ahora o desde el horario de la toma, "
            "lo que sea más tarde."
        ),
        examples=[15],
    )
    remind_at: datetime | None = Field(
        default=None,
        description="Instante exacto del nuevo recordatorio, con zona horaria.",
        examples=["2026-10-15T18:30:00Z"],
    )

    @model_validator(mode="after")
    def _exactly_one_way(self) -> "DosePostpone":
        if (self.minutes is None) == (self.remind_at is None):
            raise ValueError("Indicá en cuántos minutos o a qué hora, pero no las dos cosas.")
        if self.remind_at is not None and self.remind_at.tzinfo is None:
            raise ValueError("La hora del nuevo recordatorio tiene que incluir la zona horaria.")
        if self.remind_at is not None:
            try:
                # Year 1 at +14:00 or year 9999 at -05:00 fall outside what datetime holds in UTC.
                self.remind_at.astimezone(timezone.utc)
            except OverflowError:
                raise ValueError("Solo se puede posponer hasta 24 horas.") from None
        return self


class DoseRead(BaseModel):
    """One dose of the agenda, with what it takes to show it."""

    id: int
    treatment_id: int
    scheduled_at: datetime | None = Field(
        description="Hora programada; nula si es según necesidad."
    )
    occurred_at: datetime | None = None
    local_time: str = Field(
        description="Horario de la toma en la zona horaria de la cuenta (HH:MM).",
        examples=["08:00"],
    )
    status: DoseStatus
    registered_at: datetime | None = Field(
        default=None, description="Cuándo la persona registró lo que pasó, en UTC."
    )
    skip_reason: SkipReason | None = Field(
        default=None, description="Motivo de la omisión, si la persona lo indicó (HU14)."
    )
    skip_note: str | None = Field(default=None, description="Texto libre del motivo «Otro».")
    remind_at: datetime | None = Field(
        default=None,
        description="Cuándo se vuelve a recordar la toma. Solo si está pospuesta, en UTC.",
    )
    medication: MedicationRead
    quantity: Decimal

    @computed_field(
        description=(
            "Desde cuándo se puede registrar como realizada u omitida: una hora antes del "
            "horario. Nula si es según necesidad."
        )
    )
    @property
    def registrable_from(self) -> datetime | None:
        if self.scheduled_at is None:
            return None
        return self.scheduled_at - timedelta(minutes=EARLY_REGISTRATION_MINUTES)

    @computed_field
    @property
    def status_label(self) -> str:
        return STATUS_LABELS[self.status]

    @computed_field
    @property
    def skip_reason_label(self) -> str | None:
        return None if self.skip_reason is None else SKIP_REASON_LABELS[self.skip_reason]


class AsNeededDoseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    treatment_id: Annotated[int, Field(strict=True, gt=0)]
    quantity: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)]
    occurred_at: datetime
    client_request_id: UUID

    @field_validator("occurred_at")
    @classmethod
    def validate_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("La fecha y hora tienen que incluir la zona horaria.")
        return value


class DoseSkip(BaseModel):
    """What the person tells when registering a dose as skipped (HU14). All optional."""

    model_config = ConfigDict(extra="forbid")

    reason: SkipReason | None = Field(
        default=None,
        title="Motivo",
        description="Opcional. Una de las opciones preestablecidas.",
    )
    note: str | None = Field(
        default=None,
        title="Otro motivo",
        description="Texto libre, solo con el motivo «other».",
        max_length=MAX_SKIP_NOTE_LENGTH,
    )

    @model_validator(mode="after")
    def validate_note(self) -> Self:
        note = (self.note or "").strip() or None
        if note is not None and self.reason != SkipReason.OTHER:
            raise field_error(
                type(self).__name__, "note", "Escribí un motivo solo si elegís «Otro».", note
            )
        if note is None and self.reason == SkipReason.OTHER:
            raise field_error(
                type(self).__name__, "note", "Contá el motivo o elegí otra opción.", note
            )
        self.note = note
        return self


class DayDosesRead(BaseModel):
    """The doses of one day of the account's calendar, in chronological order."""

    date: date
    today: date = Field(
        description=(
            "Hoy en la zona de la cuenta. Las tomas de un día posterior todavía no se "
            "pueden registrar."
        )
    )
    timezone: str = Field(
        description="Zona horaria de la cuenta con la que se leen el día y los horarios.",
        examples=["America/Argentina/Buenos_Aires"],
    )
    available_until: date = Field(
        description=(
            "Último día para el que se generan tomas por adelantado. Para un día "
            "posterior la lista llega vacía aunque haya tratamientos vigentes."
        )
    )
    doses: list[DoseRead]


class DoseHistoryCounts(BaseModel):
    taken: int = Field(ge=0)
    skipped: int = Field(ge=0)
    postponed: int = Field(ge=0)
    not_registered: int = Field(ge=0)


class DoseHistorySummary(BaseModel):
    total: int = Field(ge=0)
    counts: DoseHistoryCounts


class HistoryDosesRead(BaseModel):
    """A page of doses within an inclusive period of the account's calendar."""

    start_date: date
    end_date: date
    today: date = Field(description="Hoy en la zona horaria de la cuenta.")
    last_selectable_date: date = Field(description="Último día cerrado que se puede consultar.")
    summary: DoseHistorySummary
    timezone: str = Field(description="Zona horaria de la cuenta para leer fechas y horarios.")
    available_until: date = Field(
        description=(
            "Último día para el que se generan tomas por adelantado. No limita la lectura "
            "de registros existentes ni garantiza que ya se hayan generado todas las tomas."
        )
    )
    generation_limited_by_consent: bool = Field(
        description=(
            "Sin consentimiento vigente no se generan tomas nuevas, pero se pueden "
            "consultar las que ya están guardadas."
        )
    )
    doses: list[DoseRead]
    limit: int = Field(ge=1, le=200)
    offset: int = Field(ge=0, le=MAX_HISTORY_OFFSET)
    has_more: bool = Field(description="Hay más tomas del período después de esta página.")
