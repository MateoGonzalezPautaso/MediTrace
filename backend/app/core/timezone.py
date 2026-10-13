"""Time zone of each account, and the conversions between its calendar and UTC.

Times of day (``treatment_schedules.time_of_day``) and treatment dates are wall
clock values as the person reads them. To turn "08:00 on 13/10" into an instant
the server needs the account's zone: ``users.timezone``, an IANA name captured
from the browser at registration. The server itself runs in UTC, so nothing here
reads the server's local clock.
"""

from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

# Default for accounts created before the column existed and for registrations
# that do not send a valid zone. Keep it in sync with the server default of
# ``users.timezone`` (model and migration 0003).
DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires"
MAX_TIMEZONE_LENGTH = 64


def is_valid_timezone(name: str) -> bool:
    """Whether ``name`` is an IANA zone known to this server, e.g. ``Europe/Madrid``."""
    if not name or len(name) > MAX_TIMEZONE_LENGTH:
        return False
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return False
    return True


def account_zone(name: str | None) -> ZoneInfo:
    """The zone of an account, falling back to the default if it is unknown."""
    if name and is_valid_timezone(name):
        return ZoneInfo(name)
    return ZoneInfo(DEFAULT_TIMEZONE)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """Normalize a datetime read from the database to an aware UTC value.

    SQLite drops the timezone, so rows loaded there come back naive.
    """
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def local_today(zone: ZoneInfo, now: datetime | None = None) -> date:
    """The current date on the account's calendar, not the server's."""
    return (now or utc_now()).astimezone(zone).date()


def account_today(timezone_name: str | None) -> date:
    """The current date for an account, given its ``users.timezone``."""
    return local_today(account_zone(timezone_name))


def local_instant(day: date, time_of_day: time, zone: ZoneInfo) -> datetime:
    """The UTC instant at which ``day`` ``time_of_day`` happens in ``zone``.

    ``zoneinfo`` resolves daylight saving changes: a time skipped by the change is
    read with the offset in force before it, and a repeated one takes its first
    occurrence (``fold=0``).
    """
    return datetime.combine(day, time_of_day, tzinfo=zone).astimezone(timezone.utc)


def start_of_day(day: date, zone: ZoneInfo) -> datetime:
    """The UTC instant at which ``day`` begins in ``zone``."""
    return local_instant(day, time.min, zone)


def end_of_day(day: date, zone: ZoneInfo) -> datetime:
    """The UTC instant at which ``day`` ends in ``zone`` (exclusive bound)."""
    return start_of_day(day + timedelta(days=1), zone)
