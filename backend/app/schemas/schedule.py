from datetime import time
from typing import Self

from pydantic import BaseModel, ConfigDict, computed_field, field_serializer, model_validator

MAX_TIMES_PER_DAY = 24


def required_times_per_day(frequency_hours: int) -> int | None:
    """How many times of day a treatment taken every ``frequency_hours`` needs.

    Returns None when the interval does not repeat at the same times every day
    (e.g. every 5 hours), in which case the amount is not checked.
    """
    if frequency_hours >= 24:
        return 1
    if 24 % frequency_hours == 0:
        return 24 // frequency_hours
    return None


class ScheduleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    times: list[time]

    @model_validator(mode="after")
    def validate_times(self) -> Self:
        if not self.times:
            raise ValueError("Indicá al menos un horario.")
        if len(self.times) > MAX_TIMES_PER_DAY:
            raise ValueError(f"Podés indicar como máximo {MAX_TIMES_PER_DAY} horarios.")
        for value in self.times:
            if value.tzinfo is not None:
                raise ValueError("Ingresá el horario sin zona horaria, por ejemplo 08:00.")
            if value.second or value.microsecond:
                raise ValueError("Ingresá el horario en horas y minutos, por ejemplo 08:00.")
        if len(set(self.times)) != len(self.times):
            raise ValueError("No repitas el mismo horario.")
        self.times = sorted(self.times)
        return self


class ScheduleRead(BaseModel):
    treatment_id: int
    frequency_hours: int
    times: list[time]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def required_times(self) -> int | None:
        return required_times_per_day(self.frequency_hours)

    @field_serializer("times")
    def serialize_times(self, times: list[time]) -> list[str]:
        return [value.strftime("%H:%M") for value in times]
