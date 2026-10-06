from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.medication import Medication
from app.models.user import User
from app.schemas.medication import MedicationCreate, MedicationUpdate


async def get_owned_medication(db: AsyncSession, user: User, medication_id: int) -> Medication:
    medication = await db.scalar(
        select(Medication).where(Medication.id == medication_id, Medication.user_id == user.id)
    )
    if medication is None:
        # 404 (not 403) so we don't reveal that it exists for another user
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medicamento no encontrado.",
        )
    return medication


async def _has_active_treatment(db: AsyncSession, medication_id: int) -> bool:
    """A treatment is active if it is continuous or has not reached its end date yet."""
    try:
        # TODO: pasar a import normal (arriba del archivo) cuando exista el modelo Treatment.
        from app.models.treatment import Treatment
    except ImportError:
        return False  # todavía no hay tratamientos: ningún medicamento está en uso

    active_id = await db.scalar(
        select(Treatment.id)
        .where(
            Treatment.medication_id == medication_id,
            or_(Treatment.is_continuous.is_(True), Treatment.end_date >= date.today()),
        )
        .limit(1)
    )
    return active_id is not None


async def create_medication(db: AsyncSession, user: User, data: MedicationCreate) -> Medication:
    medication = Medication(user_id=user.id, **data.model_dump())
    db.add(medication)
    await db.commit()
    await db.refresh(medication)
    return medication


async def list_medications(db: AsyncSession, user: User) -> list[Medication]:
    result = await db.scalars(
        select(Medication).where(Medication.user_id == user.id).order_by(Medication.name)
    )
    return list(result)


async def update_medication(
    db: AsyncSession, user: User, medication_id: int, data: MedicationUpdate
) -> Medication:
    medication = await get_owned_medication(db, user, medication_id)
    if await _has_active_treatment(db, medication.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede editar un medicamento utilizado en un tratamiento activo.",
        )
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(medication, field, value)
    await db.commit()
    await db.refresh(medication)
    return medication


async def delete_medication(db: AsyncSession, user: User, medication_id: int) -> None:
    medication = await get_owned_medication(db, user, medication_id)
    if await _has_active_treatment(db, medication.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede eliminar un medicamento utilizado en un tratamiento activo.",
        )
    try:
        await db.delete(medication)
        await db.commit()
    except IntegrityError:
        # Finished treatments still reference it (FK is RESTRICT) -> keep the history
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede eliminar un medicamento con historial de tratamientos.",
        ) from None
