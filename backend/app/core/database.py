from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings

settings = get_settings()
engine = create_async_engine(settings.database_url, echo=False, future=True)
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)

# One database-wide reader/writer gate. Normal requests/jobs share it; account
# deletion takes it exclusively. No personal identifiers are used as lock keys.
# A session lock on a pinned connection survives service-level commits, including
# the claim-before-send commits. Deletion is rare; its global scope also covers
# invitations addressed only by email and cross-account audit references.
ACCOUNT_DATA_LOCK = 718314031


@asynccontextmanager
async def account_data_session(
    bind: AsyncEngine = engine,
    *,
    exclusive: bool = False,
) -> AsyncIterator[AsyncSession]:
    async with bind.connect() as connection:
        postgres = connection.dialect.name == "postgresql"
        lock = "pg_advisory_lock" if exclusive else "pg_advisory_lock_shared"
        unlock = "pg_advisory_unlock" if exclusive else "pg_advisory_unlock_shared"
        if postgres:
            try:
                await connection.execute(text(f"SELECT {lock}(:key)"), {"key": ACCOUNT_DATA_LOCK})
                await connection.commit()
            except BaseException:
                await connection.invalidate()
                raise
        try:
            async with AsyncSession(
                bind=connection,
                expire_on_commit=False,
                autoflush=False,
            ) as session:
                try:
                    yield session
                except BaseException:
                    await session.rollback()
                    raise
        finally:
            if postgres:
                try:
                    await connection.execute(
                        text(f"SELECT {unlock}(:key)"),
                        {"key": ACCOUNT_DATA_LOCK},
                    )
                    await connection.commit()
                except BaseException:
                    # Never return a connection carrying a session lock to its pool.
                    await connection.invalidate()
                    raise


async def get_db(request: Request) -> AsyncGenerator[AsyncSession, None]:
    """Keep the account-data gate through the entire request, not just one commit."""
    route = request.scope.get("route")
    exclusive = getattr(route, "name", None) == "delete_own_account"
    async with account_data_session(exclusive=exclusive) as session:
        yield session
