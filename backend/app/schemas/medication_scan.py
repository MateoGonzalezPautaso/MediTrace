from typing import Literal

from pydantic import BaseModel, Field


class ScanProposal(BaseModel):
    """Editable suggestion for the form. Nothing here is saved."""

    name: str | None = Field(default=None, description="`null` si no se reconoció el nombre.")
    presentation: str | None = Field(
        default=None, description="`null` si no se reconoció la presentación o potencia."
    )


class ScanCandidateRead(BaseModel):
    catalog_medication_id: int
    name: str
    presentation: str
    laboratory: str
    matched_by_barcode: bool


class MedicationScanRead(BaseModel):
    proposal: ScanProposal
    strengths: list[str] = Field(
        description="Potencias leídas del envase, por ejemplo `500 mg`. Solo informativas."
    )
    candidates: list[ScanCandidateRead]
    missing_fields: list[Literal["name", "presentation"]] = Field(
        description="Campos que la persona tiene que completar a mano."
    )
