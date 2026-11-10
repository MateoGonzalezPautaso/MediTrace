from fastapi import APIRouter, status

from app.api.deps import ConsentedUser, CurrentUser, DbSession, ResourceId, enforce_rate_limit
from app.core.config import get_settings
from app.core.rate_limit import RateLimitRule
from app.schemas.caregiver import (
    CaredPersonOverview,
    CaredPersonRead,
    CaregiverInvitationAccept,
    CaregiverInvitationCreate,
    CaregiverInvitationRead,
    CaregiverPermissions,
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
    cuenta con esa dirección. Sin la aceptación no se comparte nada, y después
    solo se comparten las categorías elegidas en `permissions` (HU22).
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
    return await caregiver_service.invite(db, current_user, str(data.email), data.permissions)


@router.put(
    "/{caregiver_id}/permissions",
    response_model=CaregiverRead,
    responses={
        **UNAUTHORIZED,
        403: {
            "description": (
                "Se agrega una categoría sin el consentimiento vigente (code: consent_required)."
            )
        },
        404: {"description": "Ese cuidador no existe o no es tuyo."},
        409: {"description": "La persona no aceptó la invitación."},
    },
)
async def update_permissions(
    caregiver_id: ResourceId,
    data: CaregiverPermissions,
    db: DbSession,
    current_user: CurrentUser,
) -> CaregiverRead:
    """Elige qué información puede consultar un cuidador (HU22).

    Se envían las cuatro categorías; la que falta queda sin compartir. Vale para un
    cuidador que ya aceptó y para una invitación pendiente. El cambio se aplica
    desde la próxima consulta del cuidador.

    Compartir menos no exige consentimiento vigente; compartir más, sí.
    """
    return await caregiver_service.update_permissions(db, current_user, caregiver_id, data)


@router.post(
    "/{caregiver_id}/revoke", response_model=CaregiverRead,
    responses={**UNAUTHORIZED, **NOT_FOUND, 409: {"description": "El vínculo no está aceptado."}},
)
async def revoke_caregiver(
    caregiver_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> CaregiverRead:
    """Revoke the entire grant (HU23), without duplicating the audit on retries.

    Standing consent is not required: stopping sharing is always available.
    """
    return await caregiver_service.revoke(db, current_user, caregiver_id)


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


@router.get(
    "/cared-people/{cared_person_id}",
    response_model=CaredPersonOverview,
    responses={
        **UNAUTHORIZED,
        404: {"description": "No cuidás a esa persona, o todavía no aceptaste la invitación."},
    },
)
async def get_cared_person(
    cared_person_id: ResourceId, db: DbSession, current_user: CurrentUser
) -> CaredPersonOverview:
    """Lo que una persona que cuidás te comparte, con el id de «Personas que cuido» (HU22).

    Cada sección es `null` si la persona no la comparte. Si no tiene aceptadas las
    condiciones de privacidad vigentes, `sharing_paused` es `true` y no se muestra
    nada. Cada consulta queda en la actividad de la persona.
    """
    return await caregiver_service.cared_person_overview(db, current_user, cared_person_id)


@router.post(
    "/invitations/{invitation_id}/accept",
    response_model=CaredPersonRead,
    responses={
        **UNAUTHORIZED,
        403: {
            "description": (
                "Falta el consentimiento vigente (code: consent_required), o el código no "
                "es el del enlace vigente de la invitación (code: invitation_code_invalid)."
            )
        },
        404: {"description": "La invitación no existe, se canceló o es para otro correo."},
        409: {"description": "La invitación ya fue respondida."},
    },
)
async def accept_invitation(
    invitation_id: ResourceId,
    data: CaregiverInvitationAccept,
    db: DbSession,
    current_user: ConsentedUser,
) -> CaredPersonRead:
    """Acepta una invitación dirigida al correo de tu cuenta y te vincula como cuidador.

    Pide el `codigo` del enlace de la invitación: el correo de una cuenta no se
    verifica, así que el código es lo que muestra que el enlace te llegó a vos.
    """
    return await caregiver_service.accept(db, current_user, invitation_id, data.code)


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
