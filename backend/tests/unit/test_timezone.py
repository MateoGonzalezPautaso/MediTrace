from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

import pytest

from app.core.timezone import (
    DEFAULT_TIMEZONE,
    account_zone,
    as_utc,
    is_valid_timezone,
    local_instant,
    local_today,
)


@pytest.mark.parametrize(
    "name", ["America/Argentina/Buenos_Aires", "America/Argentina/Cordoba", "Europe/Madrid", "UTC"]
)
def test_accepts_iana_zones(name: str) -> None:
    assert is_valid_timezone(name)


@pytest.mark.parametrize(
    "name", ["", "Mars/Olympus", "GMT-3 Buenos Aires", "../etc/passwd", "A" * 65]
)
def test_rejects_unknown_zones(name: str) -> None:
    assert not is_valid_timezone(name)


@pytest.mark.parametrize("name", [None, "", "Mars/Olympus"])
def test_unknown_account_zone_falls_back_to_argentina(name: str | None) -> None:
    assert account_zone(name) == ZoneInfo(DEFAULT_TIMEZONE)


def test_today_is_read_on_the_account_calendar() -> None:
    """At 21:30 in Buenos Aires the server (UTC) is already on the next day."""
    now = datetime(2026, 10, 13, 0, 30, tzinfo=timezone.utc)

    assert local_today(ZoneInfo(DEFAULT_TIMEZONE), now) == date(2026, 10, 12)
    assert local_today(ZoneInfo("UTC"), now) == date(2026, 10, 13)


def test_local_instant_is_utc() -> None:
    instant = local_instant(date(2026, 10, 13), time(8), ZoneInfo(DEFAULT_TIMEZONE))

    assert instant == datetime(2026, 10, 13, 11, tzinfo=timezone.utc)


def test_as_utc_treats_naive_values_as_utc() -> None:
    assert as_utc(datetime(2026, 10, 13, 11)) == datetime(2026, 10, 13, 11, tzinfo=timezone.utc)
