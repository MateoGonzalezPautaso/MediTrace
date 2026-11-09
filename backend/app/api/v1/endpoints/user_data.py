from fastapi import APIRouter, Response

from app.api.deps import CurrentUser, DbSession, enforce_rate_limit
from app.api.session_cookies import clear_refresh_cookie
from app.core.rate_limit import RateLimitRule
from app.schemas.user_data import (
    AccountDeletionInfo,
    AccountDeletionRequest,
    AccountDeletionResult,
    DataExportRequest,
    UserDataExport,
)
from app.services.user_data_service import delete_account, deletion_info, export_user_data

router = APIRouter(prefix="/user-data", tags=["Datos personales"])


@router.get("/deletion-info", response_model=AccountDeletionInfo)
async def read_deletion_info(current_user: CurrentUser) -> AccountDeletionInfo:
    return deletion_info()


@router.post(
    "/export",
    name="export_own_data",
    response_class=Response,
    responses={
        200: {
            "description": "Archivo JSON con los datos de la cuenta, listo para descargar.",
            "model": UserDataExport,
        }
    },
)
async def export_own_data(
    payload: DataExportRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> Response:
    # Exercising access to your own data never requires (re)granting consent, like deletion.
    enforce_rate_limit("data-export", str(current_user.id), RateLimitRule(3, 600))
    export = await export_user_data(db, current_user, payload)
    filename = f"meditrace-datos-{export.generated_at:%Y-%m-%d}.json"
    return Response(
        content=export.model_dump_json(indent=2),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            # Health data: no browser or proxy cache keeps a copy.
            "Cache-Control": "no-store",
        },
    )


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