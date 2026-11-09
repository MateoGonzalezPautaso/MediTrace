"""What a summary would include (HU25).

The person chooses categories (``SummaryCategories``) and can leave medications
out. The preview reads only the chosen categories and drops every row of an
excluded medication: its treatments and its dose counts too. It never writes
anything about the summary and shares nothing; generating one is HU26.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, time, timedelta
from typing import Any

from sqlalchemy import ColumnElement, and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import account_zone, end_of_day, local_today, start_of_day, utc_now
from app.models.dose import Dose, DoseStatus
from app.models.medication import Medication
from app.models.treatment import Treatment, active_treatment_clause
from app.models.treatment_schedule import TreatmentSchedule
from app.models.user import User
from app.schemas.summary import (
    SummaryDoseCounts,
    SummaryDoseHistory,
    SummaryMedication,
    SummaryMedicationChoice,
    SummaryPerson,
    SummaryPreview,
    SummarySelection,
    SummaryTreatment,
)
from app.services import dose_service
from app.services.dose_service import DOSE_INSTANT, DOSE_MEDICATION_ID

# «Tratamientos finalizados recientes»: the ones that ended within these days.
RECENT_TREATMENTS_DAYS = 90
# «Registro de tomas»: these closed days, up to yesterday.
DOSE_HISTORY_DAYS = 30
# A summary is something to read: no section lists more than this.
MAX_SECTION_ROWS = 100


@dataclass(frozen=True)
class _Named:
    """A row of a section with the medication it names, to drop it if excluded."""

    medication: Medication
    item: SummaryMedication | SummaryTreatment | SummaryDoseCounts


def _medication(medication: Medication) -> SummaryMedication:
    return SummaryMedication(name=medication.name, presentation=medication.presentation)


async def _current_medications(db: AsyncSession, user_id: uuid.UUID) -> list[_Named]:
    medications = await db.scalars(
        select(Medication)
        .where(Medication.user_id == user_id, Medication.deleted_at.is_(None))
        .order_by(Medication.name, Medication.id)
        .limit(MAX_SECTION_ROWS)
    )
    return [_Named(medication, _medication(medication)) for medication in medications]


async def _treatments(
    db: AsyncSession,
    user_id: uuid.UUID,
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
            .where(Treatment.user_id == user_id, *conditions)
            .order_by(*order)
            .limit(MAX_SECTION_ROWS)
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
    db: AsyncSession, user_id: uuid.UUID, start: date, end: date, zone_name: str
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
            .order_by(Medication.name, Medication.id)
            .limit(MAX_SECTION_ROWS)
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


async def preview(db: AsyncSession, user: User, selection: SummarySelection) -> SummaryPreview:
    """What a summary with ``selection`` would include now, for the account only.

    Reads only the chosen categories and writes nothing about the summary. The
    dose history fills missing doses when consent is current, as the history
    screen does. Otherwise it counts only the stored doses.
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
    if categories.dose_history:
        generation_limited_by_consent = not await dose_service.extend_doses(db, user, history_end)

    sections: dict[str, list[_Named]] = {}
    if categories.current_medications:
        sections["current_medications"] = await _current_medications(db, user_id)
    if categories.active_treatments:
        sections["active_treatments"] = await _treatments(
            db, user_id, active_treatment_clause(today)
        )
    if categories.recent_treatments:
        sections["recent_treatments"] = await _treatments(
            db,
            user_id,
            Treatment.is_continuous.is_(False),
            Treatment.end_date < today,
            Treatment.end_date >= today - timedelta(days=RECENT_TREATMENTS_DAYS),
            newest_first=True,
        )
    history_start = today - timedelta(days=DOSE_HISTORY_DAYS)
    if categories.dose_history:
        sections["dose_history"] = await _dose_counts(
            db, user_id, history_start, history_end, zone_name
        )

    mentioned: dict[int, Medication] = {}
    for rows in sections.values():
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

    def kept(name: str) -> list[Any]:
        return [row.item for row in sections[name] if row.medication.id not in excluded]

    result = SummaryPreview(
        today=today,
        timezone=zone.key,
        selection=selection,
        medications=medications,
        personal_data=SummaryPerson(full_name=full_name) if categories.personal_data else None,
        current_medications=(
            kept("current_medications") if "current_medications" in sections else None
        ),
        active_treatments=kept("active_treatments") if "active_treatments" in sections else None,
        recent_treatments=kept("recent_treatments") if "recent_treatments" in sections else None,
        dose_history=(
            SummaryDoseHistory(
                start_date=history_start,
                end_date=history_end,
                generation_limited_by_consent=generation_limited_by_consent,
                medications=kept("dose_history"),
            )
            if "dose_history" in sections
            else None
        ),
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
