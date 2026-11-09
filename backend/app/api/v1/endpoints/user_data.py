from fastapi import APIRouter, Response

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.api.session_cookies import clear_refresh_cookie
from app.core.rate_limit import RateLimitRule
from app.schemas.user_data import AccountDeletionInfo, AccountDeletionRequest, AccountDeletionResult
from app.services.user_data_service import delete_account, deletion_info

router = APIRouter(prefix="/user-data", tags=["Datos personales"])


@router.get("/deletion-info", response_model=AccountDeletionInfo)
async def read_deletion_info(current_user: CurrentUser) -> AccountDeletionInfo:
    return deletion_info()


@router.post("/deletion", response_model=AccountDeletionResult, name="delete_own_account")
async def delete_own_account(
    payload: AccountDeletionRequest,
    current_user: CurrentUser,
    db: DbSession,
    response: Response,
) -> AccountDeletionResult:
    # Exercising deletion never requires accepting/regranting health-data consent.
    enforce_rate_limit("account-deletion", str(current_user.id), RateLimitRule(5, 300))
    result = await delete_account(db, current_user, payload)
    clear_refresh_cookie(response)
    response.headers["Cache-Control"] = "no-store"
    return result
