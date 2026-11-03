from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import account_today
from app.models.audit import AuditAction
from app.models.dose import Dose
from app.models.medication import Medication
from app.models.treatment import Treatment, active_treatment_clause
from app.models.user import User
from app.schemas.catalog import CatalogSnapshotRead
from app.schemas.medication import MedicationCreate, MedicationUpdate
from app.services.audit_service import record_audit
from app.services.catalog_service import get_catalog_medication
from app.services import stock_service


MEDICATION_NOT_FOUND_DETAIL = "Medicamento no encontrado."
DUPLICATE_MEDICATION_DETAIL = (
    "Ya tenés un medicamento cargado con ese nombre y esa presentación."
)


def _is_live() -> ColumnElement[bool]:
    """Medications still in the catalog, i.e. not soft-deleted."""
    return Medication.deleted_at.is_(None)


async def get_owned_medication(
    db: AsyncSession,
    user: User,
    medication_id: int,
    *,
    for_update: bool = False,
) -> Medication:
    """Return a live medication of the account.

    ``for_update`` locks the row so two stock changes do not overlap (HU18); on
    SQLite the clause is ignored, as in the other services.

    Raises:
        HTTPException: 404 when it does not exist, belongs to another account, or
            was deleted. The three cases answer the same so nothing is revealed.
    """
    query = select(Medication).where(
        Medication.id == medication_id,
        Medication.user_id == user.id,
        _is_live(),
    )
    if for_update:
        query = query.with_for_update()
    medication = await db.scalar(query)
    if medication is None:
        # 404 (not 403) so we don't reveal that it exists for another user
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=MEDICATION_NOT_FOUND_DETAIL,
        )
    return medication


async def _has_active_treatment(db: AsyncSession, user: User, medication_id: int) -> bool:
    """A treatment is active if it is continuous or has not reached its end date yet.

    "Yet" is read on the account's calendar, not the server's.
    """
    active_id = await db.scalar(
        select(Treatment.id)
        .where(
            Treatment.medication_id == medication_id,
            active_treatment_clause(account_today(user.timezone)),
        )
        .limit(1)
    )
    return active_id is not None


async def _has_any_treatment(db: AsyncSession, medication_id: int) -> bool:
    """Whether a treatment uses it, or the history of a dose names it (HU09)."""
    treatment_id = await db.scalar(
        select(Treatment.id).where(Treatment.medication_id == medication_id).limit(1)
    )
    if treatment_id is not None:
        return True
    dose_id = await db.scalar(select(Dose.id).where(Dose.medication_id == medication_id).limit(1))
    return dose_id is not None


def _duplicate_conflict() -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE_MEDICATION_DETAIL)


async def _ensure_not_duplicated(
    db: AsyncSession,
    user: User,
    name: str,
    presentation: str,
    *,
    exclude_id: int | None = None,
) -> None:
    """Refuse a second live medication with the same name and presentation.

    The comparison ignores case. A partial unique index enforces the same rule
    in the database, which covers two requests racing past this check.
    """
    query = select(Medication.id).where(
        Medication.user_id == user.id,
        _is_live(),
        Medication.catalog_medication_id.is_(None),
        func.lower(Medication.name) == name.lower(),
        func.lower(Medication.presentation) == presentation.lower(),
    )
    if exclude_id is not None:
        query = query.where(Medication.id != exclude_id)
    if await db.scalar(query.limit(1)) is not None:
        raise _duplicate_conflict()


def _record(db: AsyncSession, action: AuditAction, user: User, medication_id: int) -> None:
    record_audit(
        db, action, user_id=user.id, resource_type="medication", resource_id=medication_id
    )


async def _flush_or_conflict(db: AsyncSession) -> None:
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise _duplicate_conflict() from None


