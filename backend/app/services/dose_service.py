"""Doses generated from the treatments (HU08) and the agenda of a day.

A continuous treatment has no end, so its doses cannot all be stored. They are
materialized by windows instead, and ``Treatment.doses_generated_until`` records
how far each treatment got:

* Setting the times (``schedule_service``) generates the next
  ``DOSE_GENERATION_DAYS`` days. The first time it starts at the beginning of
  today, so the doses of earlier today can still be registered; nothing is
  generated for the days before the schedule existed.
* Changing the times replaces only the future doses nobody took or skipped yet
  (a postponed future dose goes too: its time no longer exists). Past doses and
  the ones with a record are left as they are.
* Changing the medication or the quantity of a treatment (HU09) fixes the old
  values on its past and registered doses (``fix_history``), so the history
  keeps what was indicated then. The rest follow the treatment.
* Reading the agenda of a day or the history of a period extends the window up to
  the requested end day (at most ``DOSE_LOOKAHEAD_DAYS`` ahead), from where it
  stopped. A person who did not open
  the app for a while still finds those days with their doses "no registrada".

The system never decides a dose was skipped: every dose starts and stays
``not_registered`` until the person registers what happened (HU12–HU14).
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import and_, case, delete, func, or_, select, true, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import validation_error
from app.core.timezone import (
    account_zone,
    as_utc,
    end_of_day,
    local_today,
    start_of_day,
    utc_now,
)
from app.models.audit import AuditAction
from app.models.dose import Dose, DoseStatus, SkipReason
from app.models.medication import Medication
from app.models.treatment import Treatment
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.dose import (
    EARLY_REGISTRATION_MINUTES,
    MAX_POSTPONE_MINUTES,
    AsNeededDoseCreate,
    DoseHistoryCounts,
    DoseHistorySummary,
    DosePostpone,
)
from app.services import dose_stock_service
from app.services.audit_service import record_audit
from app.services.consent_service import get_consent_status
from app.tasks.dose_calculator import dose_instants

# Days ahead generated when the times of a treatment are set.
DOSE_GENERATION_DAYS = 14
# How far ahead the agenda may ask for doses. Further days come back empty, so
# browsing to a far year does not store thousands of rows.
DOSE_LOOKAHEAD_DAYS = 90

DOSE_NOT_FOUND_DETAIL = "Toma no encontrada."
FUTURE_DOSE_DETAIL = (
    "Todavía no podés registrar esta toma: se habilita una hora antes de su horario. "
    "Mientras tanto, podés posponerla."
)
ALREADY_TAKEN_DETAIL = "Esta toma ya está registrada como realizada."
ALREADY_SKIPPED_DETAIL = "Esta toma ya está registrada como omitida."
ALREADY_REGISTERED_DETAIL = "Esta toma ya está registrada, no se puede posponer."
REMIND_AT_TOO_EARLY_DETAIL = (
    "El nuevo recordatorio tiene que ser posterior al horario de la toma y a este momento."
)
REMIND_AT_TOO_LATE_DETAIL = "Solo se puede posponer hasta 24 horas."


@dataclass(frozen=True)
class AgendaDose:
    """A dose with its treatment and the medication it shows: the one fixed on the
    dose when the treatment changed it, otherwise the treatment's."""

    dose: Dose
    treatment: Treatment
    medication: Medication

    @property
    def quantity(self) -> Decimal:
        return self.dose.quantity if self.dose.quantity is not None else self.treatment.quantity


@dataclass(frozen=True)
class DoseHistoryPage:
    """A history page with its continuation and dose-generation consent state."""

    today: date
    last_selectable_date: date
    available_until: date
    summary: DoseHistorySummary
    doses: list[AgendaDose]
    has_more: bool
    generation_limited_by_consent: bool


@dataclass(frozen=True)
class DoseRule:
    """What decides when a treatment's doses fall due, besides its times."""

    start_date: date
    end_date: date | None
    frequency_hours: int

    @classmethod
    def of(cls, treatment: Treatment) -> "DoseRule":
        return cls(treatment.start_date, treatment.end_date, treatment.frequency_hours)


