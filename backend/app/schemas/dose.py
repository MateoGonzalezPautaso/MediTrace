from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, computed_field

from app.models.dose import DoseStatus
from app.schemas.medication import MedicationRead

# Text ready to show: a status never depends on color alone (WCAG 1.4.1).
STATUS_LABELS: dict[DoseStatus, str] = {
    DoseStatus.NOT_REGISTERED: "No registrada",
    DoseStatus.TAKEN: "Realizada",
    DoseStatus.POSTPONED: "Pospuesta",
    DoseStatus.SKIPPED: "Omitida",
}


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
