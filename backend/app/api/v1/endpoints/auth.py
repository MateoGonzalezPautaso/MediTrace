from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response, status

from app.api.deps import CurrentUser, DbSession, client_ip, enforce_rate_limit
from app.api.session_cookies import clear_refresh_cookie, set_refresh_cookie
from app.core.config import get_settings
from app.core.rate_limit import RateLimitRule
from app.schemas.audit import AuditEventRead
from app.schemas.user import (
    AuthResponse,
    LogoutResponse,
    OtherSessionsClosedResponse,
    PasswordChangeRequest,
    PasswordChangeResponse,
    SessionsSummary,
    UserLoginRequest,
    UserRead,
    UserRegisterRequest,
    UserUpdateRequest,
)
from app.services.account_service import (
    change_password,
    close_other_sessions,
    count_other_sessions,
    update_account,
)
from app.services.audit_service import list_account_activity
from app.services.auth_service import (
    INVALID_SESSION_DETAIL,
    authenticate_user,
    logout_session,
    refresh_session,
    register_user,
)

router = APIRouter(prefix="/auth", tags=["Autenticación"])

settings = get_settings()

_TOO_MANY_ATTEMPTS = {429: {"description": "Demasiados intentos. Incluye Retry-After."}}


def _login_rule() -> RateLimitRule:
    return RateLimitRule(settings.login_rate_limit, settings.login_rate_window_seconds)


def _login_ip_rule() -> RateLimitRule:
    return RateLimitRule(settings.login_ip_rate_limit, settings.login_ip_rate_window_seconds)


def _register_rule() -> RateLimitRule:
    return RateLimitRule(settings.register_rate_limit, settings.register_rate_window_seconds)


def _refresh_rule() -> RateLimitRule:
    return RateLimitRule(settings.refresh_rate_limit, settings.refresh_rate_window_seconds)


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear una cuenta en MediTrace",
    responses=_TOO_MANY_ATTEMPTS,
)
async def register(
    payload: UserRegisterRequest,
    request: Request,
    response: Response,
    db: DbSession,
) -> AuthResponse:
    """Registra una cuenta nueva y deja la sesión iniciada.

    Igual que el inicio de sesión: el token de acceso va en el cuerpo y el refresh
    token en una cookie httpOnly.
    """
    enforce_rate_limit("register", client_ip(request), _register_rule())
    session = await register_user(db, payload)
    set_refresh_cookie(response, session.refresh_token)
    return session.response


@router.post(
    "/login",
    response_model=AuthResponse,
    summary="Iniciar sesión",
    responses={
        401: {"description": "Correo o contraseña incorrectos."},
        403: {"description": "La cuenta está deshabilitada."},
        **_TOO_MANY_ATTEMPTS,
    },
)
async def login(
    payload: UserLoginRequest,
    request: Request,
    response: Response,
    db: DbSession,
) -> AuthResponse:
    """Valida las credenciales y devuelve el token de acceso.

    El refresh token viaja en una cookie httpOnly y no en el cuerpo de la
    respuesta.
    """
    # Keyed by address and account: one person mistyping cannot lock out others
    # behind the same NAT, and one address cannot brute force a single account.
    # The looser limit per address stops one address from trying a password
    # against many accounts.
    address = client_ip(request)
    enforce_rate_limit("login-address", address, _login_ip_rule())
    enforce_rate_limit("login", f"{address}:{payload.email.lower()}", _login_rule())
    session = await authenticate_user(db, payload)
    set_refresh_cookie(response, session.refresh_token)
    return session.response


@router.post(
    "/refresh",
    response_model=AuthResponse,
    summary="Renovar el token de acceso",
    responses={401: {"description": "No hay sesión activa."}, **_TOO_MANY_ATTEMPTS},
)
async def refresh(
    request: Request,
    response: Response,
    db: DbSession,
) -> AuthResponse:
    """Entrega un token de acceso nuevo rotando el refresh token.

    Cada uso invalida el token anterior: si alguien reutiliza uno que ya se usó,
    se revoca toda la familia de sesiones.
    """
    enforce_rate_limit("refresh", client_ip(request), _refresh_rule())
    plain_token = request.cookies.get(settings.refresh_cookie_name)
    if not plain_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_SESSION_DETAIL,
        )

    session = await refresh_session(db, plain_token)
    set_refresh_cookie(response, session.refresh_token)
    return session.response


