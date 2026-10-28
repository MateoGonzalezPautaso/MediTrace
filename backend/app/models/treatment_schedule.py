from datetime import time

from sqlalchemy import ForeignKey, Time, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TreatmentSchedule(Base):
    """A time of day at which a dose of the treatment is due."""

    __tablename__ = "treatment_schedules"
    __table_args__ = (
        UniqueConstraint("treatment_id", "time_of_day", name="uq_treatment_schedule_time"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    treatment_id: Mapped[int] = mapped_column(
        # No index of its own: uq_treatment_schedule_time starts with treatment_id.
        ForeignKey("treatments.id", ondelete="CASCADE")
    )
    # Wall-clock time as the user reads it on their own clock, without timezone
    time_of_day: Mapped[time] = mapped_column(Time)
