from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

# Deterministic names for the constraints and indexes the models leave unnamed, so
# Alembic migrations create, compare and drop them by the same name on every
# database. Explicit names in the models win. Check constraints get no automatic
# name on purpose: with ``%(constraint_name)s`` SQLAlchemy refuses an unnamed check,
# so every check has to be named in its model.
NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Declarative base shared by every ORM model."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)