@router.post(
    "/logout",
    response_model=LogoutResponse,
    summary="Cerrar sesión",
)
async def logout(
    request: Request,
    response: Response,
    db: DbSession,
) -> LogoutResponse:
    """Revoca la sesión y borra la cookie."""
    await logout_session(db, request.cookies.get(settings.refresh_cookie_name))
    clear_refresh_cookie(response)
    return LogoutResponse()


@router.get(
    "/me",
    response_model=UserRead,
    summary="Consultar el perfil propio",
    responses={401: {"description": "Falta el token de acceso."}},
)
async def read_profile(current_user: CurrentUser) -> UserRead:
    """Devuelve los datos de la cuenta autenticada.

    No acepta identificadores: la identidad sale del token, así que no hay forma
    de pedir los datos de otra cuenta.
    """
    return current_user


@router.get(
    "/me/activity",
    response_model=list[AuditEventRead],
    summary="Consultar la actividad de la cuenta propia",
    responses={401: {"description": "Falta el token de acceso."}},
)
async def read_own_activity(
    current_user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[AuditEventRead]:
    """Devuelve los inicios de sesión y las acciones sobre la cuenta, del más reciente al primero.

    Incluye los intentos fallidos de inicio de sesión, para que la persona pueda
    detectar accesos ajenos. No requiere consentimiento vigente: son datos de la
    propia cuenta. Los eventos se conservan ``AUDIT_RETENTION_DAYS`` días.
    """
    events = await list_account_activity(db, current_user.id, limit=limit, offset=offset)
    return [AuditEventRead.model_validate(event) for event in events]


@router.patch(
    "/me",
    response_model=UserRead,
    summary="Cambiar los datos de la cuenta propia",
    responses={422: {"description": "Falta un dato para cambiar o un valor no es válido."}},
)
async def update_me(
    payload: UserUpdateRequest, current_user: CurrentUser, db: DbSession
) -> UserRead:
    """Cambia el nombre o el color del avatar, solo los campos enviados.

    `avatar_color: null` vuelve al color de siempre. El correo y la zona horaria no
    se cambian desde acá.
    """
    return await update_account(db, current_user, payload)


@router.post(
    "/password",
    response_model=PasswordChangeResponse,
    summary="Cambiar la contraseña",
    responses={
        422: {"description": "La contraseña actual no es correcta o la nueva no es válida."},
        **_TOO_MANY_ATTEMPTS,
    },
)
async def update_password(
    payload: PasswordChangeRequest,
    request: Request,
    current_user: CurrentUser,
    db: DbSession,
) -> PasswordChangeResponse:
    """Cambia la contraseña y cierra las sesiones de los otros dispositivos.

    Pide la contraseña actual. La sesión que hace el pedido sigue abierta (se la
    reconoce por su cookie de renovación). Los tokens de acceso ya emitidos siguen
    valiendo hasta vencer, como máximo `ACCESS_TOKEN_EXPIRE_MINUTES`.
    """
    # The same limit as a login: a stolen access token must not be enough to guess the password.
    enforce_rate_limit("password-change", str(current_user.id), _login_rule())
    closed = await change_password(
        db, current_user, payload, request.cookies.get(settings.refresh_cookie_name)
    )
    return PasswordChangeResponse(closed_sessions=closed)


@router.get(
    "/sessions",
    response_model=SessionsSummary,
    summary="Contar las sesiones abiertas en otros dispositivos",
)
async def read_sessions(
    request: Request, current_user: CurrentUser, db: DbSession
) -> SessionsSummary:
    """Cuántas sesiones abiertas tiene la cuenta además de la que hace el pedido.

    No guarda ni devuelve dispositivos ni direcciones: solo la cantidad.
    """
    other = await count_other_sessions(
        db, current_user, request.cookies.get(settings.refresh_cookie_name)
    )
    return SessionsSummary(other_sessions=other)


@router.post(
    "/sessions/close-others",
    response_model=OtherSessionsClosedResponse,
    summary="Cerrar las sesiones de los otros dispositivos",
)
async def close_others(
    request: Request, current_user: CurrentUser, db: DbSession
) -> OtherSessionsClosedResponse:
    """Revoca la renovación de todas las sesiones salvo la que hace el pedido.

    Los otros dispositivos dejan de poder renovar la sesión; un token de acceso ya
    emitido sigue valiendo hasta vencer.
    """
    closed = await close_other_sessions(
        db, current_user, request.cookies.get(settings.refresh_cookie_name)
    )
    return OtherSessionsClosedResponse(closed_sessions=closed)
