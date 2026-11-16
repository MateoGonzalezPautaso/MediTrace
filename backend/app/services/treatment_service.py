from datetime import time

from fastapi import HTTPException, status
from sqlalchemy import case, delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.api.errors import validation_error
from app.core.timezone import account_today
from app.models.audit import AuditAction
from app.models.medication import Medication
from app.models.treatment import Treatment, active_treatment_clause
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.schedule import required_times_per_day, spacing_error, times_count_message
from app.schemas.treatment import TreatmentCreate, TreatmentStatusFilter, TreatmentUpdate
from app.services import dose_service, stock_service
from app.services.audit_service import record_audit
from app.services.medication_service import get_owned_medication


async def create_treatment(db: AsyncSession, user: User, data: TreatmentCreate) -> Treatment:
    """Create a treatment for a live medication of the account.

    Returns it with the medication loaded, the same shape the detail returns.

    Raises:
        HTTPException: 404 when the medication is missing, foreign or deleted.
    """
    medication = await get_owned_medication(db, user, data.medication_id)
    treatment = Treatment(user_id=user.id, **data.model_dump())
    db.add(treatment)
    # The audit event needs the generated id, which only exists after the insert.
    await db.flush()
    # The new dose quantity can leave an already low stock at its threshold (HU20):
    # open the alert now, in this transaction, instead of on the next scheduler run.
    await stock_service.sync_medication(db, user, medication)
    record_audit(
        db,
        AuditAction.TREATMENT_CREATED,
        user_id=user.id,
        resource_type="treatment",
        resource_id=treatment.id,
    )
    await db.commit()
    return await get_owned_treatment(db, user, treatment.id)


async def list_treatments(
    db: AsyncSession,
    user: User,
    status_filter: TreatmentStatusFilter,
    *,
    limit: int | None = None,
    offset: int = 0,
) -> list[Treatment]:
    """List the treatments of the account, active first.

    Deleted medications are still joined on purpose: the history keeps showing
    them. ``limit`` None returns every row.
    """
    query = (
        select(Treatment)
        .join(Treatment.medication)
        .options(joinedload(Treatment.medication))
        .where(Treatment.user_id == user.id)
    )
    active = active_treatment_clause(account_today(user.timezone))
    if status_filter is TreatmentStatusFilter.ACTIVE:
        query = query.where(active)
    elif status_filter is TreatmentStatusFilter.FINISHED:
        query = query.where(~active)

    # Activos primero; dentro de cada grupo, por nombre de medicamento.
    query = query.order_by(case((active, 0), else_=1), Medication.name, Treatment.id)
    query = query.offset(offset)
    if limit is not None:
        query = query.limit(limit)
    result = await db.scalars(query)
    return list(result.unique())


