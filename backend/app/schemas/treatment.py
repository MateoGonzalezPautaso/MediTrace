from datetime import date, datetime, time
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING, Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

from app.schemas.medication import MedicationRead
from app.schemas.schedule import normalize_times
from app.schemas.validation import MAX_DB_ID, field_error

if TYPE_CHECKING:
    from app.models.treatment import Treatment

# A month between doses is already unusual; beyond that it is almost surely a typo.
MAX_FREQUENCY_HOURS = 720
# Dates outside this range are typos (e.g. 0202 or 20266), not real treatments.
MIN_TREATMENT_DATE = date(2000, 1, 1)
MAX_TREATMENT_DATE = date(2100, 12, 31)
DATE_OUT_OF_RANGE_DETAIL = "Ingresá una fecha entre el año 2000 y el 2100."


class TreatmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    medication_id: Annotated[int, Field(strict=True, gt=0, le=MAX_DB_ID)]
    quantity: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)]
    schedule_type: Literal["fixed", "as_needed"] = "fixed"
    frequency_hours: Annotated[int | None, Field(strict=True, ge=1, le=MAX_FREQUENCY_HOURS)] = None
    start_date: date
    end_date: date | None = None
    is_continuous: Annotated[bool, Field(strict=True)]

    @field_validator("start_date", "end_date")
    @classmethod
    def validate_date_range(cls, value: date | None) -> date | None:
        if value is not None and not MIN_TREATMENT_DATE <= value <= MAX_TREATMENT_DATE:
            raise ValueError(DATE_OUT_OF_RANGE_DETAIL)
        return value

    # Every duration problem is reported at ``end_date``, the field to correct.
    @model_validator(mode="after")
    def validate_duration(self) -> Self:
        if self.schedule_type == "fixed" and self.frequency_hours is None:
            raise field_error(type(self).__name__, "frequency_hours", "Indicá la frecuencia.")
        if self.schedule_type == "as_needed" and self.frequency_hours is not None:
            raise field_error(
                type(self).__name__, "frequency_hours", "Según necesidad no lleva frecuencia fija."
            )
        message: str | None = None
        if self.is_continuous and self.end_date is not None:
            message = "Un tratamiento continuo no puede tener fecha de finalización."
        elif not self.is_continuous and self.end_date is None:
            message = "Indicá una fecha de finalización o establecé que es continuo."
        elif self.end_date is not None and self.end_date < self.start_date:
            message = "La fecha de finalización no puede ser anterior a la de inicio."
        if message is not None:
            raise field_error(type(self).__name__, "end_date", message, self.end_date)
        return self


class TreatmentUpdate(BaseModel):
    """Partial change of a treatment (HU09). Only the fields sent are touched.

    The duration rules that depend on the stored treatment (continuo vs. con
    fecha, orden de las fechas) are checked by the service against the resulting
    state, so a partial payload is never rejected on its own.

    ``times`` is optional: sending it edits the schedule together with the rest,
    so the frequency and the times stay coherent in one step. It is validated
    against the resulting frequency by the service, like the schedule endpoint.

    ``end_date`` may come explicitly as ``null`` (a continuo treatment has none);
    the other fields are required in the model and cannot be set to ``null``.
    """

    model_config = ConfigDict(extra="forbid")

    medication_id: Annotated[int | None, Field(strict=True, gt=0, le=MAX_DB_ID)] = None
    quantity: Annotated[Decimal | None, Field(gt=0, max_digits=12, decimal_places=3)] = None
    frequency_hours: Annotated[int | None, Field(strict=True, ge=1, le=MAX_FREQUENCY_HOURS)] = None
    start_date: date | None = None
    end_date: date | None = None
    is_continuous: Annotated[bool | None, Field(strict=True)] = None
    times: list[time] | None = None

    @field_validator("start_date", "end_date")
    @classmethod
    def validate_date_range(cls, value: date | None) -> date | None:
        if value is not None and not MIN_TREATMENT_DATE <= value <= MAX_TREATMENT_DATE:
            raise ValueError(DATE_OUT_OF_RANGE_DETAIL)
        return value

    @field_validator("times")
    @classmethod
    def validate_times(cls, times: list[time] | None) -> list[time] | None:
        if times is None:
            return None
        return normalize_times(times)

    @model_validator(mode="after")
    def validate_has_changes(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Indicá al menos un campo para modificar.")
        # A null for a column that does not accept it would only blow up as a 500.
        required = (
            "medication_id",
            "quantity",
            "start_date",
            "is_continuous",
            "times",
        )
        for field in required:
            if field in self.model_fields_set and getattr(self, field) is None:
                raise field_error(type(self).__name__, field, "Este campo no puede ser nulo.")
        return self


class TreatmentStatus(StrEnum):
    ACTIVE = "active"
    FINISHED = "finished"


class TreatmentStatusFilter(StrEnum):
    ACTIVE = "active"
    FINISHED = "finished"
    ALL = "all"


_STATUS_LABELS = {
    TreatmentStatus.ACTIVE: "Activo",
    TreatmentStatus.FINISHED: "Finalizado",
}


class TreatmentDetailRead(BaseModel):
    """Tratamiento con su medicamento embebido: alta, listado y detalle (HU07).

    ``medication`` se muestra aunque el medicamento se haya eliminado del catálogo
    después (``medication.deleted_at`` no es null), para no perder el historial.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    medication: MedicationRead
    quantity: Decimal
    schedule_type: Literal["fixed", "as_needed"] = "fixed"
    frequency_hours: int | None
    start_date: date
    end_date: date | None
    is_continuous: bool
    is_active: bool
    created_at: datetime

    @classmethod
    def from_treatment(cls, treatment: "Treatment", today: date) -> Self:
        """Build it from the model. ``today`` is the date in the account's zone."""
        return cls(
            id=treatment.id,
            medication=MedicationRead.model_validate(treatment.medication),
            quantity=treatment.quantity,
            schedule_type=treatment.schedule_type,
            frequency_hours=treatment.frequency_hours,
            start_date=treatment.start_date,
            end_date=treatment.end_date,
            is_continuous=treatment.is_continuous,
            is_active=treatment.is_active_on(today),
            created_at=treatment.created_at,
        )

    @computed_field  # type: ignore[prop-decorator]
    @property
    def status(self) -> TreatmentStatus:
        return TreatmentStatus.ACTIVE if self.is_active else TreatmentStatus.FINISHED

    # Texto listo para mostrar: así el estado nunca depende solo del color (WCAG 1.4.1).
    @computed_field  # type: ignore[prop-decorator]
    @property
    def status_label(self) -> str:
        return _STATUS_LABELS[self.status]
