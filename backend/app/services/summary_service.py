"""What a summary would include (HU25) and how a generated version is stored (HU26).

The person chooses categories (``SummaryCategories``) and can leave medications
out. The preview reads only the chosen categories and drops every row of an
excluded medication: its treatments and its dose counts too. It never writes
anything about the summary and shares nothing. Generation stores the resolved
content as an immutable version and never changes the account's treatments or
dose history; sharing it is HU27.
"""

import uuid
from collections import defaultdict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date, time, timedelta
from functools import partial
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, and_, case, func, select, true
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
from app.models.dose import Dose, DoseStatus
from app.models.medication import Medication
from app.models.summary import SUMMARY_FORMAT_VERSION, GeneratedSummary
from app.models.treatment import Treatment, active_treatment_clause
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.summary import (
    GeneratedSummaryListItem,
    GeneratedSummaryRead,
    SummaryCategory,
    SummaryDoseCounts,
    SummaryDoseHistory,
    SummaryMedication,
    SummaryMedicationChoice,
    SummaryPerson,
    SummaryPreview,
    SummarySelection,
    SummarySnapshot,
    SummaryTreatment,
)
from app.services import dose_service
from app.services.audit_service import record_audit
from app.services.dose_service import DOSE_INSTANT, DOSE_MEDICATION_ID

# «Tratamientos finalizados recientes»: the ones that ended within these days.
RECENT_TREATMENTS_DAYS = 90
# «Registro de tomas»: these closed days, up to yesterday.
DOSE_HISTORY_DAYS = 30
# A summary is something to read: no section lists more than this. The excluded
# medications are left out in the query, before the limit, so they never take the
# place of one that stays; a section that had more says so (``truncated_sections``).
MAX_SECTION_ROWS = 100


# Reads one section: the rows of the medications that ``which`` selects, at most ``limit``.
_SectionReader = Callable[[ColumnElement[bool], int], Awaitable[list["_Named"]]]


@dataclass(frozen=True)
class _Named:
    """A row of a section with the medication it names, to drop it if excluded."""

    medication: Medication
    item: SummaryMedication | SummaryTreatment | SummaryDoseCounts


def _medication(medication: Medication) -> SummaryMedication:
    return SummaryMedication(name=medication.name, presentation=medication.presentation)


async def _current_medications(
    db: AsyncSession, user_id: uuid.UUID, which: ColumnElement[bool], limit: int
) -> list[_Named]:
    medications = await db.scalars(
        select(Medication)
        .where(Medication.user_id == user_id, Medication.deleted_at.is_(None), which)
        .order_by(Medication.name, Medication.id)
        .limit(limit)
    )
    return [_Named(medication, _medication(medication)) for medication in medications]


async def _treatments(
    db: AsyncSession,
    user_id: uuid.UUID,
    which: ColumnElement[bool],
    limit: int,
    *conditions: ColumnElement[bool],
    newest_first: bool = False,
) -> list[_Named]:
    order = (
        (Treatment.end_date.desc(), Medication.name, Treatment.id)
        if newest_first
        else (Medication.name, Treatment.id)
    )
    rows = (
        await db.execute(
            select(Treatment, Medication)
            .join(Medication, Medication.id == Treatment.medication_id)
            .where(Treatment.user_id == user_id, which, *conditions)
            .order_by(*order)
            .limit(limit)
        )
    ).all()
    times_of: defaultdict[int, list[time]] = defaultdict(list)
    if rows:
        schedule = await db.execute(
            select(TreatmentSchedule.treatment_id, TreatmentSchedule.time_of_day)
            .where(TreatmentSchedule.treatment_id.in_([treatment.id for treatment, _ in rows]))
            .order_by(TreatmentSchedule.time_of_day)
        )
        for treatment_id, time_of_day in schedule:
            times_of[treatment_id].append(time_of_day)
    return [
        _Named(
            medication,
            SummaryTreatment(
                medication_name=medication.name,
                presentation=medication.presentation,
                quantity=treatment.quantity,
                schedule_type=treatment.schedule_type,
                frequency_hours=treatment.frequency_hours,
                times=[value.strftime("%H:%M") for value in times_of[treatment.id]],
                start_date=treatment.start_date,
                end_date=treatment.end_date,
                is_continuous=treatment.is_continuous,
            ),
        )
        for treatment, medication in rows
    ]


