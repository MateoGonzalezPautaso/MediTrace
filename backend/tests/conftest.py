import os
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.rate_limit import rate_limiter
from app.db.all_models import metadata
from app.main import app

# CI sets TEST_DATABASE_URL on pull requests and pushes to main to run the same
# suite against PostgreSQL; locally it falls back to in-memory SQLite. The database
# must be empty and disposable: every test creates the tables and drops them afterwards.
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "sqlite+aiosqlite:///:memory:")
USES_SQLITE = TEST_DATABASE_URL.startswith("sqlite")


@pytest.fixture(autouse=True)
def reset_rate_limiter() -> None:
    """Start every test with empty rate limit counters.

    The limiter lives in process memory, so without this the auth calls of one
    test would count against the next one.
    """
    rate_limiter.reset()


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Provide an isolated database session (in-memory SQLite or TEST_DATABASE_URL).

    The schema comes from ``create_all`` here only to keep the suite fast; the app
    itself relies on the Alembic migrations, and ``tests/integration/test_migrations.py``
    checks that both build the same schema.
    """
    if USES_SQLITE:
        engine = create_async_engine(
            TEST_DATABASE_URL,
            poolclass=StaticPool,
            connect_args={"check_same_thread": False},
        )

        # SQLite ignores foreign keys unless asked, so RESTRICT and CASCADE would
        # silently pass here and fail on PostgreSQL.
        @event.listens_for(engine.sync_engine, "connect")
        def enable_foreign_keys(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    else:
        engine = create_async_engine(TEST_DATABASE_URL)
    async with engine.begin() as connection:
        await connection.run_sync(metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session

    if not USES_SQLITE:
        async with engine.begin() as connection:
            await connection.run_sync(metadata.drop_all)
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Provide an HTTP client bound to the app with the test database injected."""

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as test_client:
        yield test_client
    app.dependency_overrides.clear()
