from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.core.database import get_db
from app.schemas.schedule import ScheduleRead, ScheduleUpdate
from app.services import schedule_service

router = APIRouter(prefix="/treatments/{treatment_id}/schedule", tags=["Horarios"])
DbSession = Annotated[AsyncSession, Depends(get_db)]


@router.get("", response_model=ScheduleRead)
async def get_schedule(
    treatment_id: int, db: DbSession, current_user: CurrentUser
) -> ScheduleRead:
    return await schedule_service.get_schedule(db, current_user, treatment_id)


@router.put("", response_model=ScheduleRead)
async def replace_schedule(
    treatment_id: int, data: ScheduleUpdate, db: DbSession, current_user: CurrentUser
) -> ScheduleRead:
    return await schedule_service.replace_schedule(db, current_user, treatment_id, data)
