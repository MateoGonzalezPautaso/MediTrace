from datetime import time

import pytest
from pydantic import ValidationError

from app.schemas.schedule import ScheduleRead, ScheduleUpdate, required_times_per_day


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
    [(1, 24), (6, 4), (8, 3), (12, 2), (24, 1), (48, 1), (72, 1), (5, None), (18, None)],
)
def test_required_times_per_day(frequency_hours: int, expected: int | None) -> None:
    assert required_times_per_day(frequency_hours) == expected


def test_read_serializes_times_as_hours_and_minutes() -> None:
    schedule = ScheduleRead(treatment_id=1, frequency_hours=12, times=[time(8), time(20)])
    assert schedule.model_dump(mode="json") == {
        "treatment_id": 1,
        "frequency_hours": 12,
        "times": ["08:00", "20:00"],
        "required_times": 2,
    }
