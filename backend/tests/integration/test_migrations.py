"""The Alembic migrations build exactly the schema the models describe.

The API no longer creates tables on startup, so a model change without its
migration would only show up as a broken deploy. These tests run the real
migrations (``alembic/``) on a fresh SQLite file and check that:

* ``upgrade head`` creates every table and ``downgrade base`` removes them again;
* autogenerate finds no difference between the migrated database and the models
  (what ``alembic check`` does), so a forgotten migration fails here;
* the parts autogenerate does not compare (CHECK constraints, server defaults and,
  on SQLite, the expression index) match what ``create_all`` builds from the models.

SQLite cannot reflect expression indexes, so the full comparison including the
case-insensitive unique index only runs against PostgreSQL: point
``TEST_DATABASE_URL`` to an EMPTY, disposable database (its tables are dropped)
to enable it, e.g.
``TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgrespassword@localhost:5432/meditrace_test``.
"""

import os
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any, TypeVar

import pytest
import pytest_asyncio
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, inspect, text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.db.all_models import metadata

BACKEND_DIR = Path(__file__).resolve().parents[2]
POSTGRES_URL = os.environ.get("TEST_DATABASE_URL")
EXPRESSION_INDEX = "uq_medications_user_name_presentation_live"

# Both warnings say the same thing: SQLite cannot reflect the expression index, so
# autogenerate skips it. It is checked separately below.
skip_expression_index_warnings = pytest.mark.filterwarnings(
    "ignore:Skipped unsupported reflection of expression-based index",
    "ignore:autogenerate skipping metadata-specified expression-based index",
)

T = TypeVar("T")


def _alembic_config(connection: Connection) -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    # env.py runs the migrations on this connection instead of building an engine
    # from DATABASE_URL, and leaves the pytest loggers alone.
    config.attributes["connection"] = connection
    config.attributes["configure_logger"] = False
    return config


def _upgrade(connection: Connection, revision: str = "head") -> None:
    command.upgrade(_alembic_config(connection), revision)


def _downgrade(connection: Connection, revision: str = "base") -> None:
    command.downgrade(_alembic_config(connection), revision)


def _differences(connection: Connection) -> list[Any]:
    context = MigrationContext.configure(
        connection,
        opts={"compare_type": True, "target_metadata": metadata},
    )
    return compare_metadata(context, metadata)


def _head_revision() -> str | None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    return ScriptDirectory.from_config(config).get_current_head()


def _current_revision(connection: Connection) -> str | None:
    return MigrationContext.configure(connection).get_current_revision()


def _table_names(connection: Connection) -> set[str]:
    return set(inspect(connection).get_table_names())


async def _run(engine: AsyncEngine, step: Callable[[Connection], T]) -> T:
    async with engine.begin() as connection:
        return await connection.run_sync(step)


@pytest_asyncio.fixture
async def sqlite_engine(tmp_path: Path) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'migrations.db'}")
    yield engine
    await engine.dispose()


@skip_expression_index_warnings
async def test_upgrade_head_creates_every_table_and_downgrade_removes_them(
    sqlite_engine: AsyncEngine,
) -> None:
    await _run(sqlite_engine, _upgrade)

    assert await _run(sqlite_engine, _table_names) == set(metadata.tables) | {"alembic_version"}
    assert await _run(sqlite_engine, _current_revision) == _head_revision()

    await _run(sqlite_engine, _downgrade)
    assert await _run(sqlite_engine, _table_names) == {"alembic_version"}

    # A second upgrade from scratch works too: the downgrade left nothing behind.
    await _run(sqlite_engine, _upgrade)
    assert await _run(sqlite_engine, _differences) == []


@skip_expression_index_warnings
async def test_migrations_match_the_models(sqlite_engine: AsyncEngine) -> None:
    """Fails when a model changed without a migration (``alembic check``)."""
    await _run(sqlite_engine, _upgrade)

    differences = await _run(sqlite_engine, _differences)

    assert differences == [], (
        "Los modelos y las migraciones no coinciden. Generá una migración con "
        "`alembic revision --autogenerate -m \"...\"` y revisala a mano. "
        f"Diferencias: {differences}"
    )


def _describe_schema(connection: Connection) -> dict[str, Any]:
    """What autogenerate does not compare: checks, defaults, keys and raw index SQL."""
    inspector = inspect(connection)
    schema: dict[str, Any] = {}
    for table in sorted(metadata.tables):
        schema[table] = {
            "columns": [
                (column["name"], str(column["type"]), column["nullable"], column["default"])
                for column in inspector.get_columns(table)
            ],
            "primary_key": inspector.get_pk_constraint(table),
            "checks": sorted(
                (check["name"], check["sqltext"])
                for check in inspector.get_check_constraints(table)
            ),
            "foreign_keys": sorted(
                (fk["name"], tuple(fk["constrained_columns"]), fk["referred_table"],
                 tuple(fk["referred_columns"]), fk["options"].get("ondelete"))
                for fk in inspector.get_foreign_keys(table)
            ),
            "unique": sorted(
                (unique["name"], tuple(unique["column_names"]))
                for unique in inspector.get_unique_constraints(table)
            ),
        }
    rows = connection.execute(
        text("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL")
    )
    schema["indexes"] = sorted((name, " ".join(sql.split())) for name, sql in rows)
    return schema


@skip_expression_index_warnings
async def test_migrated_schema_matches_create_all(tmp_path: Path) -> None:
    migrated = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'migrated.db'}")
    created = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'created.db'}")
    try:
        await _run(migrated, _upgrade)
        await _run(created, metadata.create_all)

        migrated_schema = await _run(migrated, _describe_schema)
        created_schema = await _run(created, _describe_schema)
    finally:
        await migrated.dispose()
        await created.dispose()

    assert migrated_schema == created_schema
    # The duplicate check of medication_service relies on this exact index.
    index_sql = dict(migrated_schema["indexes"])[EXPRESSION_INDEX]
    assert index_sql.startswith(f"CREATE UNIQUE INDEX {EXPRESSION_INDEX}")
    assert "lower(name)" in index_sql
    assert "lower(presentation)" in index_sql
    assert "WHERE deleted_at IS NULL" in index_sql


@pytest.mark.skipif(
    POSTGRES_URL is None,
    reason=(
        "Necesita PostgreSQL: definí TEST_DATABASE_URL con una base vacía y descartable "
        "para comparar también el índice por expresión, que SQLite no puede reflejar."
    ),
)
async def test_migrations_match_the_models_on_postgres() -> None:
    assert POSTGRES_URL is not None
    engine = create_async_engine(POSTGRES_URL)
    try:
        await _run(engine, _upgrade)
        assert await _run(engine, _differences) == []
        assert await _run(engine, _current_revision) == _head_revision()

        await _run(engine, _downgrade)
        assert await _run(engine, _table_names) == {"alembic_version"}
    finally:
        await _run(engine, _downgrade)
        await engine.dispose()
