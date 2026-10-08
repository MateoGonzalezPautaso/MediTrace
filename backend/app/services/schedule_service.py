from datetime import time

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.treatment import Treatment
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.schedule import ScheduleRead, ScheduleUpdate, required_times_per_day


async def _get_owned_treatment(db: AsyncSession, user: User, treatment_id: int) -> Treatment:
    treatment = await db.scalar(
        select(Treatment).where(Treatment.id == treatment_id, Treatment.user_id == user.id)
    )
    if treatment is None:
        # 404 (not 403) so we don't reveal that it exists for another user
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tratamiento no encontrado.",
        )
    return treatment


async def _list_times(db: AsyncSession, treatment_id: int) -> list[time]:
    result = await db.scalars(
        select(TreatmentSchedule.time_of_day)
        .where(TreatmentSchedule.treatment_id == treatment_id)
        .order_by(TreatmentSchedule.time_of_day)
    )
    return list(result)


async def get_schedule(db: AsyncSession, user: User, treatment_id: int) -> ScheduleRead:
    treatment = await _get_owned_treatment(db, user, treatment_id)
    return ScheduleRead(
        treatment_id=treatment.id,
        frequency_hours=treatment.frequency_hours,
        times=await _list_times(db, treatment.id),
    )


async def replace_schedule(
    db: AsyncSession, user: User, treatment_id: int, data: ScheduleUpdate
) -> ScheduleRead:
    treatment = await _get_owned_treatment(db, user, treatment_id)
    required = required_times_per_day(treatment.frequency_hours)
    if required is not None and len(data.times) != required:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"El tratamiento es cada {treatment.frequency_hours} horas: "
                f"indicá {required} {'horario' if required == 1 else 'horarios'} por día."
            ),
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
