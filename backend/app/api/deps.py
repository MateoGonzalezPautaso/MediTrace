import uuid
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Path, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import CodedHTTPException
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import RateLimitExceeded, RateLimitRule, rate_limiter
from app.core.security import decode_access_token
from app.models.user import User
from app.schemas.validation import MAX_DB_ID
from app.services.auth_service import get_user_by_id
from app.services.consent_service import get_consent_status

# An id in the path: a number past the integer column is a 422, not a database error.
ResourceId = Annotated[int, Path(le=MAX_DB_ID)]

bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Token de acceso recibido en el endpoint de registro o de inicio de sesión.",
)

UNAUTHORIZED_DETAIL = "Necesita iniciar sesión para acceder a este recurso."

# Contract shared with the frontend: it branches on ``code``, not on the wording.
CONSENT_REQUIRED_CODE = "consent_required"
CONSENT_REQUIRED_FOR_WRITES_DETAIL = (
    "Para cargar o modificar datos de salud necesitás aceptar las condiciones de "
    "privacidad vigentes."
)

TOO_MANY_ATTEMPTS_DETAIL = "Demasiados intentos. Esperá unos minutos y volvé a intentar."

DbSession = Annotated[AsyncSession, Depends(get_db)]


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=UNAUTHORIZED_DETAIL,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: DbSession,
) -> User:
    """Resolve the account behind a bearer token.

    Every endpoint that reads personal data depends on this, so the identity is
    always taken from the token and never from the request body or query string.

    Raises:
        HTTPException: 401 when the token is missing, malformed, expired, points
            to an unknown account, or belongs to a disabled account.
    """
    if credentials is None or not credentials.credentials:
        raise _unauthorized()

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.PyJWTError:
        raise _unauthorized() from None

    subject = payload.get("sub")
    if not isinstance(subject, str):
        raise _unauthorized()

    try:
        user_id = uuid.UUID(subject)
    except ValueError:
        raise _unauthorized() from None

    user = await get_user_by_id(db, user_id)
    if user is None or not user.is_active:
        raise _unauthorized()

    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def require_active_consent(current_user: CurrentUser, db: DbSession) -> User:
    """Let a request write health data only under a standing, current consent.

    Applied to every endpoint that creates, changes or deletes medications,
    treatments or schedules. Reading stays open after a revocation, because the
    revocation notice promises the person can still see what they registered.

    Raises:
        CodedHTTPException: 403 with code ``consent_required`` when the consent was
            revoked, never given, or given for an outdated version of the conditions.
    """
    consent = await get_consent_status(db, current_user.id)
    if not (consent.granted and consent.is_current_version):
        raise CodedHTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=CONSENT_REQUIRED_FOR_WRITES_DETAIL,
            code=CONSENT_REQUIRED_CODE,
        )
    return current_user


ConsentedUser = Annotated[User, Depends(require_active_consent)]


def client_ip(request: Request) -> str:
    """Address of the caller as uvicorn reports it (see app/core/rate_limit.py)."""
    return request.client.host if request.client else "unknown"


def enforce_rate_limit(scope: str, key: str, rule: RateLimitRule) -> None:
    """Count one attempt for ``scope:key`` and refuse it when over ``rule``.

    Raises:
        HTTPException: 429 with a ``Retry-After`` header, in seconds.
    """
    if not get_settings().rate_limit_enabled:
        return
    try:
        rate_limiter.hit(f"{scope}:{key}", rule)
    except RateLimitExceeded as exceeded:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=TOO_MANY_ATTEMPTS_DETAIL,
            headers={"Retry-After": str(exceeded.retry_after)},
        ) from None
