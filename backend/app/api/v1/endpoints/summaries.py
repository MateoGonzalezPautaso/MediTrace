from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.schemas.summary import SummaryPreview, SummarySelection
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
