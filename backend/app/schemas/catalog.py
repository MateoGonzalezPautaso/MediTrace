from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class CatalogImportRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source_url: str
    extracted_on: date | None
    imported_at: datetime
    row_count: int


class CatalogMedicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    source_code: str
    name: str
    laboratory: str
    pharmaceutical_form: str
    presentation: str
    composition: str
    composition_is_truncated: bool
    barcode: str | None
    import_batch: CatalogImportRead


class CatalogPageRead(BaseModel):
    items: list[CatalogMedicationRead]
    total: int
    next_offset: int | None
    source: CatalogImportRead | None


class MedicationFromCatalog(BaseModel):
    catalog_medication_id: int = Field(gt=0)


class CatalogSnapshotRead(BaseModel):
    source_code: str
    laboratory: str
    pharmaceutical_form: str
    presentation: str
    composition: str
    composition_is_truncated: bool
    barcode: str | None
    source_url: str
    extracted_on: date | None
    import_batch_id: int
