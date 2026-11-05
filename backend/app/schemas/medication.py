from datetime import datetime
from decimal import Decimal
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.catalog import CatalogSnapshotRead
from app.schemas.validation import field_error

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
Presentation = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
# Units available (HU18). Same precision as the quantity of a treatment, so HU19
# can discount a dose without rounding. Zero is valid; negative values are not.
StockQuantity = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=3)]
STOCK_QUANTITY_DESCRIPTION = (
    "Unidades disponibles. `null` significa que la persona todavía no indicó el stock; "
    "`0` significa que no le queda ninguna."
)

# Alert when the stock covers this many doses or fewer (HU20).
LowStockThreshold = Annotated[int, Field(ge=1, le=365, strict=True)]
LOW_STOCK_THRESHOLD_DESCRIPTION = (
    "Cantidad de tomas restantes a partir de la cual se genera una alerta de stock bajo. "
    "`null` significa que no hay alerta."
)


class MedicationCreate(BaseModel):
    name: Name
    presentation: Presentation
    stock_quantity: StockQuantity | None = Field(
        default=None, description=STOCK_QUANTITY_DESCRIPTION, examples=["20"]
    )
    low_stock_threshold: LowStockThreshold | None = Field(
        default=None, description=LOW_STOCK_THRESHOLD_DESCRIPTION, examples=[5]
    )


class MedicationUpdate(BaseModel):
    name: Name | None = None
    presentation: Presentation | None = None
    # Explicit null clears the stock back to "not informed" (HU18).
    stock_quantity: StockQuantity | None = Field(
        default=None, description=STOCK_QUANTITY_DESCRIPTION, examples=["12.5"]
    )
    low_stock_threshold: LowStockThreshold | None = Field(
        default=None, description=LOW_STOCK_THRESHOLD_DESCRIPTION, examples=[5]
    )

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
    stock_quantity: Decimal | None = Field(
        default=None, description=STOCK_QUANTITY_DESCRIPTION, examples=["20"]
    )
    stock_updated_at: datetime | None = Field(
        default=None,
        description=(
            "Cuándo se indicó o modificó el stock por última vez, en UTC. "
            "Es `null` cuando el stock no está informado."
        ),
    )
    low_stock_threshold: int | None = Field(
        default=None, description=LOW_STOCK_THRESHOLD_DESCRIPTION, examples=[5]
    )
    created_at: datetime
    catalog_medication_id: int | None = None
    catalog_snapshot: CatalogSnapshotRead | None = None
    # Only ever set when the medication shows up inside a treatment of the history:
    # deleted medications are left out of the catalog endpoints.
    deleted_at: datetime | None = None
