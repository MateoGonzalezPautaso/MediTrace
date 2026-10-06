from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentUser
from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.user import (
    AuthResponse,
    LogoutResponse,
    UserLoginRequest,
    UserRead,
    UserRegisterRequest,
)
from app.services.auth_service import (
    INVALID_SESSION_DETAIL,
    authenticate_user,
    logout_session,
    refresh_session,
    register_user,
)

router = APIRouter(prefix="/auth", tags=["Autenticación"])

settings = get_settings()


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
)
async def register(
    payload: UserRegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Registra una cuenta nueva y devuelve el token de acceso."""
    return await register_user(db, payload)


@router.post(
    "/login",
    response_model=AuthResponse,
    summary="Iniciar sesión",
    responses={
        401: {"description": "Correo o contraseña incorrectos."},
        403: {"description": "La cuenta está deshabilitada."},
    },
)
async def login(
    payload: UserLoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Valida las credenciales y devuelve el token de acceso.

    El refresh token viaja en una cookie httpOnly y no en el cuerpo de la
    respuesta.
    """
    session = await authenticate_user(db, payload)
    _set_refresh_cookie(response, session.refresh_token)
    return session.response


@router.post(
    "/refresh",
    response_model=AuthResponse,
    summary="Renovar el token de acceso",
    responses={401: {"description": "No hay sesión activa."}},
)
async def refresh(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    """Entrega un token de acceso nuevo rotando el refresh token.

    Cada uso invalida el token anterior: si alguien reutiliza uno que ya se usó,
    se revoca toda la familia de sesiones.
    """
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
    db: AsyncSession = Depends(get_db),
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
