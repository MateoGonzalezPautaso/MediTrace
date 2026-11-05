"""HU19: stock movements belong to the dose transaction, never to its reminders."""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import utc_now
from app.models.audit import AuditAction
from app.models.dose import Dose
from app.models.medication import Medication
from app.models.user import User
from app.services import stock_service
from app.services.audit_service import record_audit

MAX_STOCK = Decimal("999999999.999")


async def _lock_medication(db: AsyncSession, user: User, medication_id: int) -> Medication:
    # Refresh a medication already loaded by the agenda join: after waiting for
    # the lock its in-memory stock may belong to an older transaction.
    medication = await db.scalar(
        select(Medication)
        .where(Medication.id == medication_id, Medication.user_id == user.id)
        # FOR NO KEY UPDATE serializes stock changes without conflicting with
        # FK key-share locks held by concurrent as-needed inserts.
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )
    assert medication is not None  # protected by the treatment/dose foreign keys
    return medication


async def _record_change(db: AsyncSession, user: User, medication: Medication) -> None:
    medication.stock_updated_at = utc_now()
    record_audit(
        db,
        AuditAction.MEDICATION_STOCK_ADJUSTED,
        user_id=user.id,
        resource_type="medication",
        resource_id=medication.id,
    )
    # Alert state and stock commit together with the registration. Flush first:
    # production sessions intentionally disable autoflush.
    await db.flush()
    await stock_service.sync_medication(db, user, medication)


async def deduct(
    db: AsyncSession, user: User, dose: Dose, medication_id: int, quantity: Decimal
) -> None:
    """Remove available units once; an intake remains reportable with zero stock."""
    medication = await _lock_medication(db, user, medication_id)
    # Fix the effective medication/quantity now, including an early registration.
    dose.medication_id = medication_id
    dose.quantity = quantity
    dose.stock_deducted_quantity = Decimal("0")
    if medication.stock_quantity is None:
        return
    deducted = min(medication.stock_quantity, quantity)
    if deducted > 0:
        medication.stock_quantity -= deducted
        dose.stock_deducted_quantity = deducted
        await _record_change(db, user, medication)


async def restore(db: AsyncSession, user: User, dose: Dose) -> None:
    """Undo only this dose's actual movement, never a pre-HU19 registration."""
    deducted = dose.stock_deducted_quantity
    if deducted == 0:
        return
    assert dose.medication_id is not None
    medication = await _lock_medication(db, user, dose.medication_id)
    dose.stock_deducted_quantity = Decimal("0")
    # Removing the stock manually means it is unknown again; do not infer it.
    if medication.stock_quantity is None:
        return
    restored = min(MAX_STOCK, medication.stock_quantity + deducted)
    if restored != medication.stock_quantity:
        medication.stock_quantity = restored
        await _record_change(db, user, medication)
