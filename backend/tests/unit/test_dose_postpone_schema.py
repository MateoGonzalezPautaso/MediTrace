"""The body of the postpone request (HU13)."""

from typing import Any

import pytest
from pydantic import ValidationError

from app.schemas.dose import MAX_POSTPONE_MINUTES, MIN_POSTPONE_MINUTES, DosePostpone


def test_accepts_minutes() -> None:
    assert DosePostpone(minutes=15).minutes == 15


def test_accepts_an_exact_instant_with_zone() -> None:
    body = DosePostpone(remind_at="2026-10-13T01:00:00Z")  # type: ignore[arg-type]

    assert body.remind_at is not None and body.remind_at.utcoffset() is not None


@pytest.mark.parametrize("minutes", [MIN_POSTPONE_MINUTES, MAX_POSTPONE_MINUTES])
def test_accepts_the_limits_of_minutes(minutes: int) -> None:
    assert DosePostpone(minutes=minutes).minutes == minutes


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"minutes": 15, "remind_at": "2026-10-13T01:00:00Z"},
        {"remind_at": "2026-10-13T01:00:00"},
        {"minutes": MIN_POSTPONE_MINUTES - 1},
        {"minutes": MAX_POSTPONE_MINUTES + 1},
        {"minutes": 15, "status": "taken"},
    ],
    ids=["nothing", "both", "naive-instant", "too-few", "too-many", "extra-field"],
)
def test_rejects_invalid_bodies(data: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        DosePostpone(**data)
