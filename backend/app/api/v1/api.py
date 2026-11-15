from fastapi import APIRouter

from app.api.v1.endpoints import (
    auth,
    caregivers,
    catalog,
    consent,
    doses,
    medications,
    reminders,
    schedules,
    stock_alerts,
    summaries,
    summary_shares,
    treatments,
    user_data,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(consent.router)
api_router.include_router(medications.router)
api_router.include_router(catalog.router)
api_router.include_router(treatments.router)
api_router.include_router(schedules.router)
api_router.include_router(doses.router)
api_router.include_router(reminders.router)
api_router.include_router(caregivers.router)
api_router.include_router(stock_alerts.router)
api_router.include_router(summaries.router)
api_router.include_router(summary_shares.router)
api_router.include_router(user_data.router)
