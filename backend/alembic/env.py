"""Alembic environment of the MediTrace backend.

The URL comes from the application settings (``DATABASE_URL``), never from
``alembic.ini``, so migrations always target the same database as the API.

Callers that already hold a connection (the migration tests) can pass it in
``config.attributes["connection"]``; it is then used as is and no engine is built.
"""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.db.all_models import metadata

config = context.config

# Logging setup from alembic.ini. Skipped when the caller asks for it, so running
# migrations from the test suite does not reset the loggers pytest configured.
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = metadata


def _configure(**options: object) -> None:
    context.configure(
        target_metadata=target_metadata,
        # Detect column type changes too, not only added or removed columns.
        compare_type=True,
        # Batch operations keep future ALTERs runnable on SQLite (the migration
        # tests); on PostgreSQL they emit plain ALTER TABLE statements.
        render_as_batch=True,
        **options,
    )


def run_migrations_offline() -> None:
    """Emit the SQL to stdout instead of running it (``alembic upgrade --sql``)."""
    _configure(
        url=get_settings().database_url,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    _configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Run the migrations through the async driver the API uses (asyncpg)."""
    engine = create_async_engine(get_settings().database_url, poolclass=pool.NullPool)
    try:
        async with engine.connect() as connection:
            await connection.run_sync(do_run_migrations)
    finally:
        await engine.dispose()


def run_migrations_online() -> None:
    connection = config.attributes.get("connection")
    if isinstance(connection, Connection):
        do_run_migrations(connection)
        return
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
