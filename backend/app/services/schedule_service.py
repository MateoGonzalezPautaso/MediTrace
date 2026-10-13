from datetime import time

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import validation_error
from app.core.timezone import account_today
from app.models.audit import AuditAction
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.schedule import (
    ScheduleRead,
    ScheduleUpdate,
    required_times_per_day,
    spacing_error,
)
from app.services import dose_service
from app.services.audit_service import record_audit
from app.services.treatment_service import get_owned_treatment
from app.tasks.dose_calculator import repeats_daily


def _times_count_message(frequency_hours: int) -> str:
    if repeats_daily(frequency_hours):
        required = required_times_per_day(frequency_hours)
        return (
            f"El tratamiento es cada {frequency_hours} horas: "
            f"indicá {required} {'horario' if required == 1 else 'horarios'} por día."
        )
    return (
        f"El tratamiento es cada {frequency_hours} horas: indicá un solo horario, "
        "el de la primera toma. Las siguientes se calculan desde la fecha de inicio."
    )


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
    if not treatment.is_active_on(account_today(user.timezone)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El tratamiento ya finalizó: no se pueden modificar sus horarios.",
        )
    required = required_times_per_day(treatment.frequency_hours)
    # These rules depend on the stored treatment, so the schema cannot check them;
    # they answer with the same 422 shape, pointed at the ``times`` field.
    if len(data.times) != required:
        raise validation_error(("times",), _times_count_message(treatment.frequency_hours))
    spacing_problem = spacing_error(treatment.frequency_hours, data.times)
    if spacing_problem is not None:
        raise validation_error(("times",), spacing_problem)
    previous_times = await _list_times(db, treatment.id)
    await db.execute(
        delete(TreatmentSchedule).where(TreatmentSchedule.treatment_id == treatment.id)
    )
    db.add_all(
        TreatmentSchedule(treatment_id=treatment.id, time_of_day=value) for value in data.times
    )
    await dose_service.regenerate_doses(
        db, user, treatment, previous_times=previous_times, times=data.times
    )
    record_audit(
        db,
        AuditAction.SCHEDULE_UPDATED,
        user_id=user.id,
        resource_type="treatment",
        resource_id=treatment.id,
    )
    await db.commit()
    return ScheduleRead(
        treatment_id=treatment.id,
        frequency_hours=treatment.frequency_hours,
        times=await _list_times(db, treatment.id),
    )
