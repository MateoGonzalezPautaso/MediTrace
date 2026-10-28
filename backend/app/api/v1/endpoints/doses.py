from datetime import date
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query

from app.api.deps import ConsentedUser, CurrentUser, DbSession, ResourceId
from app.core.timezone import account_today, account_zone, as_utc
from app.schemas.dose import (
    MAX_HISTORY_OFFSET,
    AsNeededDoseCreate,
    DayDosesRead,
    DosePostpone,
    DoseRead,
    DoseSkip,
    HistoryDosesRead,
)
from app.schemas.medication import MedicationRead
from app.services import dose_service

router = APIRouter(prefix="/doses", tags=["Tomas"])


MIN_AGENDA_DATE = date(1900, 1, 1)
MAX_AGENDA_DATE = date(2100, 12, 31)


def _to_read(item: dose_service.AgendaDose, zone: ZoneInfo) -> DoseRead:
    scheduled_at = as_utc(item.dose.scheduled_at) if item.dose.scheduled_at else None
    occurred_at = as_utc(item.dose.occurred_at) if item.dose.occurred_at else None
    instant = scheduled_at or occurred_at
    assert instant is not None
    return DoseRead(
        id=item.dose.id,
        treatment_id=item.treatment.id,
        scheduled_at=scheduled_at,
        occurred_at=occurred_at,
        local_time=instant.astimezone(zone).strftime("%H:%M"),
        status=item.dose.status,
        registered_at=as_utc(item.dose.registered_at) if item.dose.registered_at else None,
        skip_reason=item.dose.skip_reason,
        skip_note=item.dose.skip_note,
        medication=MedicationRead.model_validate(item.medication),
        quantity=item.quantity,
        remind_at=as_utc(item.dose.postponed_until) if item.dose.postponed_until else None,
    )


@router.post("/as-needed", response_model=DoseRead, status_code=201)
async def register_as_needed(
    payload: AsNeededDoseCreate, db: DbSession, current_user: ConsentedUser
) -> DoseRead:
    item = await dose_service.register_as_needed(db, current_user, payload)
    return _to_read(item, account_zone(current_user.timezone))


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
        today=account_today(current_user.timezone),
        timezone=zone.key,
        available_until=dose_service.lookahead_limit(current_user),
        doses=[_to_read(item, zone) for item in agenda],
    )


@router.get(
    "/history",
    response_model=HistoryDosesRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        422: {"description": "El período o los parámetros de paginación no son válidos."},
    },
)
async def list_history_doses(
    db: DbSession,
    current_user: CurrentUser,
    start_date: Annotated[
        date,
        Query(
            ge=MIN_AGENDA_DATE,
            le=MAX_AGENDA_DATE,
            description="Primer día del período, inclusive, en la zona de la cuenta (AAAA-MM-DD).",
        ),
    ],
    end_date: Annotated[
        date,
        Query(
            ge=MIN_AGENDA_DATE,
            le=MAX_AGENDA_DATE,
            description="Último día del período, inclusive, en la zona de la cuenta (AAAA-MM-DD).",
        ),
    ],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=MAX_HISTORY_OFFSET)] = 0,
) -> HistoryDosesRead:
    """Historial y resumen de días cerrados, por fecha programada (HU15–HU16).

    Solo admite días anteriores a hoy en la zona de la cuenta. Completa faltantes
    con consentimiento vigente; sin él solo lee lo ya guardado.
    Los estados son autorreportes: una toma no registrada nunca se supone omitida.
    """
    history = await dose_service.list_history_doses(
        db, current_user, start_date, end_date, limit=limit, offset=offset
    )
    zone = account_zone(current_user.timezone)
    return HistoryDosesRead(
        start_date=start_date,
        end_date=end_date,
        today=history.today,
        last_selectable_date=history.last_selectable_date,
        summary=history.summary,
        timezone=zone.key,
        available_until=history.available_until,
        generation_limited_by_consent=history.generation_limited_by_consent,
        doses=[_to_read(item, zone) for item in history.doses],
        limit=limit,
        offset=offset,
        has_more=history.has_more,
    )


@router.post(
    "/{dose_id}/taken",
    response_model=DoseRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        404: {"description": "La toma no existe o es de otra cuenta."},
        409: {"description": "La toma ya está registrada como realizada o es de un día posterior."},
    },
)
async def register_taken(
    dose_id: ResourceId, db: DbSession, current_user: ConsentedUser
) -> DoseRead:
    """Registra la toma como realizada (HU12), con la hora del registro.

    Es un autorreporte: la app no verifica la ingesta.
    """
    item = await dose_service.register_taken(db, current_user, dose_id)
    return _to_read(item, account_zone(current_user.timezone))


@router.post(
    "/{dose_id}/skipped",
    response_model=DoseRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        404: {"description": "La toma no existe o es de otra cuenta."},
        409: {"description": "La toma ya está registrada como omitida o es de un día posterior."},
        422: {"description": "Motivo inválido o texto libre sin el motivo «Otro»."},
    },
)
async def register_skipped(
    dose_id: ResourceId, db: DbSession, current_user: ConsentedUser, payload: DoseSkip | None = None
) -> DoseRead:
    """Registra la toma como omitida (HU14), con un motivo opcional.

    Solo la persona registra una omisión: el sistema nunca marca sola una toma
    sin registro. Una toma omitida no cuenta como realizada.
    """
    skip = payload or DoseSkip()
    item = await dose_service.register_skipped(
        db, current_user, dose_id, reason=skip.reason, note=skip.note
    )
    return _to_read(item, account_zone(current_user.timezone))


@router.post(
    "/{dose_id}/postpone",
    response_model=DoseRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        404: {"description": "La toma no existe o es de otra cuenta."},
        409: {"description": "La toma ya está registrada como realizada u omitida."},
        422: {"description": "El recordatorio no es posterior a la toma o pasa de 24 horas."},
    },
)
async def postpone_dose(
    dose_id: ResourceId, payload: DosePostpone, db: DbSession, current_user: ConsentedUser
) -> DoseRead:
    """Pospone una toma y fija cuándo volver a recordarla (HU13).

    La toma queda «pospuesta» y **no** se registra como realizada. Se puede
    posponer antes de la hora o después de recibir el recordatorio, y volver a
    posponer para mover el aviso.
    """
    item = await dose_service.postpone_dose(db, current_user, dose_id, payload)
    return _to_read(item, account_zone(current_user.timezone))
