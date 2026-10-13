from datetime import time

import pytest
from pydantic import ValidationError

from app.schemas.schedule import (
    ScheduleRead,
    ScheduleUpdate,
    required_times_per_day,
    spacing_error,
    spacing_tolerance_minutes,
)


@pytest.mark.parametrize(
    "times",
    [
        [],
        ["25:00"],
        ["08:60"],
        ["no es un horario"],
        ["08:00:30"],
        ["08:00Z"],
        ["08:00", "08:00"],
        [f"{hour:02d}:30" for hour in range(24)] + ["00:45"],
    ],
)
def test_rejects_invalid_times(times: list[str]) -> None:
    with pytest.raises(ValidationError):
        ScheduleUpdate.model_validate({"times": times})


def test_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        ScheduleUpdate.model_validate({"times": ["08:00"], "treatment_id": 2})


def test_sorts_times_chronologically() -> None:
    data = ScheduleUpdate.model_validate({"times": ["20:00", "08:00", "14:30"]})
    assert data.times == [time(8, 0), time(14, 30), time(20, 0)]


def test_accepts_one_time_per_hour() -> None:
    data = ScheduleUpdate.model_validate({"times": [f"{hour:02d}:00" for hour in range(24)]})
    assert len(data.times) == 24


@pytest.mark.parametrize(
    ("frequency_hours", "expected"),
    # Every 5 or 18 hours does not repeat daily: only the time of the first dose.
    [(1, 24), (6, 4), (8, 3), (12, 2), (24, 1), (48, 1), (72, 1), (5, 1), (18, 1)],
)
def test_required_times_per_day(frequency_hours: int, expected: int) -> None:
    assert required_times_per_day(frequency_hours) == expected


def test_read_serializes_times_as_hours_and_minutes() -> None:
    schedule = ScheduleRead(treatment_id=1, frequency_hours=12, times=[time(8), time(20)])
    assert schedule.model_dump(mode="json") == {
        "treatment_id": 1,
        "frequency_hours": 12,
        "times": ["08:00", "20:00"],
        "required_times": 2,
    }


def _times(*values: str) -> list[time]:
    return [time.fromisoformat(value) for value in values]


@pytest.mark.parametrize(
    ("frequency_hours", "expected"),
    [(1, 15), (2, 30), (3, 45), (4, 60), (6, 60), (8, 60), (12, 60)],
)
def test_spacing_tolerance(frequency_hours: int, expected: int) -> None:
    assert spacing_tolerance_minutes(frequency_hours) == expected


@pytest.mark.parametrize(
    ("frequency_hours", "times"),
    [
        (8, _times("08:00", "16:00", "00:00")),
        (8, _times("07:30", "15:00", "23:00")),
        (8, _times("00:00", "07:00", "16:00")),  # gaps 7h, 9h and 8h: all within one hour
        (12, _times("08:00", "20:00")),
        (12, _times("23:30", "11:00")),  # wraps around midnight
        (1, [time(hour) for hour in range(24)]),
        (5, _times("07:00")),  # does not repeat daily: not checked
        (24, _times("03:00")),
        (8, _times("08:00", "09:00")),  # wrong amount: reported by the count check instead
    ],
)
def test_spacing_accepts(frequency_hours: int, times: list[time]) -> None:
    assert spacing_error(frequency_hours, times) is None


@pytest.mark.parametrize(
    ("frequency_hours", "times"),
    [
        (8, _times("08:00", "09:00", "10:00")),
        (8, _times("00:00", "06:59", "16:00")),
        (12, _times("08:00", "10:00")),
        (12, _times("08:00", "21:01")),
        (1, [time(hour) for hour in range(23)] + [time(23, 16)]),
    ],
)
def test_spacing_rejects(frequency_hours: int, times: list[time]) -> None:
    message = spacing_error(frequency_hours, times)
    assert message is not None
    assert f"cada {frequency_hours} horas" in message
