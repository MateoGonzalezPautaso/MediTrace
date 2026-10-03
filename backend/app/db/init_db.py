from app.core.database import init_models
from app.models import user  # noqa: F401  Registers the ORM mapping on Base.metadata


async def create_tables() -> None:
    """Bootstrap the database schema on application startup."""
    await init_models()