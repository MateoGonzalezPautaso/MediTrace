from datetime import time

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.schedule import (
    ScheduleRead,
    ScheduleUpdate,
    required_times_per_day,
    spacing_error,
)
from app.services.treatment_service import get_owned_treatment


async def _list_times(db: AsyncSession, treatment_id: int) -> list[time]:
    result = await db.scalars(
        select(TreatmentSchedule.time_of_day)
        .where(TreatmentSchedule.treatment_id == treatment_id)
        .order_by(TreatmentSchedule.time_of_day)
    )
    return list(result)


async def get_schedule(db: AsyncSession, user: User, treatment_id: int) -> ScheduleRead:
    treatment = await get_owned_treatment(db, user, treatment_id)
    return ScheduleRead(
        treatment_id=treatment.id,
        frequency_hours=treatment.frequency_hours,
        times=await _list_times(db, treatment.id),
    )


async def replace_schedule(
    db: AsyncSession, user: User, treatment_id: int, data: ScheduleUpdate
) -> ScheduleRead:
    treatment = await get_owned_treatment(db, user, treatment_id)
    if not treatment.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El tratamiento ya finalizó: no se pueden modificar sus horarios.",
        )
    required = required_times_per_day(treatment.frequency_hours)
    if required is not None and len(data.times) != required:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"El tratamiento es cada {treatment.frequency_hours} horas: "
                f"indicá {required} {'horario' if required == 1 else 'horarios'} por día."
            ),
        )
    spacing_problem = spacing_error(treatment.frequency_hours, data.times)
    if spacing_problem is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=spacing_problem,
        )
    await db.execute(
        delete(TreatmentSchedule).where(TreatmentSchedule.treatment_id == treatment.id)
    )
    db.add_all(
        TreatmentSchedule(treatment_id=treatment.id, time_of_day=value) for value in data.times
    )
    await db.commit()
    return ScheduleRead(
        treatment_id=treatment.id,
        frequency_hours=treatment.frequency_hours,
        times=await _list_times(db, treatment.id),
    )
