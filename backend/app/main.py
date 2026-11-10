from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.errors import (
    CodedHTTPException,
    coded_http_exception_handler,
    validation_exception_handler,
)
from app.api.http import ApiResponseMiddleware, http_exception_handler
from app.api.upload_limits import UploadLimitMiddleware
from app.api.v1.api import api_router
from app.core.config import get_settings
from app.tasks.scheduler import build_scheduler

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Run the background jobs (dose reminders) while the API is up."""
    scheduler = build_scheduler() if settings.reminders_enabled else None
    if scheduler is not None:
        scheduler.start()
    try:
        yield
    finally:
        if scheduler is not None:
            scheduler.shutdown(wait=False)


def docs_settings(is_development: bool) -> dict[str, str | None]:
    """The interactive documentation is for the team: outside development it would
    publish the whole map of the API."""
    if is_development:
        return {"docs_url": "/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


# No schema bootstrap on startup: the database schema is owned by the Alembic
# migrations, which run before the server starts (scripts/start.sh).
app = FastAPI(
    title=settings.app_name,
    description="API para la gestión y seguimiento de tratamientos farmacológicos",
    version="1.0.0",
    lifespan=lifespan,
    **docs_settings(settings.is_development),
)

# Los errores de validación se responden en español y sin devolver el cuerpo recibido,
# que en un registro fallido incluiría la contraseña en claro.
app.add_exception_handler(RequestValidationError, validation_exception_handler)
# Errores con un código estable además del texto, por ejemplo consent_required.
app.add_exception_handler(CodedHTTPException, coded_http_exception_handler)
# Rutas que no existen: 404 y 405 en español.
app.add_exception_handler(StarletteHTTPException, http_exception_handler)

# La foto del escaneo: token y tamaño antes de leer el cuerpo (ver upload_limits).
# Va adentro de todo, así sus respuestas también llevan los encabezados.
app.add_middleware(UploadLimitMiddleware)

# Errores inesperados como JSON y encabezados de seguridad. Va antes de CORS para
# quedar adentro: así un 500 también lleva los encabezados de CORS.
app.add_middleware(ApiResponseMiddleware)

# Configuración de CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.api_v1_prefix)