# The medication and quantity a dose shows: its own once fixed, otherwise the
# treatment's. The agenda and the reminders (HU11) use the same ones.
DOSE_MEDICATION_ID = func.coalesce(Dose.medication_id, Treatment.medication_id)
DOSE_QUANTITY = func.coalesce(Dose.quantity, Treatment.quantity)
DOSE_INSTANT = func.coalesce(Dose.scheduled_at, Dose.occurred_at)


def _horizon(zone: ZoneInfo, days: int, now: datetime) -> datetime:
    """End of the day that is ``days`` after today, in the account's zone."""
    return end_of_day(local_today(zone, now) + timedelta(days=days), zone)


def lookahead_limit(user: User, now: datetime | None = None) -> date:
    """Last day of the account's calendar for which doses are generated on demand."""
    zone = account_zone(user.timezone)
    return local_today(zone, now) + timedelta(days=DOSE_LOOKAHEAD_DAYS)


async def list_times(db: AsyncSession, treatment_id: int) -> list[time]:
    result = await db.scalars(
        select(TreatmentSchedule.time_of_day).where(TreatmentSchedule.treatment_id == treatment_id)
    )
    return list(result)


async def _materialize(
    db: AsyncSession,
    treatment: Treatment,
    times: list[time],
    zone: ZoneInfo,
    since: datetime,
    until: datetime,
    rule: DoseRule | None = None,
    covered: list[datetime] | None = None,
) -> None:
    """Add the doses of ``[since, until)`` that are not stored yet.

    ``rule`` defaults to the treatment's current one. An instant closer than half
    the interval to one of ``covered`` is the same turn as that dose, so it is not
    added.
    """
    rule = rule or DoseRule.of(treatment)
    if treatment.schedule_type == "as_needed":
        return
    instants = dose_instants(
        start_date=rule.start_date,
        end_date=rule.end_date,
        frequency_hours=rule.frequency_hours,
        times=times,
        zone=zone,
        since=since,
        until=until,
    )
    if not instants:
        return
    existing = await db.scalars(
        select(Dose.scheduled_at).where(
            Dose.treatment_id == treatment.id,
            Dose.scheduled_at >= instants[0],
            Dose.scheduled_at <= instants[-1],
        )
    )
    stored = {as_utc(value) for value in existing}
    half_turn = timedelta(hours=rule.frequency_hours) / 2
    db.add_all(
        Dose(user_id=treatment.user_id, treatment_id=treatment.id, scheduled_at=instant)
        for instant in instants
        if instant not in stored
        and not any(abs(instant - other) < half_turn for other in covered or ())
    )


async def regenerate_doses(
    db: AsyncSession,
    user: User,
    treatment: Treatment,
    *,
    previous_times: list[time],
    times: list[time],
    previous_rule: DoseRule | None = None,
) -> None:
    """Bring the doses in line with new times. Does not commit.

    Called in the same transaction that replaces the times, so a failure leaves
    both as they were. ``previous_rule`` is the frequency and period the treatment
    had before the change (HU09); the days nobody opened since the last window are
    filled with it and ``previous_times``, as they were scheduled then.
    """
    zone = account_zone(user.timezone)
    now = utc_now()
    generated_until = (
        as_utc(treatment.doses_generated_until) if treatment.doses_generated_until else None
    )
    until = _horizon(zone, DOSE_GENERATION_DAYS, now)

    if generated_until is None:
        since = start_of_day(local_today(zone, now), zone)
    else:
        # Days nobody looked at since the last window still had the old times.
        if generated_until < now:
            await _materialize(
                db, treatment, previous_times, zone, generated_until, now, previous_rule
            )
        # A future dose that was only postponed has no record yet: its time is
        # gone with the old schedule, so it goes too instead of staying as a
        # duplicate next to the new dose of that turn (and getting its reminder).
        await db.execute(
            delete(Dose).where(
                Dose.treatment_id == treatment.id,
                Dose.status.in_((DoseStatus.NOT_REGISTERED, DoseStatus.POSTPONED)),
                Dose.scheduled_at >= now,
            )
        )
        since = now
        until = max(until, generated_until)

    # A dose registered a bit ahead of its time (at most an hour, see
    # ``_ensure_due_soon``) already covers its turn: the new times must not add
    # another dose for it, nor its reminder.
    registered_ahead = [
        as_utc(instant)
        for instant in await db.scalars(
            select(Dose.scheduled_at).where(
                Dose.treatment_id == treatment.id,
                Dose.status.in_((DoseStatus.TAKEN, DoseStatus.SKIPPED)),
                Dose.scheduled_at >= now,
            )
        )
    ]
    await _materialize(db, treatment, times, zone, since, until, covered=registered_ahead)
    treatment.doses_generated_until = until


