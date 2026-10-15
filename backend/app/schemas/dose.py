from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator

from app.models.dose import DoseStatus
from app.schemas.medication import MedicationRead

# Text ready to show: a status never depends on color alone (WCAG 1.4.1).
STATUS_LABELS: dict[DoseStatus, str] = {
    DoseStatus.NOT_REGISTERED: "No registrada",
    DoseStatus.TAKEN: "Realizada",
    DoseStatus.POSTPONED: "Pospuesta",
    DoseStatus.SKIPPED: "Omitida",
}


MIN_POSTPONE_MINUTES = 1
MAX_POSTPONE_MINUTES = 24 * 60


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
            raise ValueError("Indicá `minutes` o `remind_at`, pero no los dos.")
        if self.remind_at is not None and self.remind_at.tzinfo is None:
            raise ValueError("`remind_at` tiene que incluir la zona horaria.")
        return self

class DoseRead(BaseModel):
    """One dose of the agenda, with what it takes to show it."""

    id: int
    treatment_id: int
    scheduled_at: datetime = Field(description="Instante de la toma, en UTC.")
    local_time: str = Field(
        description="Horario de la toma en la zona horaria de la cuenta (HH:MM).",
        examples=["08:00"],
    )
    status: DoseStatus
    registered_at: datetime | None = Field(
        default=None, description="Cuándo la persona registró lo que pasó, en UTC."
    )
    remind_at: datetime | None = Field(
        default=None,
        description="Cuándo se vuelve a recordar la toma. Solo si está pospuesta, en UTC.",
    )
    medication: MedicationRead
    quantity: Decimal

    @computed_field  # type: ignore[prop-decorator]
    @property
    def status_label(self) -> str:
        return STATUS_LABELS[self.status]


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
