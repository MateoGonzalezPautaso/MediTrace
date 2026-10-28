from fastapi import APIRouter

from app.api.deps import ConsentedUser, CurrentUser, DbSession, ResourceId
from app.schemas.schedule import ScheduleRead, ScheduleUpdate
from app.services import schedule_service

router = APIRouter(prefix="/treatments/{treatment_id}/schedule", tags=["Horarios"])


@router.get("", response_model=ScheduleRead)
async def get_schedule(
    treatment_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> ScheduleRead:
    return await schedule_service.get_schedule(db, current_user, treatment_id)


@router.put(
    "",
    response_model=ScheduleRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        409: {"description": "El tratamiento ya finalizó."},
        422: {"description": "Cantidad o separación de horarios inválida."},
    },
)
async def replace_schedule(
    treatment_id: ResourceId, data: ScheduleUpdate, db: DbSession, current_user: ConsentedUser
) -> ScheduleRead:
    return await schedule_service.replace_schedule(db, current_user, treatment_id, data)
