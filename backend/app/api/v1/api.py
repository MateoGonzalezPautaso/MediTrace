from fastapi import APIRouter

from app.api.v1.endpoints import auth, medications, treatments

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(medications.router)
api_router.include_router(treatments.router)