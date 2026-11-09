"""A photo scan holds no database connection while the OCR runs (audit 09/11)."""

import asyncio
import os
from collections.abc import AsyncGenerator

import pytest
from fastapi import Request
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.database import get_db, route_session
from app.main import app
from app.services import ocr_service
from tests.image_helpers import png_bytes
from tests.integration.test_medication_scan_api import URL, register

pytestmark = pytest.mark.skipif(
    not os.environ.get("TEST_DATABASE_URL", "").startswith("postgresql"),
    reason="Needs PostgreSQL: the connection pool of SQLite in the tests is a single one.",
)


def use_production_sessions(bind: AsyncEngine) -> None:
    async def routed(request: Request) -> AsyncGenerator[AsyncSession, None]:
        route = request.scope.get("route")
        async with route_session(getattr(route, "name", None), bind) as db:
            yield db

    app.dependency_overrides[get_db] = routed


async def test_waiting_for_the_ocr_holds_no_database_connection(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bind = db_session.bind
    assert isinstance(bind, AsyncEngine)
    await db_session.commit()
    use_production_sessions(bind)
    headers = await register(client)
    reading, release = asyncio.Event(), asyncio.Event()

    async def slow_ocr(data: bytes) -> list[str]:
        reading.set()
        await release.wait()
        return ["IBUPROFENO 400 mg"]

    monkeypatch.setattr(ocr_service, "read_text_lines", slow_ocr)
    idle = bind.pool.checkedout()
    photo = {"photo": ("caja.png", png_bytes(), "image/png")}
    scans = [
        asyncio.create_task(client.post(URL, headers=headers, files=photo)) for _ in range(3)
    ]
    try:
        await asyncio.wait_for(reading.wait(), 5)
        await asyncio.sleep(0.1)
        assert bind.pool.checkedout() == idle
        # Meanwhile the rest of the API answers.
        me = await asyncio.wait_for(client.get("/api/v1/auth/me", headers=headers), 2)
        assert me.status_code == 200
        release.set()
        results = await asyncio.wait_for(asyncio.gather(*scans), 8)
        # The proposal still reads the catalog after the OCR.
        assert {response.status_code for response in results} <= {200, 422}
    finally:
        release.set()
        await asyncio.gather(*scans, return_exceptions=True)
