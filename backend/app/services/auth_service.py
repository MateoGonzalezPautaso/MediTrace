import uuid

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.models.user import User
from app.schemas.user import AuthResponse, TokenResponse, UserRegisterRequest

settings = get_settings()


def build_token_response(user_id: uuid.UUID) -> TokenResponse:
    """Create the JWT session payload for a given user."""
    access_token = create_access_token(subject=str(user_id))
    return TokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_expire_minutes * 60,
    )


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Return the user matching the given email, if any."""
    result = await db.execute(select(User).where(User.email == email.lower()))
    return result.scalar_one_or_none()


async def register_user(db: AsyncSession, payload: UserRegisterRequest) -> AuthResponse:
    """Create a new account and return its session token.

    Raises:
        HTTPException: 409 if the email is already registered.
    """
    normalized_email = payload.email.lower()

    if await get_user_by_email(db, normalized_email) is not None:
        raise HTTPException(
            status_code=409,
            detail="Ya existe una cuenta registrada con ese correo electrónico.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Ya existe una cuenta registrada con ese correo electrónico.",
        ) from None

    await db.refresh(user)

    return AuthResponse(user=user, token=build_token_response(user.id))