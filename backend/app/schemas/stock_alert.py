from datetime import datetime

from pydantic import BaseModel, Field


class StockAlertRead(BaseModel):
    """An open low-stock alert. It only informs: nothing is bought (HU20)."""

    id: int
    medication_id: int
    medication_name: str
    presentation: str
    remaining_doses: int = Field(description="Tomas que cubre el stock actual.")
    threshold_doses: int = Field(description="Umbral que la persona configuró.")
    created_at: datetime
