from fastapi import APIRouter, status

from app.api.deps import ConsentedUser, CurrentUser, DbSession, ResourceId, enforce_rate_limit
from app.core.config import get_settings
from app.core.rate_limit import RateLimitRule
from app.schemas.caregiver import (
    CaredPersonRead,
    CaregiverInvitationCreate,
    CaregiverInvitationRead,
    CaregiverRead,
)
from app.services import caregiver_service

router = APIRouter(prefix="/caregivers", tags=["Cuidadores"])

UNAUTHORIZED = {401: {"description": "Falta el token de acceso."}}
CONSENT_REQUIRED = {
    403: {"description": "Falta el consentimiento vigente (code: consent_required)."}
}
NOT_FOUND = {404: {"description": "La invitación no existe o no es tuya."}}


@router.get("", response_model=list[CaregiverRead], responses=UNAUTHORIZED)
async def list_caregivers(db: DbSession, current_user: CurrentUser) -> list[CaregiverRead]:
    """«Mis cuidadores»: las personas que invitaste, con el estado de cada invitación (HU21)."""
    return await caregiver_service.list_caregivers(db, current_user)


@router.post(
    "/invitations",
    response_model=CaregiverInvitationRead,
    status_code=status.HTTP_201_CREATED,
    responses={
        **UNAUTHORIZED,
        **CONSENT_REQUIRED,
        409: {"description": "Ese correo ya tiene una invitación pendiente o aceptada."},
        422: {"description": "El correo no es válido o es el de la propia cuenta."},
        429: {"description": "Demasiadas invitaciones seguidas. Incluye Retry-After."},
    },
)
async def invite_caregiver(
    data: CaregiverInvitationCreate, db: DbSession, current_user: ConsentedUser
) -> CaregiverInvitationRead:
    """Invita a una persona de confianza como cuidador, con su correo.

    La respuesta es la misma tenga o no cuenta ese correo. Si tiene, ve la
    invitación al entrar a MediTrace; si no, el correo la invita a crear la
    cuenta con esa dirección. Sin la aceptación no se comparte nada.
    """
    settings = get_settings()
    enforce_rate_limit(
        "caregiver_invite",
        str(current_user.id),
        RateLimitRule(
            limit=settings.caregiver_invite_rate_limit,
            window_seconds=settings.caregiver_invite_rate_window_seconds,
        ),
    )
    return await caregiver_service.invite(db, current_user, str(data.email))


@router.delete(
    "/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        **UNAUTHORIZED,
        **NOT_FOUND,
        409: {"description": "La persona ya aceptó la invitación."},
    },
)
async def cancel_invitation(
    invitation_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> None:
    """Cancela una invitación pendiente, o quita de la lista una que no fue aceptada.

    No exige consentimiento vigente: dejar de compartir tiene que ser siempre posible.
    """
    await caregiver_service.cancel(db, current_user, invitation_id)


@router.get("/cared-people", response_model=list[CaredPersonRead], responses=UNAUTHORIZED)
async def list_cared_people(db: DbSession, current_user: CurrentUser) -> list[CaredPersonRead]:
    """«Personas que cuido»: las invitaciones que esperan tu respuesta y las que aceptaste."""
    return await caregiver_service.list_cared_people(db, current_user)


@router.post(
    "/invitations/{invitation_id}/accept",
    response_model=CaredPersonRead,
    responses={
        **UNAUTHORIZED,
        **CONSENT_REQUIRED,
        404: {"description": "La invitación no existe, se canceló o es para otro correo."},
        409: {"description": "La invitación ya fue respondida."},
    },
)
async def accept_invitation(
    invitation_id: ResourceId, db: DbSession, current_user: ConsentedUser
) -> CaredPersonRead:
    """Acepta una invitación dirigida al correo de tu cuenta y te vincula como cuidador."""
    return await caregiver_service.accept(db, current_user, invitation_id)


@router.post(
    "/invitations/{invitation_id}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        **UNAUTHORIZED,
        404: {"description": "La invitación no existe, se canceló o es para otro correo."},
        409: {"description": "La invitación ya fue respondida."},
    },
)
async def decline_invitation(
    invitation_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> None:
    """Rechaza una invitación. Quien te invitó la ve como no aceptada."""
    await caregiver_service.decline(db, current_user, invitation_id)
