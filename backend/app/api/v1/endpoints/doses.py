from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.core.timezone import account_today, account_zone, as_utc
from app.schemas.dose import DayDosesRead, DoseRead
from app.schemas.medication import MedicationRead
from app.services import dose_service

router = APIRouter(prefix="/doses", tags=["Tomas"])

MIN_AGENDA_DATE = date(1900, 1, 1)
MAX_AGENDA_DATE = date(2100, 12, 31)


@router.get("", response_model=DayDosesRead)
async def list_day_doses(
    db: DbSession,
    current_user: CurrentUser,
    day: Annotated[
        date | None,
        Query(
            alias="date",
            ge=MIN_AGENDA_DATE,
            le=MAX_AGENDA_DATE,
            description="Día a consultar (AAAA-MM-DD). Por defecto, hoy en la zona de la cuenta.",
        ),
    ] = None,
) -> DayDosesRead:
    """Tomas de un día, en orden cronológico (HU08).

    Las tomas pendientes de generar hasta ese día se generan en esta consulta.
    Ninguna toma pasa sola a «omitida»: empiezan y siguen «no registrada» hasta
    que la persona registra qué pasó.
    """
    zone = account_zone(current_user.timezone)
    selected = day or account_today(current_user.timezone)
    agenda = await dose_service.list_day_doses(db, current_user, selected)
    return DayDosesRead(
        date=selected,
        timezone=zone.key,
        available_until=dose_service.lookahead_limit(current_user),
        doses=[
            DoseRead(
                id=item.dose.id,
                treatment_id=item.treatment.id,
                scheduled_at=as_utc(item.dose.scheduled_at),
                local_time=as_utc(item.dose.scheduled_at).astimezone(zone).strftime("%H:%M"),
                status=item.dose.status,
                medication=MedicationRead.model_validate(item.medication),
                quantity=item.treatment.quantity,
            )
            for item in agenda
        ],
    )
