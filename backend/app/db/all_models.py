"""Import every ORM model so that ``Base.metadata`` describes the whole schema.

Alembic (``alembic/env.py``) and the test fixtures read the schema from
``Base.metadata``, which only knows the models that were imported. A new model
has to be imported here, or autogenerate will not see its table.
"""

from app.db.base import Base
from app.models import (  # noqa: F401  Registers the ORM mappings on Base.metadata
    audit,
    caregiver,
    catalog,
    consent_record,
    dose,
    medication,
    refresh_token,
    reminder,
    stock_alert,
    summary,
    summary_share,
    treatment,
    treatment_schedule,
    user,
)

metadata = Base.metadata
