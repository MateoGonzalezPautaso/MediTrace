"""The account itself: its data in «Mi perfil»."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditAction
from app.models.user import User
from app.schemas.user import UserUpdateRequest
from app.services.audit_service import record_audit


async def update_account(db: AsyncSession, user: User, payload: UserUpdateRequest) -> User:
    """Change only the fields sent: the name and the color of the avatar."""
    fields = payload.model_fields_set
    if "full_name" in fields and payload.full_name is not None:
        user.full_name = payload.full_name
    if "avatar_color" in fields:
        user.avatar_color = payload.avatar_color
    record_audit(db, AuditAction.ACCOUNT_UPDATED, user_id=user.id, resource_type="account")
    await db.commit()
    await db.refresh(user)
    return user
