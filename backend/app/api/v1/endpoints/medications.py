from typing import Annotated

from fastapi import APIRouter, File, Query, Response, UploadFile, status

from app.api.deps import (
    ConsentedUser,
    CurrentUser,
    DbSession,
    ResourceId,
    enforce_rate_limit,
)
from app.core.config import get_settings
from app.core.database import release_connection
from app.core.rate_limit import RateLimitRule
from app.schemas.catalog import MedicationFromCatalog
from app.schemas.medication import MedicationCreate, MedicationRead, MedicationUpdate
from app.schemas.medication_scan import MedicationScanRead
from app.services import medication_scan_service, medication_service
from app.services.ocr_service import MAX_IMAGE_BYTES

router = APIRouter(prefix="/medications", tags=["Medicamentos"])

# Reading stays available after revoking the consent; writing requires it (403).
_WRITE_RESPONSES: dict[int | str, dict[str, str]] = {
    401: {"description": "Falta el token de acceso."},
    403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
}


@router.post(
    "",
    response_model=MedicationRead,
    status_code=status.HTTP_201_CREATED,
    responses={
        **_WRITE_RESPONSES,
        409: {"description": "Ya existe un medicamento con ese nombre y presentación."},
    },
)
async def create_medication(
    data: MedicationCreate, db: DbSession, current_user: ConsentedUser
) -> MedicationRead:
    medication = await medication_service.create_medication(db, current_user, data)
    return MedicationRead.model_validate(medication)


@router.get("", response_model=list[MedicationRead])
async def list_medications(
    db: DbSession,
    current_user: CurrentUser,
    limit: Annotated[int | None, Query(ge=1, le=200)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[MedicationRead]:
    """Lista el catálogo propio, sin los medicamentos eliminados.

    Sin ``limit`` devuelve todos, como antes de agregar la paginación.
    """
    medications = await medication_service.list_medications(
        db, current_user, limit=limit, offset=offset
    )
    return [MedicationRead.model_validate(m) for m in medications]


@router.post("/from-catalog", response_model=MedicationRead, status_code=201,
             responses=_WRITE_RESPONSES)
async def add_from_catalog(
    data: MedicationFromCatalog, response: Response, db: DbSession,
    current_user: ConsentedUser,
) -> MedicationRead:
    medication, created = await medication_service.add_from_catalog(
        db, current_user, data.catalog_medication_id
    )
    if not created:
        response.status_code = status.HTTP_200_OK
    return MedicationRead.model_validate(medication)


@router.get("/{medication_id}", response_model=MedicationRead)
async def get_medication(
    medication_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> MedicationRead:
    medication = await medication_service.get_owned_medication(db, current_user, medication_id)
    return MedicationRead.model_validate(medication)


@router.patch(
    "/{medication_id}",
    response_model=MedicationRead,
    responses={
        **_WRITE_RESPONSES,
        409: {"description": "Está en un tratamiento activo o quedaría duplicado."},
    },
)
async def update_medication(
    medication_id: ResourceId, data: MedicationUpdate, db: DbSession, current_user: ConsentedUser
) -> MedicationRead:
    medication = await medication_service.update_medication(db, current_user, medication_id, data)
    return MedicationRead.model_validate(medication)


@router.delete(
    "/{medication_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        **_WRITE_RESPONSES,
        409: {"description": "Está en un tratamiento activo."},
    },
)
async def delete_medication(
    medication_id: ResourceId, db: DbSession, current_user: ConsentedUser
) -> Response:
    """Saca el medicamento del catálogo.

    Si lo usan tratamientos finalizados, el historial lo sigue mostrando.
    """
    await medication_service.delete_medication(db, current_user, medication_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

def _scan_rule() -> RateLimitRule:
    settings = get_settings()
    return RateLimitRule(settings.ocr_rate_limit, settings.ocr_rate_window_seconds)


@router.post(
    "/scan-photo",
    response_model=MedicationScanRead,
    responses={
        **_WRITE_RESPONSES,
        413: {"description": "La foto pesa más de 5 MB."},
        415: {"description": "Formato distinto de JPG, PNG o WEBP."},
        422: {"description": "Foto ilegible o sin datos reconocibles."},
        429: {"description": "Demasiados intentos seguidos."},
        503: {"description": "El OCR no está disponible."},
    },
)
async def scan_medication_photo(
    db: DbSession,
    current_user: ConsentedUser,
    photo: Annotated[UploadFile, File(description="Foto de la caja (JPG, PNG o WEBP).")],
) -> MedicationScanRead:
    """Propone nombre y presentación a partir de una foto del envase.

    No registra nada: la persona revisa la propuesta y recién ahí crea el
    medicamento con `POST /medications`. La foto no se guarda.
    """
    enforce_rate_limit("ocr", str(current_user.id), _scan_rule())
    # Read one byte past the limit so the OCR service can answer 413 without
    # loading an arbitrarily large upload in memory.
    data = await photo.read(MAX_IMAGE_BYTES + 1)
    # The OCR can take tens of seconds: no database connection is held meanwhile.
    await release_connection(db)
    return await medication_scan_service.scan_photo(db, data)
