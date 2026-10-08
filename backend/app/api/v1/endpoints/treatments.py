from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.core.database import get_db
from app.schemas.treatment import (
    TreatmentCreate,
    TreatmentDetailRead,
    TreatmentRead,
    TreatmentStatusFilter,
)
from app.services import treatment_service

router = APIRouter(prefix="/treatments", tags=["Tratamientos"])
DbSession = Annotated[AsyncSession, Depends(get_db)]


@router.post("", response_model=TreatmentRead, status_code=status.HTTP_201_CREATED)
async def create_treatment(
    data: TreatmentCreate, db: DbSession, current_user: CurrentUser
) -> TreatmentRead:
    treatment = await treatment_service.create_treatment(db, current_user, data)
    return TreatmentRead.model_validate(treatment)


@router.get("", response_model=list[TreatmentDetailRead])
async def list_treatments(
    db: DbSession,
    current_user: CurrentUser,
    status_filter: Annotated[
        TreatmentStatusFilter, Query(alias="status")
    ] = TreatmentStatusFilter.ALL,
    ) -> list[TreatmentDetailRead]:
    treatments = await treatment_service.list_treatments(db, current_user, status_filter)
    return [TreatmentDetailRead.model_validate(t) for t in treatments]


@router.get("/{treatment_id}", response_model=TreatmentDetailRead)
async def get_treatment(
    treatment_id: int, db: DbSession, current_user: CurrentUser
) -> TreatmentDetailRead:
    treatment = await treatment_service.get_owned_treatment(db, current_user, treatment_id)
    return TreatmentDetailRead.model_validate(treatment)
