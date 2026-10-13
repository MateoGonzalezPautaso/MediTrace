"""When the doses of a treatment are due (HU08).

Pure functions, without database access: ``dose_service`` decides which window to
materialize and stores the result. Every instant is returned in UTC.

How the frequency is read:

* **Divides 24 and is shorter than a day** (every 1, 2, 3, 4, 6, 8 or 12 hours):
  the same times every day, one dose per configured time.
* **A whole number of days** (every 24, 48, 72… hours): one dose at the configured
  time every that many days, counted from the start date. Every 48 hours is every
  other day at the same wall clock time, also across daylight saving changes.
* **Anything else** (every 5 hours, every 36 hours…): the doses do not repeat at
  the same times every day. The first one is on the start date at the configured
  time and each next one adds ``frequency_hours``.

In the last two cases the schedule has a single time (see ``schemas/schedule``).
"""

import math
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.timezone import end_of_day, local_instant, start_of_day


def repeats_daily(frequency_hours: int) -> bool:
    """Whether the doses fall at the same times every day."""
    return frequency_hours <= 24 and 24 % frequency_hours == 0


def dose_instants(
    *,
    start_date: date,
    end_date: date | None,
    frequency_hours: int,
    times: list[time],
    zone: ZoneInfo,
    since: datetime,
    until: datetime,
) -> list[datetime]:
    """The UTC instants in ``[since, until)`` at which the treatment has a dose.

    Only instants inside the treatment period count: from the start of
    ``start_date`` to the end of ``end_date`` (no end when it is continuous), both
    read in ``zone``. Returns them sorted and without repetitions.
    """
    if not times:
        return []
    lower = max(since, start_of_day(start_date, zone))
    upper = until if end_date is None else min(until, end_of_day(end_date, zone))
    if lower >= upper:
        return []

    if frequency_hours < 24 and repeats_daily(frequency_hours):
        instants = _same_times_every_day(times, zone, lower, upper)
    elif frequency_hours % 24 == 0:
        step_days = frequency_hours // 24
        instants = _every_some_days(start_date, step_days, min(times), zone, lower, upper)
    else:
        instants = _fixed_interval(start_date, frequency_hours, min(times), zone, lower, upper)
    return sorted(set(instants))


def _local_days(zone: ZoneInfo, lower: datetime, upper: datetime) -> list[date]:
    """Every calendar day of ``zone`` that overlaps ``[lower, upper)``."""
    first = lower.astimezone(zone).date()
    last = (upper - timedelta(microseconds=1)).astimezone(zone).date()
    return [first + timedelta(days=offset) for offset in range((last - first).days + 1)]


def _same_times_every_day(
    times: list[time], zone: ZoneInfo, lower: datetime, upper: datetime
) -> list[datetime]:
    return [
        instant
        for day in _local_days(zone, lower, upper)
        for time_of_day in times
        if lower <= (instant := local_instant(day, time_of_day, zone)) < upper
    ]


def _every_some_days(
    start_date: date,
    step_days: int,
    time_of_day: time,
    zone: ZoneInfo,
    lower: datetime,
    upper: datetime,
) -> list[datetime]:
    # First step whose day can still fall inside the window.
    elapsed = (lower.astimezone(zone).date() - start_date).days
    step = max(0, elapsed // step_days)
    instants: list[datetime] = []
    while True:
        instant = local_instant(start_date + timedelta(days=step * step_days), time_of_day, zone)
        if instant >= upper:
            return instants
        if instant >= lower:
            instants.append(instant)
        step += 1


def _fixed_interval(
    start_date: date,
    frequency_hours: int,
    time_of_day: time,
    zone: ZoneInfo,
    lower: datetime,
    upper: datetime,
) -> list[datetime]:
    interval = timedelta(hours=frequency_hours)
    first = local_instant(start_date, time_of_day, zone)
    step = max(0, math.ceil((lower - first) / interval))
    instants: list[datetime] = []
    instant = first + step * interval
    while instant < upper:
        instants.append(instant)
        instant += interval
    return instants
