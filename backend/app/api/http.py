"""Answers the API gives outside the endpoints: unexpected errors, unknown routes and
the security headers of every response."""

import logging

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from fastapi.utils import is_body_allowed_for_status_code
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

logger = logging.getLogger(__name__)

SERVER_ERROR_DETAIL = "Tuvimos un problema en el servidor. Probá de nuevo en unos minutos."
NOT_FOUND_DETAIL = "No encontramos esa dirección de la API."
METHOD_NOT_ALLOWED_DETAIL = "Esa dirección de la API no acepta este método."

# JSON never needs to run scripts, load resources or be framed.
API_CSP = "default-src 'none'; frame-ancestors 'none'"
# The interactive documentation (only in development) loads Swagger UI from a CDN.
DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")


class ApiResponseMiddleware(BaseHTTPMiddleware):
    """Turns an unexpected error into a JSON 500 and adds the security headers.

    It goes inside CORSMiddleware: a 500 built by Starlette's outermost error
    middleware has no CORS headers, so the browser reports it as a network error
    and the person is told to check a connection that works.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("Unhandled error on %s %s", request.method, request.url.path)
            response = JSONResponse(status_code=500, content={"detail": SERVER_ERROR_DETAIL})
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("X-Frame-Options", "DENY")
        if any(
            part in request.url.path
            for part in (
                "/summaries",
                "/summary-share-links",
                "/shared-summaries",
            )
        ):
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        if not request.url.path.startswith(DOCS_PATHS):
            response.headers.setdefault("Content-Security-Policy", API_CSP)
        return response


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> Response:
    """The 404 and 405 of routes that don't exist, in Spanish like every other detail."""
    if not is_body_allowed_for_status_code(exc.status_code):
        return Response(status_code=exc.status_code, headers=exc.headers)
    detail = exc.detail
    if exc.status_code == 404 and detail == "Not Found":
        detail = NOT_FOUND_DETAIL
    elif exc.status_code == 405 and detail == "Method Not Allowed":
        detail = METHOD_NOT_ALLOWED_DETAIL
    return JSONResponse(
        status_code=exc.status_code, content={"detail": detail}, headers=exc.headers
    )
