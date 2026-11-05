"""Synthetic catalog rows for the photo scan tests."""

from datetime import date
from itertools import count

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalog import CatalogImport, CatalogMedication
from app.services.catalog_service import normalize_search

_numbers = count(1)


async def add_catalog_item(
    db: AsyncSession,
    name: str,
    *,
    presentation: str = "1 ENVASE por 28 COMPRIMIDOS",
    composition: str = "SUSTANCIA FICTICIA 160 MG",
    laboratory: str = "LabTest SA",
    barcode: str | None = None,
    is_listed: bool = True,
) -> CatalogMedication:
    """Insert one product (and the import batch it needs) and return it."""
    batch = await db.scalar(select(CatalogImport).limit(1))
    if batch is None:
        batch = CatalogImport(
            fingerprint="f" * 64,
            file_sha256="a" * 64,
            source_url="https://example.invalid/catalogo.csv",
            extracted_on=date(2026, 10, 15),
            row_count=0,
        )
        db.add(batch)
        await db.flush()
    number = next(_numbers)
    form = "COMPRIMIDO"
    item = CatalogMedication(
        identity_key=f"{number:064d}",
        source_code=f"{number:05d}",
        laboratory=laboratory,
        name=name,
        pharmaceutical_form=form,
        presentation=presentation,
        barcode=barcode,
        composition=composition,
        composition_is_truncated=False,
        # Same recipe as the importer: every identity field, normalised.
        search_text=normalize_search(
            " ".join(
                [
                    f"{number:05d}",
                    laboratory,
                    name,
                    form,
                    presentation,
                    barcode or "", composition
                ]
            )
        ),
        is_listed=is_listed,
        import_batch_id=batch.id,
    )
    db.add(item)
    await db.commit()
    return item
