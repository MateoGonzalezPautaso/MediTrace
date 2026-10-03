from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.user import AuthResponse, UserRegisterRequest
from app.services.auth_service import register_user

router = APIRouter(prefix="/auth", tags=["Autenticación"])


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
    """Registra una cuenta nueva y devuelve la sesión iniciada."""
    return await register_user(db, payload)