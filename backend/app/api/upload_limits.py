"""Limits on the photo upload, applied before the framework reads the body.

FastAPI parses a multipart form before any dependency runs, so the token check and
the 5 MB limit of the scan came after the whole upload was received: Starlette
keeps each file part without a size limit and moves it to a temporary file on disk
past 1 MB. Without a session, anyone could fill the server's disk (audit 09/11).

This middleware runs first for the upload routes. It answers 401 to a request
without a valid access token and 413 to a body over the limit, before reading it,
and stops reading if a body without Content-Length goes past it. The account,
the consent and the rate limit are still checked by the endpoint.
"""

from collections.abc import Mapping

import jwt
from fastapi import HTTPException, status
from starlette.datastructures import Headers
from starlette.formparsers import MultiPartParser
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.deps import UNAUTHORIZED_DETAIL
from app.core.config import get_settings
from app.core.security import decode_access_token
from app.services.ocr_service import MAX_IMAGE_BYTES

# Room for the multipart boundaries and headers around the photo.
SCAN_UPLOAD_LIMIT = MAX_IMAGE_BYTES + 64 * 1024
TOO_LARGE_DETAIL = "La foto es muy pesada. Probá con una de hasta 5 MB."

# A photo up to the limit stays in memory instead of a temporary file on disk, as
# the scan promises. Only the scan accepts files, and its body is capped above.
MultiPartParser.spool_max_size = SCAN_UPLOAD_LIMIT


def upload_limits() -> dict[str, int]:
    """The upload routes and the most bytes each one reads."""
    return {f"{get_settings().api_v1_prefix}/medications/scan-photo": SCAN_UPLOAD_LIMIT}


def _has_valid_token(headers: Headers) -> bool:
    scheme, _, token = headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        return False
    try:
        decode_access_token(token)
    except jwt.PyJWTError:
        return False
    return True


class UploadLimitMiddleware:
    def __init__(self, app: ASGIApp, limits: Mapping[str, int] | None = None) -> None:
        self.app = app
        self.limits = dict(upload_limits() if limits is None else limits)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        limit = self.limits.get(scope["path"]) if scope["type"] == "http" else None
        if limit is None or scope["method"] != "POST":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        if not _has_valid_token(headers):
            response = JSONResponse(
                {"detail": UNAUTHORIZED_DETAIL},
                status_code=status.HTTP_401_UNAUTHORIZED,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await response(scope, receive, send)
            return
        length = headers.get("content-length")
        if length is not None and (not length.isdigit() or int(length) > limit):
            response = JSONResponse(
                {"detail": TOO_LARGE_DETAIL},
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
            await response(scope, receive, send)
            return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    # FastAPI lets an HTTPException from reading the body through.
                    raise HTTPException(
                        status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, TOO_LARGE_DETAIL
                    )
            return message

        await self.app(scope, limited_receive, send)