async def fill_unopened_days(db: AsyncSession, user: User, treatment: Treatment) -> None:
    """Add the doses already due that nobody generated yet. Does not commit.

    Doses are generated when the agenda is read, so after weeks without opening it
    the days in between have no doses. Called before the treatment changes its
    medication or quantity (HU09): those days had the old ones, and their doses
    must exist to keep them (``fix_history``).
    """
    if treatment.doses_generated_until is None:
        return
    generated_until = as_utc(treatment.doses_generated_until)
    now = utc_now()
    if generated_until >= now:
        return
    times = await list_times(db, treatment.id)
    await _materialize(
        db, treatment, times, account_zone(user.timezone), generated_until, now
    )
    await db.flush()
    treatment.doses_generated_until = now


async def drop_unregistered_outside_period(
    db: AsyncSession, user: User, treatment: Treatment
) -> None:
    """Delete the doses without a record outside the treatment's period. Does not commit.

    When the period gets shorter (a past end date, a later start), those doses
    did not belong to the treatment: leaving them «No registrada» would count them
    as missed in the history. The ones the person registered stay.
    """
    zone = account_zone(user.timezone)
    outside = [Dose.scheduled_at < start_of_day(treatment.start_date, zone)]
    if treatment.end_date is not None:
        outside.append(Dose.scheduled_at >= end_of_day(treatment.end_date, zone))
    await db.execute(
        delete(Dose).where(
            Dose.treatment_id == treatment.id,
            Dose.status.in_((DoseStatus.NOT_REGISTERED, DoseStatus.POSTPONED)),
            or_(*outside),
        )
    )


async def extend_doses(db: AsyncSession, user: User, through: date) -> bool:
    """Generate the doses of every treatment of the account up to ``through``.

    Runs on reads, so it skips the writing when the consent is not standing: the
    agenda then shows what was already generated. Two requests extending at the
    same time are serialized by the row lock on PostgreSQL; the unique constraint
    of ``doses`` backs it, and the loser just reads what the other one stored. A
    schedule change takes the same lock (``schedule_service.replace_schedule``),
    so this never extends a treatment with times that are being replaced.

    Returns whether consent allowed generation, even if the window was already
    current. The history uses this to distinguish missing consent from an empty
    period, without fetching the consent state a second time.
    """
    consent = await get_consent_status(db, user.id)
    if not (consent.granted and consent.is_current_version):
        return False

    zone = account_zone(user.timezone)
    now = utc_now()
    target = min(end_of_day(through, zone), _horizon(zone, DOSE_LOOKAHEAD_DAYS, now))
    has_times = (
        select(TreatmentSchedule.id).where(TreatmentSchedule.treatment_id == Treatment.id).exists()
    )
    treatments = list(
        await db.scalars(
            select(Treatment)
            .where(
                Treatment.user_id == user.id,
                Treatment.schedule_type == "fixed",
                or_(
                    Treatment.doses_generated_until < target,
                    # Times saved before doses existed (migration 0003).
                    and_(Treatment.doses_generated_until.is_(None), has_times),
                ),
            )
            .with_for_update()
            # After waiting for the lock, read the values the other transaction
            # committed, not the ones this session may already hold.
            .execution_options(populate_existing=True)
        )
    )
    if not treatments:
        return True
    # The times of all of them in one query.
    times_of: defaultdict[int, list[time]] = defaultdict(list)
    rows = await db.execute(
        select(TreatmentSchedule.treatment_id, TreatmentSchedule.time_of_day).where(
            TreatmentSchedule.treatment_id.in_([treatment.id for treatment in treatments])
        )
    )
    for treatment_id, time_of_day in rows:
        times_of[treatment_id].append(time_of_day)
    for treatment in treatments:
        since = (
            as_utc(treatment.doses_generated_until)
            if treatment.doses_generated_until is not None
            else start_of_day(local_today(zone, now), zone)
        )
        await _materialize(db, treatment, times_of[treatment.id], zone, since, target)
        treatment.doses_generated_until = max(since, target)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
    return True


