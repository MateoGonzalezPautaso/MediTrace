from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.schemas.stock_alert import StockAlertRead
from app.services import stock_service

router = APIRouter(prefix="/stock-alerts", tags=["Alertas de stock"])


@router.get(
    "",
    response_model=list[StockAlertRead],
    responses={401: {"description": "Falta el token de acceso."}},
)
async def list_stock_alerts(db: DbSession, current_user: CurrentUser) -> list[StockAlertRead]:
    """Alertas de stock bajo abiertas, de la más nueva a la más vieja.

    Solo informan: no compran nada ni cambian el stock (HU20).
    """
    return await stock_service.list_open_alerts(db, current_user)
