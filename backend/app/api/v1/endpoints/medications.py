from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.schemas.medication import MedicationCreate, MedicationRead, MedicationUpdate
from app.services import medication_service

router = APIRouter(prefix="/medications", tags=["Medicamentos"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post("", response_model=MedicationRead, status_code=status.HTTP_201_CREATED)
async def create_medication(
    data: MedicationCreate, db: DbSession, current_user: CurrentUser
) -> MedicationRead:
    medication = await medication_service.create_medication(db, current_user, data)
    return MedicationRead.model_validate(medication)


@router.get("", response_model=list[MedicationRead])
async def list_medications(db: DbSession, current_user: CurrentUser) -> list[MedicationRead]:
    medications = await medication_service.list_medications(db, current_user)
    return [MedicationRead.model_validate(m) for m in medications]


@router.get("/{medication_id}", response_model=MedicationRead)
async def get_medication(
    medication_id: int, db: DbSession, current_user: CurrentUser
) -> MedicationRead:
    medication = await medication_service.get_owned_medication(db, current_user, medication_id)
    return MedicationRead.model_validate(medication)


@router.patch("/{medication_id}", response_model=MedicationRead)
async def update_medication(
    medication_id: int, data: MedicationUpdate, db: DbSession, current_user: CurrentUser
) -> MedicationRead:
    medication = await medication_service.update_medication(db, current_user, medication_id, data)
    return MedicationRead.model_validate(medication)


@router.delete("/{medication_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_medication(
    medication_id: int, db: DbSession, current_user: CurrentUser
) -> Response:
    await medication_service.delete_medication(db, current_user, medication_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
