import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import ConsentedUser, CurrentUser, DbSession
from app.schemas.summary import (
    GeneratedSummaryListItem,
    GeneratedSummaryRead,
    SummaryPreview,
    SummarySelection,
)
from app.services import summary_service

router = APIRouter(prefix="/summaries", tags=["Resúmenes"])


@router.post(
    "/preview",
    response_model=SummaryPreview,
    responses={
        401: {"description": "Falta el token de acceso."},
        422: {"description": "La selección no es válida."},
    },
)
async def preview_summary(
    selection: SummarySelection, db: DbSession, current_user: CurrentUser
) -> SummaryPreview:
    """Muestra qué incluiría un resumen con esta selección, antes de generarlo (HU25).

    Solo entra lo que elegiste: una categoría que no se envía queda afuera y ni
    siquiera se lee. Quitar un medicamento quita también sus tratamientos y su
    registro de tomas. No genera, no guarda y no comparte ningún resumen.
    Si elegiste el registro de tomas, se completan las faltantes con consentimiento vigente.
    """
    return await summary_service.preview(db, current_user, selection)


@router.post(
    "",
    response_model=GeneratedSummaryRead,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        422: {"description": "La selección no es válida o no incluiría información."},
    },
)
async def generate_summary(
    selection: SummarySelection, db: DbSession, current_user: ConsentedUser
) -> GeneratedSummaryRead:
    """Genera una versión inmutable del resumen con la selección elegida (HU26).

    Solo incluye lo seleccionado, con el mismo orden de la vista previa. No completa
    tomas faltantes ni modifica tratamientos, medicamentos ni historial: solo guarda
    la versión generada y su evento de auditoría. Si la selección no incluiría
    información, responde 422.
    """
    return await summary_service.generate(db, current_user, selection)


@router.get("", response_model=list[GeneratedSummaryListItem])
async def list_summaries(
    db: DbSession,
    current_user: CurrentUser,
    limit: Annotated[int | None, Query(ge=1, le=200)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[GeneratedSummaryListItem]:
    """Lista las versiones generadas por la cuenta, la más nueva primero (HU26)."""
    return await summary_service.list_summaries(
        db, current_user.id, limit=limit, offset=offset
    )


@router.get(
    "/{summary_id}",
    response_model=GeneratedSummaryRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        404: {"description": "No existe o es de otra cuenta."},
    },
)
async def get_summary(
    summary_id: uuid.UUID, db: DbSession, current_user: CurrentUser
) -> GeneratedSummaryRead:
    """Devuelve una versión generada de la cuenta (HU26)."""
    return await summary_service.get_owned_summary(db, current_user.id, summary_id)
