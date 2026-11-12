"""Photo of a medication box -> editable proposal for the new-medication form.

Nothing is saved here (HU: the person reviews and confirms first). The strength
read from the box is a suggestion for the presentation text only; it is never
used as the amount per intake of a treatment.
"""

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.medication_scan import (
    MedicationScanRead,
    ScanCandidateRead,
    ScanProposal,
)
from app.services import ocr_service
from app.services.catalog_match_service import find_candidates
from app.services.strength_service import extract_strengths

# Same limits as MedicationCreate, so the proposal always passes the HU04 validation.
MAX_NAME = 150
MAX_PRESENTATION = 100

NOTHING_DETECTED_DETAIL = (
    "No pudimos reconocer el medicamento en la foto. "
    "Probá con otra más clara o cargalo a mano."
)


async def scan_photo(db: AsyncSession, data: bytes) -> MedicationScanRead:
    """Raises HTTPException 413/415/422/503 (from OCR) or 422 if nothing was recognised."""
    lines = await ocr_service.read_text_lines(data)
    strengths = extract_strengths(lines)
    candidates = await find_candidates(db, lines)

    if not strengths and not candidates:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, NOTHING_DETECTED_DETAIL)

    top = candidates[0].item if candidates else None
    name = top.name[:MAX_NAME] if top else None
    if top and top.presentation:
        presentation = top.presentation[:MAX_PRESENTATION]
    else:
        presentation = strengths[0][:MAX_PRESENTATION] if strengths else None

    missing = [
        field
        for field, value in (("name", name), ("presentation", presentation))
        if value is None
    ]
    return MedicationScanRead(
        proposal=ScanProposal(name=name, presentation=presentation),
        strengths=strengths,
        candidates=[
            ScanCandidateRead(
                catalog_medication_id=c.item.id,
                name=c.item.name,
                presentation=c.item.presentation,
                laboratory=c.item.laboratory,
                matched_by_barcode=c.matched_by_barcode,
            )
            for c in candidates
        ],
        missing_fields=missing,
    )
