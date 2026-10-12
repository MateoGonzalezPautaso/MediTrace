from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Presentation = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]


class MedicationCreate(BaseModel):
    name: Name
    presentation: Presentation


class MedicationUpdate(BaseModel):
    name: Name | None = None
    presentation: Presentation | None = None

    @model_validator(mode="after")
    def validate_has_changes(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Indicá al menos un campo para modificar.")
        if any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("El nombre y la presentación no pueden ser nulos.")
        return self


class MedicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    presentation: str
    created_at: datetime
    # Only ever set when the medication shows up inside a treatment of the history:
    # deleted medications are left out of the catalog endpoints.
    deleted_at: datetime | None = None