async def _dose_counts(
    db: AsyncSession,
    user_id: uuid.UUID,
    which: ColumnElement[bool],
    limit: int,
    start: date,
    end: date,
    zone_name: str,
) -> list[_Named]:
    """How many doses of each medication ended up in each state, by local day.

    Same days as the history (HU15): a dose counts on the day it was due, or on
    the day it was declared for one taken as needed.
    """
    zone = account_zone(zone_name)
    counts = (
        select(
            DOSE_MEDICATION_ID.label("medication_id"),
            *[
                func.coalesce(func.sum(case((Dose.status == state.value, 1), else_=0)), 0).label(
                    state.value
                )
                for state in DoseStatus
            ],
        )
        .select_from(Dose)
        .join(Treatment, Dose.treatment_id == Treatment.id)
        .where(
            Dose.user_id == user_id,
            DOSE_INSTANT >= start_of_day(start, zone),
            DOSE_INSTANT < end_of_day(end, zone),
        )
        .group_by(DOSE_MEDICATION_ID)
        .subquery()
    )
    rows = (
        await db.execute(
            select(counts, Medication)
            .join(
                Medication,
                and_(Medication.id == counts.c.medication_id, Medication.user_id == user_id),
            )
            .where(which)
            .order_by(Medication.name, Medication.id)
            .limit(limit)
        )
    ).all()
    return [
        _Named(
            row.Medication,
            SummaryDoseCounts(
                medication_name=row.Medication.name,
                presentation=row.Medication.presentation,
                **{state.value: row._mapping[state.value] for state in DoseStatus},
            ),
        )
        for row in rows
    ]


async def preview(
    db: AsyncSession,
    user: User,
    selection: SummarySelection,
    *,
    complete_doses: bool = True,
) -> SummaryPreview:
    """What a summary with ``selection`` would include now, for the account only.

    Reads only the chosen categories and writes nothing about the summary. With
    ``complete_doses``, the dose history fills missing doses when consent is
    current, as the history screen does; otherwise it counts only the stored doses,
    which is what generation does to leave the history untouched.
    """
    # Plain values: generating the doses may commit, which expires the user.
    user_id = user.id
    full_name = user.full_name
    zone_name = user.timezone
    zone = account_zone(zone_name)
    today = local_today(zone, utc_now())
    categories = selection.categories
    excluded = set(selection.excluded_medication_ids)

    history_end = today - timedelta(days=1)
    generation_limited_by_consent = False
    if categories.dose_history and complete_doses:
        generation_limited_by_consent = not await dose_service.extend_doses(db, user, history_end)

    history_start = today - timedelta(days=DOSE_HISTORY_DAYS)
    readers: dict[SummaryCategory, _SectionReader] = {}
    if categories.current_medications:
        readers[SummaryCategory.CURRENT_MEDICATIONS] = partial(_current_medications, db, user_id)
    if categories.active_treatments:
        readers[SummaryCategory.ACTIVE_TREATMENTS] = lambda which, limit: _treatments(
            db, user_id, which, limit, active_treatment_clause(today)
        )
    if categories.recent_treatments:
        readers[SummaryCategory.RECENT_TREATMENTS] = lambda which, limit: _treatments(
            db,
            user_id,
            which,
            limit,
            Treatment.is_continuous.is_(False),
            Treatment.end_date < today,
            Treatment.end_date >= today - timedelta(days=RECENT_TREATMENTS_DAYS),
            newest_first=True,
        )
    if categories.dose_history:
        readers[SummaryCategory.DOSE_HISTORY] = lambda which, limit: _dose_counts(
            db, user_id, which, limit, history_start, history_end, zone_name
        )

    sections: dict[SummaryCategory, list[_Named]] = {}
    truncated: list[SummaryCategory] = []
    mentioned: dict[int, Medication] = {}
    kept_clause = Medication.id.not_in(excluded) if excluded else true()
    for category, read in readers.items():
        rows = await read(kept_clause, MAX_SECTION_ROWS + 1)
        if len(rows) > MAX_SECTION_ROWS:
            truncated.append(category)
            rows = rows[:MAX_SECTION_ROWS]
        sections[category] = rows
        if excluded:
            # The excluded ones are still offered, to include them again.
            rows = rows + await read(Medication.id.in_(excluded), MAX_SECTION_ROWS)
        for row in rows:
            mentioned.setdefault(row.medication.id, row.medication)
    medications = [
        SummaryMedicationChoice(
            id=medication.id,
            name=medication.name,
            presentation=medication.presentation,
            included=medication.id not in excluded,
        )
        for medication in sorted(mentioned.values(), key=lambda value: (value.name, value.id))
    ]

    def kept(category: SummaryCategory) -> list[Any] | None:
        if category not in sections:
            return None
        return [row.item for row in sections[category]]

    history = kept(SummaryCategory.DOSE_HISTORY)
    result = SummaryPreview(
        today=today,
        timezone=zone.key,
        selection=selection,
        medications=medications,
        personal_data=SummaryPerson(full_name=full_name) if categories.personal_data else None,
        current_medications=kept(SummaryCategory.CURRENT_MEDICATIONS),
        active_treatments=kept(SummaryCategory.ACTIVE_TREATMENTS),
        recent_treatments=kept(SummaryCategory.RECENT_TREATMENTS),
        dose_history=(
            SummaryDoseHistory(
                start_date=history_start,
                end_date=history_end,
                generation_limited_by_consent=generation_limited_by_consent,
                medications=history,
            )
            if history is not None
            else None
        ),
        truncated_sections=truncated,
        is_empty=True,
    )
    result.is_empty = result.personal_data is None and not any(
        (
            result.current_medications,
            result.active_treatments,
            result.recent_treatments,
            result.dose_history.medications if result.dose_history else None,
        )
    )
    return result


