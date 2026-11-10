import asyncio
import time
from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncConnection,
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

# Deletion never queues for the gate: in PostgreSQL a waiting exclusive lock makes
# every new shared request wait behind it, so one deletion (even with a wrong
# password) would stall every account until the slowest request in flight ends.
# It polls with pg_try_advisory_lock, which never blocks anyone, and gives up after
# this long.
EXCLUSIVE_WAIT_SECONDS = 15.0
EXCLUSIVE_POLL_SECONDS = 0.05
_GATE = "account_data_gate"


class AccountDataBusyError(Exception):
    """The exclusive gate stayed busy for ``EXCLUSIVE_WAIT_SECONDS``."""


@dataclass
class _GateState:
    connection: AsyncConnection
    postgres: bool
    exclusive_held: bool = False


@asynccontextmanager
async def account_data_session(
    bind: AsyncEngine = engine,
    *,
    exclusive: bool = False,
) -> AsyncIterator[AsyncSession]:
    """A session that holds the account-data gate on its own connection.

    Normally it holds the gate shared from the start. With ``exclusive`` it starts
    without the gate, so it never blocks anyone while it validates the request;
    ``hold_exclusive_gate`` takes it exclusively once the deletion is going ahead.
    """
    async with bind.connect() as connection:
        state = _GateState(connection, connection.dialect.name == "postgresql")
        shared = state.postgres and not exclusive
        if shared:
            try:
                await connection.execute(
                    text("SELECT pg_advisory_lock_shared(:key)"), {"key": ACCOUNT_DATA_LOCK}
                )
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
                if exclusive:
                    session.info[_GATE] = state
                try:
                    yield session
                except BaseException:
                    await session.rollback()
                    raise
        finally:
            unlock = (
                "pg_advisory_unlock_shared" if shared
                else "pg_advisory_unlock" if state.exclusive_held
                else None
            )
            if unlock is not None:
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


async def hold_exclusive_gate(session: AsyncSession, wait_seconds: float | None = None) -> None:
    """Take the gate exclusively until the session's ``account_data_session`` ends.

    It waits for the requests and jobs in flight to finish, without making new ones
    wait meanwhile.

    Raises:
        AccountDataBusyError: the gate did not free up within ``wait_seconds``
            (``EXCLUSIVE_WAIT_SECONDS`` by default).
    """
    state = session.info.get(_GATE)
    # A session from somewhere else (the tests' own) has no gate to take.
    if not isinstance(state, _GateState) or not state.postgres or state.exclusive_held:
        return
    deadline = time.monotonic() + (EXCLUSIVE_WAIT_SECONDS if wait_seconds is None else wait_seconds)
    while True:
        taken = await state.connection.scalar(
            text("SELECT pg_try_advisory_lock(:key)"), {"key": ACCOUNT_DATA_LOCK}
        )
        if taken:
            state.exclusive_held = True
            return
        if time.monotonic() >= deadline:
            raise AccountDataBusyError
        await asyncio.sleep(EXCLUSIVE_POLL_SECONDS)


# Routes that only read after authenticating and then spend long without the
# database: their session is not pinned to a connection and holds no gate, so
# ``release_connection`` can give the connection back meanwhile. A photo scan
# waits for an OCR slot and reads for up to tens of seconds; holding a connection
# all that time, a few scans used up the pool and froze every other request.
UNPINNED_ROUTES = frozenset({"scan_medication_photo"})
_UNPINNED = "unpinned"


@asynccontextmanager
async def route_session(
    route_name: str | None, bind: AsyncEngine = engine
) -> AsyncIterator[AsyncSession]:
    """The session of a request to the route ``route_name`` (see ``get_db``)."""
    if route_name in UNPINNED_ROUTES:
        async with AsyncSession(bind=bind, expire_on_commit=False, autoflush=False) as session:
            session.info[_UNPINNED] = True
            yield session
        return
    async with account_data_session(
        bind, exclusive=route_name == "delete_own_account"
    ) as session:
        yield session


async def release_connection(session: AsyncSession) -> None:
    """End the read transaction so the connection goes back to the pool.

    Only for the sessions of ``UNPINNED_ROUTES``; the session opens a new
    transaction if it is used again. Other sessions are left as they are.
    """
    if session.info.get(_UNPINNED):
        await session.rollback()


async def get_db(request: Request) -> AsyncGenerator[AsyncSession, None]:
    """Keep the account-data gate through the entire request, not just one commit.

    Account deletion opens its session without the gate and takes it exclusively
    only after checking the request and the password (``hold_exclusive_gate``).
    The routes in ``UNPINNED_ROUTES`` get a session without the gate.
    """
    route = request.scope.get("route")
    async with route_session(getattr(route, "name", None)) as session:
        yield session
