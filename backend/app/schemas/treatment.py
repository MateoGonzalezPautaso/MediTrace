import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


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
