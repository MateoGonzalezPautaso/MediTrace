from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, case, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.audit import AuditAction
from app.models.medication import Medication
from app.models.treatment import Treatment
from app.models.user import User
from app.schemas.treatment import TreatmentCreate, TreatmentStatusFilter
from app.services.audit_service import record_audit
from app.services.medication_service import get_owned_medication


def _active_clause() -> ColumnElement[bool]:
    """Misma regla que Treatment.is_active, expresada en SQL."""
    return or_(Treatment.is_continuous.is_(True), Treatment.end_date >= date.today())


async def create_treatment(db: AsyncSession, user: User, data: TreatmentCreate) -> Treatment:
    """Create a treatment for a live medication of the account.

    Returns it with the medication loaded, the same shape the detail returns.

    Raises:
        HTTPException: 404 when the medication is missing, foreign or deleted.
    """
    await get_owned_medication(db, user, data.medication_id)
    treatment = Treatment(user_id=user.id, **data.model_dump())
    db.add(treatment)
    # The audit event needs the generated id, which only exists after the insert.
    await db.flush()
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
    if status_filter is TreatmentStatusFilter.ACTIVE:
        query = query.where(_active_clause())
    elif status_filter is TreatmentStatusFilter.FINISHED:
        query = query.where(~_active_clause())

    # Activos primero; dentro de cada grupo, por nombre de medicamento.
    query = query.order_by(case((_active_clause(), 0), else_=1), Medication.name, Treatment.id)
    query = query.offset(offset)
    if limit is not None:
        query = query.limit(limit)
    result = await db.scalars(query)
    return list(result.unique())


async def get_owned_treatment(db: AsyncSession, user: User, treatment_id: int) -> Treatment:
    treatment = await db.scalar(
        select(Treatment)
        .options(joinedload(Treatment.medication))
        .where(Treatment.id == treatment_id, Treatment.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    if treatment is None:
        # 404 (no 403) para no revelar que existe en la cuenta de otra persona
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tratamiento no encontrado.",
        )
    return treatment
