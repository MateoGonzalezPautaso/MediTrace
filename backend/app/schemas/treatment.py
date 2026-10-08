import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator

from app.schemas.medication import MedicationRead


class TreatmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    medication_id: Annotated[int, Field(strict=True, gt=0)]
    quantity: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=3)]
    frequency_hours: Annotated[int, Field(strict=True, gt=0, le=2_147_483_647)]
    start_date: date
    end_date: date | None = None
    is_continuous: Annotated[bool, Field(strict=True)]

    @model_validator(mode="after")
    def validate_duration(self) -> Self:
        if self.is_continuous and self.end_date is not None:
            raise ValueError("Un tratamiento continuo no puede tener fecha de finalización.")
        if not self.is_continuous:
            if self.end_date is None:
                raise ValueError("Indicá una fecha de finalización o establecé que es continuo.")
            if self.end_date < self.start_date:
                raise ValueError("La fecha de finalización no puede ser anterior a la de inicio.")
        return self


class TreatmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: uuid.UUID
    medication_id: int
    quantity: Decimal
    frequency_hours: int
    start_date: date
    end_date: date | None
    is_continuous: bool
    created_at: datetime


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
    """Tratamiento con su medicamento embebido, para listado y detalle (HU07)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    medication: MedicationRead
    quantity: Decimal
    frequency_hours: int
    start_date: date
    end_date: date | None
    is_continuous: bool
    is_active: bool
    created_at: datetime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def status(self) -> TreatmentStatus:
        return TreatmentStatus.ACTIVE if self.is_active else TreatmentStatus.FINISHED

    # Texto listo para mostrar: así el estado nunca depende solo del color (WCAG 1.4.1).
    @computed_field  # type: ignore[prop-decorator]
    @property
    def status_label(self) -> str:
        return _STATUS_LABELS[self.status]
