from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import ConsentedUser, CurrentUser, DbSession, ResourceId
from app.core.timezone import account_today
from app.schemas.treatment import (
    TreatmentCreate,
    TreatmentDetailRead,
    TreatmentStatusFilter,
    TreatmentUpdate,
)
from app.services import treatment_service

router = APIRouter(prefix="/treatments", tags=["Tratamientos"])


@router.post(
    "",
    response_model=TreatmentDetailRead,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        404: {"description": "El medicamento no existe, es de otra cuenta o se eliminó."},
    },
)
async def create_treatment(
    data: TreatmentCreate, db: DbSession, current_user: ConsentedUser
) -> TreatmentDetailRead:
    """Crea el tratamiento y lo devuelve con la misma forma que el detalle."""
    treatment = await treatment_service.create_treatment(db, current_user, data)
    return TreatmentDetailRead.from_treatment(treatment, account_today(current_user.timezone))


@router.get("", response_model=list[TreatmentDetailRead])
async def list_treatments(
    db: DbSession,
    current_user: CurrentUser,
    status_filter: Annotated[
        TreatmentStatusFilter, Query(alias="status")
    ] = TreatmentStatusFilter.ALL,
    limit: Annotated[int | None, Query(ge=1, le=200)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[TreatmentDetailRead]:
    """Lista los tratamientos propios, activos primero.

    Sin ``limit`` devuelve todos, como antes de agregar la paginación.
    """
    treatments = await treatment_service.list_treatments(
        db, current_user, status_filter, limit=limit, offset=offset
    )
    today = account_today(current_user.timezone)
    return [TreatmentDetailRead.from_treatment(t, today) for t in treatments]


@router.get("/{treatment_id}", response_model=TreatmentDetailRead)
async def get_treatment(
    treatment_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> TreatmentDetailRead:
    treatment = await treatment_service.get_owned_treatment(db, current_user, treatment_id)
    return TreatmentDetailRead.from_treatment(treatment, account_today(current_user.timezone))


@router.patch(
    "/{treatment_id}",
    response_model=TreatmentDetailRead,
    responses={
        401: {"description": "Falta el token de acceso."},
        403: {"description": "Falta el consentimiento vigente (code: consent_required)."},
        404: {"description": "Tratamiento no encontrado, o medicamento inválido o ajeno."},
        409: {"description": "El tratamiento ya finalizó."},
    },
)
async def update_treatment(
    treatment_id: ResourceId,
    data: TreatmentUpdate,
    db: DbSession,
    current_user: ConsentedUser,
) -> TreatmentDetailRead:
    """Modifica el tratamiento configurado (HU09).

    Solo se cambian los campos enviados. La modificación alcanza a las tomas
    futuras que nadie registró; las ya registradas no se tocan.
    """
    treatment = await treatment_service.update_treatment(db, current_user, treatment_id, data)
    return TreatmentDetailRead.from_treatment(treatment, account_today(current_user.timezone))
