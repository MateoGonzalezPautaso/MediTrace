from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession, ResourceId
from app.schemas.catalog import CatalogMedicationRead, CatalogPageRead
from app.services import catalog_service

router = APIRouter(prefix="/medication-catalog", tags=["Catálogo de medicamentos"])


@router.get("", response_model=CatalogPageRead)
async def search_catalog(
    db: DbSession,
    current_user: CurrentUser,
    q: Annotated[str, Query(max_length=150)] = "",
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> CatalogPageRead:
    return await catalog_service.search_catalog(db, q, limit=limit, offset=offset)


@router.get("/{item_id}", response_model=CatalogMedicationRead)
async def get_catalog_medication(
    item_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> CatalogMedicationRead:
    return CatalogMedicationRead.model_validate(
        await catalog_service.get_catalog_medication(db, item_id)
    )
