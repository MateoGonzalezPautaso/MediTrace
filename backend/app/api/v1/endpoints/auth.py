from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response, status

from app.api.deps import CurrentUser, DbSession, client_ip, enforce_rate_limit
from app.core.config import get_settings
from app.core.rate_limit import RateLimitRule
from app.schemas.audit import AuditEventRead
from app.schemas.user import (
    AuthResponse,
    LogoutResponse,
    UserLoginRequest,
    UserRead,
    UserRegisterRequest,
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


def _set_refresh_cookie(response: Response, token: str) -> None:
    """Store the refresh token in an httpOnly cookie.

    The frontend never reads it, so an XSS cannot exfiltrate the long lived
    credential. The path is narrowed to the auth routes because it is the only
    place it is needed.
    """
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
        path=settings.refresh_cookie_path,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=settings.refresh_cookie_path,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )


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
    _set_refresh_cookie(response, session.refresh_token)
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
    _set_refresh_cookie(response, session.refresh_token)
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
    _set_refresh_cookie(response, session.refresh_token)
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
    _clear_refresh_cookie(response)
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