async def get_owned_treatment(
    db: AsyncSession, user: User, treatment_id: int, *, for_update: bool = False
) -> Treatment:
    """Return a treatment of the account, with its medication loaded.

    ``for_update`` locks the treatment row until the transaction ends (PostgreSQL;
    SQLite ignores it). Use it before changing what ``doses_generated_until``
    describes, so a concurrent change or agenda read waits instead of working on
    the old value.
    """
    query = (
        select(Treatment)
        .options(joinedload(Treatment.medication))
        .where(Treatment.id == treatment_id, Treatment.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    if for_update:
        # Only the treatment: the medication is joined, not changed.
        query = query.with_for_update(of=Treatment)
    treatment = await db.scalar(query)
    if treatment is None:
        # 404 (no 403) para no revelar que existe en la cuenta de otra persona
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tratamiento no encontrado.",
        )
    return treatment


# Fields that decide WHEN the doses fall due. A change of ``times`` also rebuilds them.
_DOSE_FIELDS = ("frequency_hours", "start_date", "end_date")
# Fields a dose shows. The future doses read them from the treatment, so changing
# them needs no rebuild; the history keeps the old ones (``dose_service.fix_history``).
_SHOWN_FIELDS = ("medication_id", "quantity")


async def _replace_times(db: AsyncSession, treatment_id: int, times: list[time]) -> None:
    """Swap the stored times of a treatment for ``times``."""
    await db.execute(
        delete(TreatmentSchedule).where(TreatmentSchedule.treatment_id == treatment_id)
    )
    db.add_all(TreatmentSchedule(treatment_id=treatment_id, time_of_day=value) for value in times)


async def update_treatment(
    db: AsyncSession, user: User, treatment_id: int, data: TreatmentUpdate
) -> Treatment:
    """Modify the configuration of a treatment (HU09).

    Only the fields sent are changed. When the frequency or the times change they
    are checked together against the resulting frequency, and the future doses
    nobody registered yet are rebuilt (``dose_service.regenerate_doses``); the ones
    already recorded and the past ones are kept exactly as they were, including
    the medication and quantity they had. Nothing clinical is decided here: the
    backend only checks that the result is coherent.

    The treatment row is locked until the commit, like a schedule change: an agenda
    read extending the doses at the same time would otherwise add days with the
    old configuration.

    Raises:
        HTTPException: 404 when the treatment is missing or belongs to another
            account, or when the new medication is missing, foreign or deleted;
            409 when the treatment already finished.
    """
    treatment = await get_owned_treatment(db, user, treatment_id, for_update=True)
    if not treatment.is_active_on(account_today(user.timezone)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El tratamiento ya finalizó: no se puede modificar.",
        )

    changes = data.model_dump(exclude_unset=True)

    # Medications whose low-stock alert depends on this treatment (HU20).
    affected_medications = [treatment.medication]
    if "medication_id" in changes and changes["medication_id"] != treatment.medication_id:
        new_medication_id = changes["medication_id"]
        assert new_medication_id is not None
        affected_medications.append(await get_owned_medication(db, user, new_medication_id))

    # The duration rules are checked against the resulting state, so a partial
    # payload is valid as long as the treatment stays coherent.
    start_date = changes.get("start_date", treatment.start_date)
    end_date = changes.get("end_date", treatment.end_date)
    is_continuous = changes.get("is_continuous", treatment.is_continuous)
    if is_continuous and end_date is not None:
        raise validation_error(
            ("end_date",), "Un tratamiento continuo no puede tener fecha de finalización."
        )
    if not is_continuous and end_date is None:
        raise validation_error(
            ("end_date",), "Indicá una fecha de finalización o establecé que es continuo."
        )
    if end_date is not None and end_date < start_date:
        raise validation_error(
            ("end_date",), "La fecha de finalización no puede ser anterior a la de inicio."
        )

    # The times are checked against the resulting frequency (not the stored one),
    # so changing the frequency and the times together is valid in one step.
    frequency_hours = changes.get("frequency_hours", treatment.frequency_hours)
    if treatment.schedule_type == "as_needed":
        if frequency_hours is not None:
            raise validation_error(
                ("frequency_hours",), "Según necesidad no lleva frecuencia fija."
            )
        if changes.get("times"):
            raise validation_error(("times",), "Según necesidad no lleva horarios fijos.")
    elif frequency_hours is None:
        raise validation_error(("frequency_hours",), "Este campo no puede ser nulo.")
    previous_times = await dose_service.list_times(db, treatment.id)
    times = changes.get("times", previous_times)
    if (
        frequency_hours is not None
        and times
        and ("times" in changes or "frequency_hours" in changes)
    ):
        required = required_times_per_day(frequency_hours)
        if len(times) != required:
            raise validation_error(("times",), times_count_message(frequency_hours))
        spacing_problem = spacing_error(frequency_hours, times)
        if spacing_problem is not None:
            raise validation_error(("times",), spacing_problem)

    def changed(field: str) -> bool:
        return field in changes and changes[field] != getattr(treatment, field)

    if any(changed(field) for field in _SHOWN_FIELDS):
        # The days nobody opened had the old medication too: create their doses first.
        await dose_service.fill_unopened_days(db, user, treatment)
        await dose_service.fix_history(db, treatment)

    # The edit screen sends every field, the times included, even when only the
    # quantity changed: only a real change rebuilds the doses, so a postponed dose
    # keeps its new reminder.
    times_changed = "times" in changes and sorted(times) != sorted(previous_times)
    rule_changed = any(changed(field) for field in _DOSE_FIELDS)
    period_changed = changed("start_date") or changed("end_date")

    previous_rule = dose_service.DoseRule.of(treatment)
    for field, value in changes.items():
        if field != "times":
            setattr(treatment, field, value)

    if times_changed:
        await _replace_times(db, treatment.id, times)

    if period_changed:
        await dose_service.drop_unregistered_outside_period(db, user, treatment)

    # Rebuild only when something that decides the due instants changed and there
    # are times to schedule; without a schedule there is nothing to regenerate.
    if times and (times_changed or rule_changed):
        await dose_service.regenerate_doses(
            db,
            user,
            treatment,
            previous_times=previous_times,
            times=times,
            previous_rule=previous_rule,
        )

    # Medication, quantity or end date decide the doses the stock covers: open or
    # close the alert of the old and the new medication in this transaction (HU20).
    # Flush first: production sessions intentionally disable autoflush.
    await db.flush()
    for medication in affected_medications:
        await stock_service.sync_medication(db, user, medication)

    record_audit(
        db,
        AuditAction.TREATMENT_UPDATED,
        user_id=user.id,
        resource_type="treatment",
        resource_id=treatment.id,
    )
    await db.commit()
    return await get_owned_treatment(db, user, treatment.id)
