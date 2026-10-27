import unicodedata

from fastapi import HTTPException
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.catalog import CatalogImport, CatalogMedication
from app.schemas.catalog import CatalogImportRead, CatalogMedicationRead, CatalogPageRead


def normalize_search(value: str) -> str:
    return " ".join(
        "".join(
            character
            for character in unicodedata.normalize("NFKD", value.casefold())
            if not unicodedata.combining(character)
        ).split()
    )


async def get_catalog_medication(db: AsyncSession, item_id: int) -> CatalogMedication:
    item = await db.scalar(
        select(CatalogMedication)
        .options(selectinload(CatalogMedication.import_batch))
        .where(CatalogMedication.id == item_id, CatalogMedication.is_listed.is_(True))
    )
    if item is None:
        raise HTTPException(404, "No encontramos esa presentación en el catálogo actual.")
    return item


async def search_catalog(
    db: AsyncSession, query: str, *, limit: int, offset: int
) -> CatalogPageRead:
    normalized = normalize_search(query)
    conditions = [CatalogMedication.is_listed.is_(True)]
    conditions.extend(
        CatalogMedication.search_text.contains(term, autoescape=True) for term in normalized.split()
    )
    total = await db.scalar(select(func.count()).select_from(CatalogMedication).where(*conditions))
    items = await db.scalars(
        select(CatalogMedication)
        .options(selectinload(CatalogMedication.import_batch))
        .where(*conditions)
        .order_by(
            case((CatalogMedication.barcode == normalized, 0), else_=1),
            CatalogMedication.name,
            CatalogMedication.id,
        )
        .offset(offset)
        .limit(limit)
    )
    source = await db.scalar(select(CatalogImport).order_by(CatalogImport.id.desc()).limit(1))
    return CatalogPageRead(
        items=[CatalogMedicationRead.model_validate(item) for item in items],
        total=total or 0,
        next_offset=offset + limit if offset + limit < (total or 0) else None,
        source=CatalogImportRead.model_validate(source) if source else None,
    )
