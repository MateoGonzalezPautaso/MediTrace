from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.core.database import get_db
from app.schemas.consent import (
    ConsentGrantRequest,
    ConsentHistoryRead,
    ConsentRevocationRead,
    ConsentRevocationRequest,
    ConsentStateRead,
    PrivacyNoticeRead,
)
from app.services.consent_service import (
    build_privacy_notice,
    grant_consent,
    read_consent_history,
    read_consent_state,
    revoke_consent,
)

router = APIRouter(prefix="/consent", tags=["Consentimiento"])


@router.get(
    "/notice",
    response_model=PrivacyNoticeRead,
    summary="Consultar las condiciones de privacidad",
)
async def read_notice() -> PrivacyNoticeRead:
    """Return what data is processed and for which purpose.

    Deliberately public: the user has to read the conditions before creating an
    account, so this cannot require a session.
    """
    return build_privacy_notice()


@router.get(
    "/me",
    response_model=ConsentStateRead,
    summary="Consultar el consentimiento propio",
    responses={401: {"description": "Falta el token de acceso."}},
)
async def read_own_consent(
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> ConsentStateRead:
    """Return the consent state of the authenticated account.

    Takes no identifier: the identity comes from the token.
    """
    return await read_consent_state(db, current_user.id)


@router.get(
    "/history",
    response_model=ConsentHistoryRead,
    summary="Consultar el historial de consentimiento",
    responses={401: {"description": "Falta el token de acceso."}},
)
async def read_own_consent_history(
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> ConsentHistoryRead:
    """Return every consent decision of the account, newest first.

    The ledger is append-only, so this is the full sequence of acceptances and
    withdrawals with the date and the version each one carried.
    """
    return await read_consent_history(db, current_user.id)


@router.post(
    "/grant",
    response_model=ConsentStateRead,
    summary="Otorgar el consentimiento",
    responses={
        401: {"description": "Falta el token de acceso."},
        409: {
            "description": "La versión ya está aceptada o las condiciones están desactualizadas."
        },
    },
)
async def grant_own_consent(
    payload: ConsentGrantRequest,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> ConsentStateRead:
    """Accept the current conditions, or newer ones published after registering.

    Nothing is overwritten: a new row is appended and the previous acceptance stays
    in the history.
    """
    return await grant_consent(db, current_user.id, payload)


@router.post(
    "/revoke",
    response_model=ConsentRevocationRead,
    summary="Revocar el consentimiento",
    responses={
        401: {"description": "Falta el token de acceso."},
        404: {"description": "La cuenta no tiene un consentimiento registrado."},
        409: {"description": "El consentimiento ya está revocado."},
    },
)
async def revoke_own_consent(
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
    payload: ConsentRevocationRequest | None = None,
) -> ConsentRevocationRead:
    """Withdraw the consent and report the consequences and the options left."""
    return await revoke_consent(
        db,
        current_user.id,
        payload.reason if payload else None,
    )
