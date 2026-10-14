from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from app.core.timezone import end_of_day, start_of_day
from app.tasks.dose_calculator import dose_instants, repeats_daily

ARGENTINA = ZoneInfo("America/Argentina/Buenos_Aires")
MADRID = ZoneInfo("Europe/Madrid")
START = date(2026, 10, 13)


def utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


def instants(
    frequency_hours: int,
    times: list[time],
    *,
    since: datetime,
    until: datetime,
    start_date: date = START,
    end_date: date | None = None,
    zone: ZoneInfo = ARGENTINA,
) -> list[datetime]:
    return dose_instants(
        start_date=start_date,
        end_date=end_date,
        frequency_hours=frequency_hours,
        times=times,
        zone=zone,
        since=since,
        until=until,
    )


def local(values: list[datetime], zone: ZoneInfo = ARGENTINA) -> list[str]:
    return [value.astimezone(zone).strftime("%d %H:%M") for value in values]


@pytest.mark.parametrize(
    ("frequency_hours", "expected"),
    [(1, True), (8, True), (12, True), (24, True), (5, False), (36, False), (48, False)],
)
def test_repeats_daily(frequency_hours: int, expected: bool) -> None:
    assert repeats_daily(frequency_hours) is expected


def test_same_times_every_day_in_the_account_zone() -> None:
    result = instants(
        8,
        [time(8), time(16), time(0)],
        since=start_of_day(START, ARGENTINA),
        until=end_of_day(START + timedelta(days=1), ARGENTINA),
    )

    assert local(result) == [
        "13 00:00", "13 08:00", "13 16:00", "14 00:00", "14 08:00", "14 16:00",
    ]
    # 08:00 in Buenos Aires (UTC-3) is 11:00 UTC.
    assert result[1] == utc(2026, 10, 13, 11)
    assert all(value.tzinfo == timezone.utc for value in result)


def test_period_bounds_are_read_in_the_account_zone() -> None:
    """Start and end dates count whole days of the account's calendar, both included."""
    result = instants(
        12,
        [time(9), time(21)],
        start_date=date(2026, 10, 14),
        end_date=date(2026, 10, 15),
        since=utc(2026, 10, 1),
        until=utc(2026, 11, 1),
    )

    assert local(result) == ["14 09:00", "14 21:00", "15 09:00", "15 21:00"]


def test_window_cuts_to_since_and_until() -> None:
    result = instants(
        6,
        [time(0), time(6), time(12), time(18)],
        since=utc(2026, 10, 13, 12),  # 09:00 in Buenos Aires
        until=utc(2026, 10, 13, 21),  # 18:00, excluded
    )

    assert local(result) == ["13 12:00"]


def test_every_48_hours_is_every_other_day_from_the_start_date() -> None:
    result = instants(
        48,
        [time(22)],
        since=start_of_day(date(2026, 10, 14), ARGENTINA),
        until=end_of_day(date(2026, 10, 20), ARGENTINA),
    )

    assert local(result) == ["15 22:00", "17 22:00", "19 22:00"]


def test_every_5_hours_counts_from_the_first_dose_across_midnight() -> None:
    result = instants(
        5,
        [time(8)],
        since=start_of_day(START, ARGENTINA),
        until=end_of_day(START + timedelta(days=1), ARGENTINA),
    )

    assert local(result) == [
        "13 08:00", "13 13:00", "13 18:00", "13 23:00",
        "14 04:00", "14 09:00", "14 14:00", "14 19:00",
    ]


def test_every_36_hours() -> None:
    result = instants(
        36,
        [time(8)],
        since=start_of_day(START, ARGENTINA),
        until=end_of_day(START + timedelta(days=3), ARGENTINA),
    )

    assert local(result) == ["13 08:00", "14 20:00", "16 08:00"]


@pytest.mark.parametrize(
    ("frequency_hours", "times"),
    [(8, [time(7), time(15), time(23)]), (24, [time(8)]), (48, [time(8)]), (5, [time(8)])],
)
def test_generating_by_pieces_gives_the_same_doses(
    frequency_hours: int, times: list[time]
) -> None:
    """The agenda extends the window piece by piece: the seams must not move doses."""
    since = utc(2026, 10, 13, 15, 17)
    middle = utc(2026, 10, 18, 2, 41)
    until = utc(2026, 10, 25)

    whole = instants(frequency_hours, times, since=since, until=until)
    pieces = instants(frequency_hours, times, since=since, until=middle) + instants(
        frequency_hours, times, since=middle, until=until
    )

    assert pieces == whole
    assert whole


@pytest.mark.parametrize("frequency_hours", [24, 48])
def test_daylight_saving_change_keeps_the_wall_clock_time(frequency_hours: int) -> None:
    """Madrid moves its clocks back on 25/10/2026: doses stay at 08:00 local time."""
    result = instants(
        frequency_hours,
        [time(8)],
        start_date=date(2026, 10, 23),
        zone=MADRID,
        since=utc(2026, 10, 23),
        until=utc(2026, 10, 28),
    )

    assert {value.astimezone(MADRID).time() for value in result} == {time(8)}
    assert utc(2026, 10, 23, 6) in result  # summer time, UTC+2
    assert utc(2026, 10, 27, 7) in result  # winter time, UTC+1


def test_without_times_there_are_no_doses() -> None:
    assert instants(8, [], since=utc(2026, 10, 1), until=utc(2026, 11, 1)) == []


def test_continuous_treatment_has_no_end() -> None:
    result = instants(
        24, [time(8)], since=utc(2030, 1, 1), until=end_of_day(date(2030, 1, 3), ARGENTINA)
    )

    assert local(result) == ["01 08:00", "02 08:00", "03 08:00"]
