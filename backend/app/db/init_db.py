from app.core.database import init_models
from app.models import (  # noqa: F401  Registers the ORM mappings on Base.metadata
    consent_record,
    medication,
    refresh_token,
    treatment,
    treatment_schedule,
    user,
)


async def create_tables() -> None:
    """Bootstrap the database schema on application startup."""
    await init_models()