async def list_day_doses(db: AsyncSession, user: User, day: date) -> list[AgendaDose]:
    """The doses of ``day`` (account's calendar), oldest first.

    Includes the doses of treatments whose medication was deleted from the
    catalog afterwards: the history keeps them.
    """
    await extend_doses(db, user, day)
    zone = account_zone(user.timezone)
    rows = await db.execute(
        select(Dose, Treatment, Medication)
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .join(Medication, DOSE_MEDICATION_ID == Medication.id)
        .where(
            Dose.user_id == user.id,
            DOSE_INSTANT >= start_of_day(day, zone),
            DOSE_INSTANT < end_of_day(day, zone),
        )
        .order_by(DOSE_INSTANT, Medication.name, Dose.id)
    )
    return [AgendaDose(dose, treatment, medication) for dose, treatment, medication in rows]


async def list_history_doses(
    db: AsyncSession,
    user: User,
    start_date: date,
    end_date: date,
    *,
    limit: int,
    offset: int,
) -> DoseHistoryPage:
    """One database snapshot of global counts and a page of closed-day doses.

    Filter by scheduled or manually declared local day, regardless of later registrations.
    The aggregate survives an empty page, including offsets beyond the result.
    """
    zone = account_zone(user.timezone)
    today = local_today(zone, utc_now())
    last_selectable_date = today - timedelta(days=1)
    if start_date > end_date:
        raise validation_error(
            ("end_date",),
            "La fecha de finalización no puede ser anterior a la fecha de inicio.",
            location="query",
        )
    for field, value in (("start_date", start_date), ("end_date", end_date)):
        if value > last_selectable_date:
            raise validation_error(
                (field,),
                "Elegí días cerrados: hasta ayer, en la zona horaria de tu cuenta.",
                location="query",
            )

    generation_allowed = await extend_doses(db, user, end_date)
    filtered = (
        select(Dose.id, Dose.status, DOSE_INSTANT.label("instant"))
        .where(
            Dose.user_id == user.id,
            DOSE_INSTANT >= start_of_day(start_date, zone),
            DOSE_INSTANT < end_of_day(end_date, zone),
        )
        .cte("history_doses")
    )
    totals = select(*[
        func.coalesce(func.sum(case((filtered.c.status == state, 1), else_=0)), 0)
        .label(state.value)
        for state in DoseStatus
    ]).cte("history_totals")
    page = (
        select(filtered.c.id)
        .order_by(filtered.c.instant.desc(), filtered.c.id.desc())
        .limit(limit + 1).offset(offset).cte("history_page")
    )
    rows = (await db.execute(
        select(*totals.c, Dose, Treatment, Medication)
        .select_from(totals)
        .outerjoin(page, true())
        .outerjoin(Dose, Dose.id == page.c.id)
        .outerjoin(Treatment, Dose.treatment_id == Treatment.id)
        .outerjoin(Medication, DOSE_MEDICATION_ID == Medication.id)
        .order_by(DOSE_INSTANT.desc(), Dose.id.desc())
    )).all()
    counts = DoseHistoryCounts(
        **{state.value: rows[0]._mapping[state.value] for state in DoseStatus}
    )
    doses = [
        AgendaDose(row.Dose, row.Treatment, row.Medication)
        for row in rows if row.Dose is not None
    ]
    return DoseHistoryPage(
        today=today,
        last_selectable_date=last_selectable_date,
        available_until=today + timedelta(days=DOSE_LOOKAHEAD_DAYS),
        summary=DoseHistorySummary(total=sum(counts.model_dump().values()), counts=counts),
        doses=doses[:limit],
        has_more=len(doses) > limit,
        generation_limited_by_consent=not generation_allowed,
    )


