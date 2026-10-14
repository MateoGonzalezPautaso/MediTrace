from datetime import time

from pydantic import BaseModel, ConfigDict, computed_field, field_serializer, field_validator

MAX_TIMES_PER_DAY = 24


def required_times_per_day(frequency_hours: int) -> int:
    """How many times of day a treatment taken every ``frequency_hours`` needs.

    When the interval divides 24 the doses repeat at the same times every day, one
    per time. Otherwise (every 24, 48 or 5 hours) a single time is asked: the one
    of the first dose, from which the next ones are counted (HU08).
    """
    if frequency_hours < 24 and 24 % frequency_hours == 0:
        return 24 // frequency_hours
    return 1


def spacing_tolerance_minutes(frequency_hours: int) -> int:
    """How far each gap between times may drift from ``frequency_hours``.

    A quarter of the interval, capped at one hour: every 8 hours allows 07:30,
    15:00 and 23:00, while every hour only allows a quarter of an hour.
    """
    return min(60, frequency_hours * 15)


def repeats_daily(frequency_hours: int) -> bool:
    """Whether the doses of that frequency fall at the same times every day."""
    return frequency_hours <= 24 and 24 % frequency_hours == 0


def times_count_message(frequency_hours: int) -> str:
    """Explain how many times of day a treatment of this frequency expects.

    The schedule endpoint and the treatment update share it, so the person reads
    the same explanation whichever way they changed the configuration.
    """
    if repeats_daily(frequency_hours):
        required = required_times_per_day(frequency_hours)
        return (
            f"El tratamiento es cada {frequency_hours} horas: "
            f"indicá {required} {'horario' if required == 1 else 'horarios'} por día."
        )
    return (
        f"El tratamiento es cada {frequency_hours} horas: indicá un solo horario, "
        "el de la primera toma. Las siguientes se calculan desde la fecha de inicio."
    )


def normalize_times(times: list[time]) -> list[time]:
    """Validate the times of a schedule and return them sorted.

    Raises:
        ValueError: with the Spanish message to show, so a field validator points
            the 422 at ``["body", "times"]``.
    """
    if not times:
        raise ValueError("Indicá al menos un horario.")
    if len(times) > MAX_TIMES_PER_DAY:
        raise ValueError(f"Podés indicar como máximo {MAX_TIMES_PER_DAY} horarios.")
    for value in times:
        if value.tzinfo is not None:
            raise ValueError("Ingresá el horario sin zona horaria, por ejemplo 08:00.")
        if value.second or value.microsecond:
            raise ValueError("Ingresá el horario en horas y minutos, por ejemplo 08:00.")
    if len(set(times)) != len(times):
        raise ValueError("No repitas el mismo horario.")
    return sorted(times)


def spacing_error(frequency_hours: int, times: list[time]) -> str | None:
    """Explain why ``times`` are not spread every ``frequency_hours``, or None.

    Only checked when the interval repeats at the same times every day (it
    divides 24 and is shorter than a day) and the amount of times already
    matches. The gaps are measured around the clock, so the last time of the day
    and the first one of the next day count as one more gap.
    """
    required = required_times_per_day(frequency_hours)
    if frequency_hours >= 24 or 24 % frequency_hours or len(times) != required:
        return None

    minutes = sorted(value.hour * 60 + value.minute for value in times)
    expected = frequency_hours * 60
    tolerance = spacing_tolerance_minutes(frequency_hours)
    gaps = [
        (minutes[(index + 1) % len(minutes)] - minutes[index]) % (24 * 60)
        for index in range(len(minutes))
    ]
    if all(abs(gap - expected) <= tolerance for gap in gaps):
        return None
    return (
        f"Los horarios tienen que estar separados cada {frequency_hours} horas "
        f"(con hasta {tolerance} minutos de diferencia)."
    )


class ScheduleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    times: list[time]

    # A field validator, so the 422 points at ``["body", "times"]``.
    @field_validator("times")
    @classmethod
    def validate_times(cls, times: list[time]) -> list[time]:
        return normalize_times(times)


class ScheduleRead(BaseModel):
    treatment_id: int
    frequency_hours: int
    times: list[time]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def required_times(self) -> int:
        return required_times_per_day(self.frequency_hours)

    @field_serializer("times")
    def serialize_times(self, times: list[time]) -> list[str]:
        return [value.strftime("%H:%M") for value in times]
