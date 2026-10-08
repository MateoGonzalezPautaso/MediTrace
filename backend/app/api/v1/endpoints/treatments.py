from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.core.database import get_db
from app.schemas.treatment import TreatmentCreate, TreatmentRead
from app.services import treatment_service

router = APIRouter(prefix="/treatments", tags=["Tratamientos"])
DbSession = Annotated[AsyncSession, Depends(get_db)]


@router.post("", response_model=TreatmentRead, status_code=status.HTTP_201_CREATED)
async def create_treatment(
    data: TreatmentCreate, db: DbSession, current_user: CurrentUser
) -> TreatmentRead:
    treatment = await treatment_service.create_treatment(db, current_user, data)
    return TreatmentRead.model_validate(treatment)