async def _commit_or_conflict(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise _duplicate_conflict() from None


async def create_medication(db: AsyncSession, user: User, data: MedicationCreate) -> Medication:
    await _ensure_not_duplicated(db, user, data.name, data.presentation)
    values = data.model_dump()
    stock_quantity = values.pop("stock_quantity")
    medication = Medication(
        user_id=user.id,
        stock_quantity=stock_quantity,
        # The stock starts informed only if the person gave a quantity at creation.
        stock_updated_at=datetime.now(timezone.utc) if stock_quantity is not None else None,
        **values,
    )
    db.add(medication)
    # The audit event needs the generated id, which only exists after the insert.
    await _flush_or_conflict(db)
    _record(db, AuditAction.MEDICATION_CREATED, user, medication.id)
    await _commit_or_conflict(db)
    await db.refresh(medication)
    return medication


async def list_medications(
    db: AsyncSession,
    user: User,
    *,
    limit: int | None = None,
    offset: int = 0,
) -> list[Medication]:
    """Return the live catalog of the account, by name.

    ``limit`` None returns every row, which is what clients got before paging.
    """
    query = (
        select(Medication)
        .where(Medication.user_id == user.id, _is_live())
        .order_by(Medication.name, Medication.id)
        .offset(offset)
    )
    if limit is not None:
        query = query.limit(limit)
    result = await db.scalars(query)
    return list(result)


async def update_medication(
    db: AsyncSession, user: User, medication_id: int, data: MedicationUpdate
) -> Medication:
    personal_fields = {"stock_quantity", "low_stock_threshold"}
    medication = await get_owned_medication(
        db, user, medication_id, for_update=bool(personal_fields & data.model_fields_set)
    )
    changes = data.model_dump(exclude_unset=True)
    # Stock and threshold are personal: they can change even with an active treatment
    # or a catalog medication (HU18, HU20).
    stock_sent = "stock_quantity" in changes
    profile_changes = {
        field: value for field, value in changes.items() if field not in personal_fields
    }
    if profile_changes:
        if medication.catalog_medication_id is not None:
            raise HTTPException(
                status_code=409,
                detail="Los datos del catálogo son de solo lectura. "
                "Cargá un medicamento manual para usar otros datos.",
            )
        if await _has_active_treatment(db, user, medication.id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="No se puede editar un medicamento utilizado en un tratamiento activo.",
            )
        await _ensure_not_duplicated(
            db,
            user,
            profile_changes.get("name", medication.name),
            profile_changes.get("presentation", medication.presentation),
            exclude_id=medication.id,
        )
        for field, value in profile_changes.items():
            setattr(medication, field, value)
        _record(db, AuditAction.MEDICATION_UPDATED, user, medication.id)

    stock_changed = stock_sent and changes["stock_quantity"] != medication.stock_quantity
    if stock_changed:
        _set_stock(medication, changes["stock_quantity"])
        _record(db, AuditAction.MEDICATION_STOCK_UPDATED, user, medication.id)
    threshold_changed = (
        "low_stock_threshold" in changes
        and changes["low_stock_threshold"] != medication.low_stock_threshold
    )
    if threshold_changed:
        medication.low_stock_threshold = changes["low_stock_threshold"]
    if stock_changed or threshold_changed:
        # Opens or closes the alert right away, in the same transaction (HU20).
        await stock_service.sync_medication(db, user, medication)
    await _commit_or_conflict(db)
    await db.refresh(medication)
    return medication


def _set_stock(medication: Medication, quantity: Decimal | None) -> None:
    """Set the stock and the instant it was informed; both or neither (HU18)."""
    medication.stock_quantity = quantity
    medication.stock_updated_at = (
        datetime.now(timezone.utc) if quantity is not None else None
    )


async def add_from_catalog(
    db: AsyncSession, user: User, catalog_medication_id: int
) -> tuple[Medication, bool]:
    """Copy identifying data once; importing a new catalog never changes this copy."""
    item = await get_catalog_medication(db, catalog_medication_id)
    owned_query = select(Medication).where(
        Medication.user_id == user.id,
        Medication.catalog_medication_id == item.id,
        _is_live(),
    )
    existing = await db.scalar(owned_query)
    if existing is not None:
        return existing, False
    snapshot = CatalogSnapshotRead(
        source_code=item.source_code, laboratory=item.laboratory,
        pharmaceutical_form=item.pharmaceutical_form, presentation=item.presentation,
        composition=item.composition, composition_is_truncated=item.composition_is_truncated,
        barcode=item.barcode, source_url=item.import_batch.source_url,
        extracted_on=item.import_batch.extracted_on, import_batch_id=item.import_batch_id,
    )
    medication = Medication(
        user_id=user.id, name=item.name,
        presentation=" · ".join((item.pharmaceutical_form, item.composition, item.presentation)),
        catalog_medication_id=item.id, catalog_snapshot=snapshot.model_dump(mode="json"),
    )
    db.add(medication)
    try:
        await db.flush()
        _record(db, AuditAction.MEDICATION_CREATED, user, medication.id)
        await db.commit()
    except IntegrityError:
        await db.rollback()
        existing = await db.scalar(owned_query)
        if existing is None:
            raise _duplicate_conflict() from None
        return existing, False
    await db.refresh(medication)
    return medication, True


async def delete_medication(db: AsyncSession, user: User, medication_id: int) -> None:
    """Remove a medication from the catalog of the account.

    * Used by an active treatment: refused with 409 (HU04).
    * Used only by finished treatments, or named by the history of a dose fixed
      when its treatment changed medication (HU09): soft delete. ``deleted_at`` is
      stamped, the row stays so the history keeps its name and presentation.
    * Not used by any treatment: deleted for real, nothing needs it any more and
      keeping health data without a purpose goes against data minimisation.

    From the API both outcomes look the same: 204, and the medication is gone
    from the catalog, from GET/PATCH/DELETE by id and from new treatments.
    """
    medication = await get_owned_medication(db, user, medication_id)
    await _ensure_no_active_treatment(db, user, medication.id)
    if not await _has_any_treatment(db, medication.id):
        try:
            await db.delete(medication)
            _record(db, AuditAction.MEDICATION_DELETED, user, medication_id)
            await db.commit()
            return
        except IntegrityError:
            # A treatment was created for it in the meantime (the foreign key is
            # RESTRICT): fall back to the soft delete that keeps the history.
            await db.rollback()
            medication = await get_owned_medication(db, user, medication_id)
            await _ensure_no_active_treatment(db, user, medication.id)

    medication.deleted_at = datetime.now(timezone.utc)
    _record(db, AuditAction.MEDICATION_DELETED, user, medication.id)
    await db.commit()


async def _ensure_no_active_treatment(db: AsyncSession, user: User, medication_id: int) -> None:
    if await _has_active_treatment(db, user, medication_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede eliminar un medicamento utilizado en un tratamiento activo.",
        )