async def get_owned_dose(
    db: AsyncSession, user: User, dose_id: int, *, for_update: bool = False
) -> AgendaDose:
    """A dose of the account with its treatment and medication.

    ``for_update`` locks the dose row until the transaction ends (PostgreSQL;
    SQLite ignores it). Every registration takes it, so two actions on the same
    dose (taken and postponed sent at once) run one after the other, and the
    second one sees what the first stored instead of overwriting it.

    Raises:
        HTTPException: 404 when it does not exist or belongs to another account,
            the same answer for both so nothing is revealed.
    """
    query = (
        select(Dose, Treatment, Medication)
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .join(Medication, DOSE_MEDICATION_ID == Medication.id)
        .where(Dose.id == dose_id, Dose.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    if for_update:
        query = query.with_for_update(of=Dose)
    row = (await db.execute(query)).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=DOSE_NOT_FOUND_DETAIL)
    dose, treatment, medication = row
    return AgendaDose(dose, treatment, medication)


def _ensure_due_soon(dose: Dose) -> None:
    """A dose can be registered from ``EARLY_REGISTRATION_MINUTES`` before its time.

    Taking it a bit early is common; registering what happened with a dose hours
    ahead would be a guess, not a record. It also keeps a schedule change simple:
    a dose registered early is at most an hour ahead (``regenerate_doses``).
    """
    if dose.scheduled_at is None:
        raise HTTPException(409, "Una toma según necesidad ya es un registro realizado.")
    opens = as_utc(dose.scheduled_at) - timedelta(minutes=EARLY_REGISTRATION_MINUTES)
    if utc_now() < opens:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=FUTURE_DOSE_DETAIL)


async def register_taken(db: AsyncSession, user: User, dose_id: int) -> AgendaDose:
    """Record that the person took the dose (HU12), with the time of the record.

    The time is the server's, not one sent by the client, so a record cannot be
    backdated. It is a self-report: nothing here checks the intake.

    Raises:
        HTTPException: 404 for a missing or foreign dose; 409 when it is already
            registered as taken or is more than an hour ahead.
    """
    item = await get_owned_dose(db, user, dose_id, for_update=True)
    if item.dose.status == DoseStatus.TAKEN:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_TAKEN_DETAIL)
    _ensure_due_soon(item.dose)
    item.dose.status = DoseStatus.TAKEN.value
    item.dose.postponed_until = None
    item.dose.registered_at = utc_now()
    # A dose registered as skipped by mistake keeps no reason once taken.
    item.dose.skip_reason = None
    item.dose.skip_note = None
    await dose_stock_service.deduct(db, user, item.dose, item.medication.id, item.quantity)
    record_audit(
        db, AuditAction.DOSE_TAKEN, user_id=user.id, resource_type="dose", resource_id=item.dose.id
    )
    await db.commit()
    return item


async def register_skipped(
    db: AsyncSession,
    user: User,
    dose_id: int,
    *,
    reason: SkipReason | None,
    note: str | None,
) -> AgendaDose:
    """Record that the person skipped the dose (HU14), with an optional reason.

    Only the person does this: the system never turns a dose without a record
    into a skipped one. A skipped dose is not taken, so registering it replaces
    an earlier «taken» record. The reason is what the person chose; nothing here
    interprets it.

    Raises:
        HTTPException: 404 for a missing or foreign dose; 409 when it is already
            registered as skipped or is more than an hour ahead.
    """
    item = await get_owned_dose(db, user, dose_id, for_update=True)
    if item.dose.status == DoseStatus.SKIPPED:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_SKIPPED_DETAIL)
    _ensure_due_soon(item.dose)
    await dose_stock_service.restore(db, user, item.dose)
    item.dose.status = DoseStatus.SKIPPED.value
    item.dose.postponed_until = None
    item.dose.registered_at = utc_now()
    item.dose.skip_reason = None if reason is None else reason.value
    item.dose.skip_note = note
    # The audit keeps the action only: the reason is health information.
    record_audit(
        db,
        AuditAction.DOSE_SKIPPED,
        user_id=user.id,
        resource_type="dose",
        resource_id=item.dose.id,
    )
    await db.commit()
    return item


