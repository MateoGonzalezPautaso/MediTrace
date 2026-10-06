from fastapi import APIRouter

from app.api.v1.endpoints import auth, consent

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(consent.router)