def _snapshot(result: SummaryPreview) -> SummarySnapshot:
    """The preview's sections, without the selection or the medication choices."""
    return SummarySnapshot(
        today=result.today,
        timezone=result.timezone,
        personal_data=result.personal_data,
        current_medications=result.current_medications,
        active_treatments=result.active_treatments,
        recent_treatments=result.recent_treatments,
        dose_history=result.dose_history,
        truncated_sections=result.truncated_sections,
    )


def _read(summary: GeneratedSummary) -> GeneratedSummaryRead:
    """A stored version as the API returns it."""
    content = SummarySnapshot.model_validate(summary.content)
    return GeneratedSummaryRead(
        id=summary.id,
        version=summary.version,
        format_version=summary.format_version,
        generated_at=as_utc(summary.generated_at),
        selection=SummarySelection.model_validate(summary.selection),
        **content.model_dump(),
    )


async def generate(
    db: AsyncSession, user: User, selection: SummarySelection
) -> GeneratedSummaryRead:
    """Store an immutable version of the summary with ``selection``.

    Generation is read-only with respect to the account's health data: it does not
    complete missing doses and never touches treatments or registered doses. The
    only writes are the new version and its audit event, committed together.

    Raises:
        HTTPException: 422 when the selection would produce an empty summary.
    """
    user_id = user.id
    result = await preview(db, user, selection, complete_doses=False)
    if result.is_empty:
        raise validation_error(
            ("categories",),
            "Con esta selección el resumen no tendría información. Elegí al menos una "
            "categoría con datos o incluí algún medicamento.",
        )

    # Serialize the next version of this account; the unique constraint is the
    # last line of defence if two requests ever race past the row lock.
    await db.execute(select(User.id).where(User.id == user_id).with_for_update())
    latest = await db.scalar(
        select(func.coalesce(func.max(GeneratedSummary.version), 0)).where(
            GeneratedSummary.user_id == user_id
        )
    )
    summary = GeneratedSummary(
        id=uuid.uuid4(),
        user_id=user_id,
        version=(latest or 0) + 1,
        format_version=SUMMARY_FORMAT_VERSION,
        generated_at=utc_now(),
        selection=selection.model_dump(mode="json"),
        content=_snapshot(result).model_dump(mode="json"),
    )
    db.add(summary)
    record_audit(
        db,
        AuditAction.SUMMARY_GENERATED,
        user_id=user_id,
        resource_type="summary",
        resource_id=summary.id,
    )
    await db.commit()
    return _read(summary)


async def list_summaries(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    limit: int | None = None,
    offset: int = 0,
) -> list[GeneratedSummaryListItem]:
    """The account's generated versions, newest first. ``limit`` None returns all."""
    query = (
        select(GeneratedSummary)
        .where(GeneratedSummary.user_id == user_id)
        .order_by(GeneratedSummary.version.desc())
        .offset(offset)
    )
    if limit is not None:
        query = query.limit(limit)
    summaries = await db.scalars(query)
    return [
        GeneratedSummaryListItem(
            id=summary.id,
            version=summary.version,
            generated_at=as_utc(summary.generated_at),
            categories=SummarySelection.model_validate(summary.selection).categories.chosen(),
        )
        for summary in summaries
    ]


async def get_owned_summary(
    db: AsyncSession, user_id: uuid.UUID, summary_id: uuid.UUID
) -> GeneratedSummaryRead:
    """One generated version of the account, or 404 as if it did not exist."""
    summary = await db.scalar(
        select(GeneratedSummary).where(
            GeneratedSummary.id == summary_id,
            GeneratedSummary.user_id == user_id,
        )
    )
    if summary is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resumen no encontrado.",
        )
    return _read(summary)
