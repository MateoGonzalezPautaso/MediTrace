from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from app.schemas.catalog import CatalogSnapshotRead
from app.schemas.validation import field_error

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
        for field in ("name", "presentation"):
            if field in self.model_fields_set and getattr(self, field) is None:
                # Reported at the field itself, so the client can mark it.
                raise field_error(
                    type(self).__name__, field, "El nombre y la presentación no pueden ser nulos."
                )
        return self


class MedicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    presentation: str
    created_at: datetime
    catalog_medication_id: int | None = None
    catalog_snapshot: CatalogSnapshotRead | None = None
    # Only ever set when the medication shows up inside a treatment of the history:
    # deleted medications are left out of the catalog endpoints.
    deleted_at: datetime | None = None
