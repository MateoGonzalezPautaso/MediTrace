from collections.abc import Callable

from fastapi import APIRouter, status

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.core.config import get_settings
from app.core.rate_limit import RateLimitRule
from app.models.user import User
from app.schemas.reminder import (
    NextReminderRead,
    PushSubscriptionCreate,
    PushSubscriptionDelete,
    ReminderEmailConfirm,
    ReminderEmailConfirmRead,
    ReminderSettingsRead,
    ReminderSettingsUpdate,
    ReminderTestRead,
)
from app.services import reminder_service

router = APIRouter(prefix="/reminders", tags=["Recordatorios"])

UNAUTHORIZED = {401: {"description": "Falta el token de acceso."}}
TOO_MANY_CONFIRMATIONS = {429: {"description": "Demasiados correos de confirmación seguidos."}}


def _confirmation_rate_limit(user: User) -> Callable[[], None]:
    """Each confirmation link goes to an address the person types: limit them."""

    def check() -> None:
        settings = get_settings()
        enforce_rate_limit(
            "reminder_email_confirmation",
            str(user.id),
            RateLimitRule(
                limit=settings.reminder_email_confirmation_rate_limit,
                window_seconds=settings.reminder_email_confirmation_rate_window_seconds,
            ),
        )

    return check


@router.get("/settings", response_model=ReminderSettingsRead, responses=UNAUTHORIZED)
async def read_settings(db: DbSession, current_user: CurrentUser) -> ReminderSettingsRead:
    """Ajustes de recordatorios de la cuenta y canales que ofrece el servidor (HU11)."""
    return await reminder_service.read_settings(db, current_user)


@router.put(
    "/settings",
    response_model=ReminderSettingsRead,
    responses={
        **UNAUTHORIZED,
        409: {"description": "El servidor no puede enviar correos."},
        422: {"description": "Falta el correo o no es válido."},
        **TOO_MANY_CONFIRMATIONS,
    },
)
async def update_settings(
    data: ReminderSettingsUpdate, db: DbSession, current_user: CurrentUser
) -> ReminderSettingsRead:
    """Activa o desactiva los recordatorios por correo y guarda el correo de destino.

    Un recordatorio por correo incluye el nombre del medicamento: por eso se
    activa a pedido de la persona y nunca por defecto. Un correo sin confirmar
    recibe un enlace de confirmación y ningún recordatorio hasta que se abra.
    """
    return await reminder_service.update_settings(
        db, current_user, data, _confirmation_rate_limit(current_user)
    )


@router.post(
    "/email/confirmation",
    response_model=ReminderSettingsRead,
    responses={
        **UNAUTHORIZED,
        409: {"description": "No hay correo pendiente de confirmar o no se pueden enviar."},
        **TOO_MANY_CONFIRMATIONS,
    },
)
async def resend_email_confirmation(
    db: DbSession, current_user: CurrentUser
) -> ReminderSettingsRead:
    """Vuelve a enviar el enlace que confirma el correo de los recordatorios."""
    return await reminder_service.resend_confirmation(
        db, current_user, _confirmation_rate_limit(current_user)
    )


@router.post(
    "/email/confirm",
    response_model=ReminderEmailConfirmRead,
    responses={400: {"description": "El enlace no es válido, ya se usó o venció."}},
)
async def confirm_email(data: ReminderEmailConfirm, db: DbSession) -> ReminderEmailConfirmRead:
    """Confirma el correo de los recordatorios con el código del enlace.

    No pide sesión: el enlace se puede abrir en otro dispositivo. El código sirve
    una sola vez y vence a las 24 horas.
    """
    return await reminder_service.confirm_email(db, data.token)


@router.post(
    "/push-subscriptions",
    response_model=ReminderSettingsRead,
    status_code=status.HTTP_201_CREATED,
    responses={
        **UNAUTHORIZED,
        409: {"description": "El servidor no tiene configuradas las notificaciones."},
        422: {"description": "La suscripción del navegador no es válida."},
    },
)
async def add_push_subscription(
    data: PushSubscriptionCreate, db: DbSession, current_user: CurrentUser
) -> ReminderSettingsRead:
    """Registra este navegador para recibir las notificaciones de recordatorio."""
    return await reminder_service.add_push_subscription(db, current_user, data)


@router.delete(
    "/push-subscriptions",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=UNAUTHORIZED,
)
async def remove_push_subscription(
    data: PushSubscriptionDelete, db: DbSession, current_user: CurrentUser
) -> None:
    """Deja de enviar notificaciones a este navegador. Si no estaba registrado, no hace nada."""
    await reminder_service.remove_push_subscription(db, current_user, data.endpoint)


@router.post(
    "/test",
    response_model=ReminderTestRead,
    responses={
        **UNAUTHORIZED,
        409: {"description": "No hay ningún canal activado."},
        429: {"description": "Demasiadas pruebas seguidas."},
    },
)
async def send_test(db: DbSession, current_user: CurrentUser) -> ReminderTestRead:
    """Envía un recordatorio de prueba, sin datos de ninguna toma, a los canales activados."""
    settings = get_settings()
    enforce_rate_limit(
        "reminder_test",
        str(current_user.id),
        RateLimitRule(
            limit=settings.reminder_test_rate_limit,
            window_seconds=settings.reminder_test_rate_window_seconds,
        ),
    )
    return await reminder_service.send_test(db, current_user)


@router.get("/next", response_model=NextReminderRead, responses=UNAUTHORIZED)
async def read_next(db: DbSession, current_user: CurrentUser) -> NextReminderRead:
    """La próxima toma sin registrar que se va a recordar, dentro de los próximos 7 días."""
    return await reminder_service.next_reminder(db, current_user)