async def postpone_dose(
    db: AsyncSession, user: User, dose_id: int, payload: DosePostpone
) -> AgendaDose:
    """Postpone a dose (HU13): it is not registered as taken, and gets a new reminder.

    Works before the dose is due and after the notification, and can be repeated to
    move the reminder. The dose is never registered as taken.

    Raises:
        HTTPException: 404 for a missing or foreign dose; 409 when it is already
            taken or skipped.
        BusinessValidationError: 422 at ``remind_at`` when the reminder is not after
            the dose or is more than 24 hours away.
    """
    item = await get_owned_dose(db, user, dose_id, for_update=True)
    dose = item.dose
    if dose.status not in (DoseStatus.NOT_REGISTERED, DoseStatus.POSTPONED):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=ALREADY_REGISTERED_DETAIL)

    now = utc_now()
    base = max(now, as_utc(dose.scheduled_at))
    if payload.remind_at is not None:
        remind_at = as_utc(payload.remind_at)
        if remind_at <= base:
            raise validation_error(("remind_at",), REMIND_AT_TOO_EARLY_DETAIL)
        if remind_at - base > timedelta(minutes=MAX_POSTPONE_MINUTES):
            raise validation_error(("remind_at",), REMIND_AT_TOO_LATE_DETAIL)
    else:
        assert payload.minutes is not None  # the schema requires one of the two
        remind_at = base + timedelta(minutes=payload.minutes)

    dose.status = DoseStatus.POSTPONED.value
    dose.postponed_until = remind_at
    dose.registered_at = now
    record_audit(
        db, AuditAction.DOSE_POSTPONED, user_id=user.id, resource_type="dose", resource_id=dose.id
    )
    await db.commit()
    return item


async def register_as_needed(
    db: AsyncSession, user: User, payload: AsNeededDoseCreate
) -> AgendaDose:
    """Record a self-reported intake, preserving its medication and quantity.

    The request key makes a retry after a lost response safe. The treatment lock
    serializes registrations and edits of the same treatment on PostgreSQL.
    """
    from app.services.treatment_service import get_owned_treatment

    treatment = await get_owned_treatment(db, user, payload.treatment_id, for_update=True)
    existing = await db.scalar(
        select(Dose).where(
            Dose.user_id == user.id, Dose.client_request_id == payload.client_request_id
        )
    )
    occurred_at = as_utc(payload.occurred_at)
    if existing is not None:
        if (
            existing.treatment_id != treatment.id
            or existing.quantity != payload.quantity
            or as_utc(existing.occurred_at) != occurred_at
        ):
            raise HTTPException(409, "Este identificador ya se utilizó para otro registro.")
        return await get_owned_dose(db, user, existing.id)
    if treatment.schedule_type != "as_needed":
        raise validation_error(("treatment_id",), "Elegí un tratamiento según necesidad.")
    zone = account_zone(user.timezone)
    day = occurred_at.astimezone(zone).date()
    if occurred_at > utc_now():
        raise validation_error(("occurred_at",), "No podés registrar una toma en el futuro.")
    if day < treatment.start_date or (treatment.end_date is not None and day > treatment.end_date):
        raise validation_error(
            ("occurred_at",), "La toma debe estar dentro del período del tratamiento."
        )
    dose = Dose(
        user_id=user.id,
        treatment_id=treatment.id,
        scheduled_at=None,
        occurred_at=occurred_at,
        client_request_id=payload.client_request_id,
        status=DoseStatus.TAKEN.value,
        registered_at=utc_now(),
        medication_id=treatment.medication_id,
        quantity=payload.quantity,
    )
    db.add(dose)
    await db.flush()
    await dose_stock_service.deduct(db, user, dose, treatment.medication_id, payload.quantity)
    record_audit(
        db, AuditAction.DOSE_AS_NEEDED, user_id=user.id, resource_type="dose", resource_id=dose.id
    )
    await db.commit()
    return await get_owned_dose(db, user, dose.id)


async def fix_history(db: AsyncSession, treatment: Treatment) -> None:
    """Fix the treatment's current medication and quantity on its history. Does not commit.

    Called before the treatment changes them (HU09). The history is every dose
    already due and every dose registered as taken or skipped, even ahead of its
    time; a dose fixed earlier keeps the values it got then. The future doses
    without a record keep following the treatment.
    """
    now = utc_now()
    await db.execute(
        update(Dose)
        .where(
            Dose.treatment_id == treatment.id,
            Dose.medication_id.is_(None),
            or_(
                Dose.scheduled_at < now,
                Dose.status.in_((DoseStatus.TAKEN, DoseStatus.SKIPPED)),
            ),
        )
        .values(medication_id=treatment.medication_id, quantity=treatment.quantity)
        .execution_options(synchronize_session=False)
    )
