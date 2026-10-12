"""Small in-memory sliding-window rate limiter for the authentication endpoints.

Limits live in the memory of the process, so they are per worker and are lost on
restart. That is enough while the API runs as a single uvicorn worker, which is
how both docker-compose and the Dockerfile start it. Running several workers or
replicas multiplies the effective limit by their number; at that point the
counters have to move to a shared store (for example Redis).

The key is built from ``request.client.host``. Behind a reverse proxy that is the
proxy's address, so the proxy has to forward the real client address (uvicorn's
``--proxy-headers`` with ``--forwarded-allow-ips``) before these limits mean
anything per person.
"""

import math
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class RateLimitRule:
    """At most ``limit`` hits within any window of ``window_seconds``."""

    limit: int
    window_seconds: float


class RateLimitExceeded(Exception):
    """Raised when a key went over its rule. Carries the wait in whole seconds."""

    def __init__(self, retry_after: int) -> None:
        super().__init__(f"Rate limit exceeded, retry after {retry_after}s")
        self.retry_after = retry_after


class SlidingWindowRateLimiter:
    """Remember the timestamp of each hit per key and refuse the ones over the limit.

    ``clock`` is injectable so tests can move time forward without sleeping.
    """

    # Every this many calls, keys whose hits are all older than the longest window
    # seen are dropped, so memory does not grow with every address ever seen.
    _SWEEP_EVERY = 1024

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._calls = 0
        self._longest_window = 0.0

    def hit(self, key: str, rule: RateLimitRule) -> None:
        """Record a hit for ``key``, or raise if it would go over ``rule``.

        A refused hit is not recorded, so a client that keeps retrying while
        blocked does not push its own unblock time further away.

        Raises:
            RateLimitExceeded: with the seconds left until the oldest hit in the
                window expires.
        """
        now = self._clock()
        with self._lock:
            self._longest_window = max(self._longest_window, rule.window_seconds)
            self._calls += 1
            if self._calls % self._SWEEP_EVERY == 0:
                self._sweep(now)

            hits = self._hits.setdefault(key, deque())
            cutoff = now - rule.window_seconds
            while hits and hits[0] <= cutoff:
                hits.popleft()

            if len(hits) >= rule.limit:
                retry_after = hits[0] + rule.window_seconds - now
                raise RateLimitExceeded(max(1, math.ceil(retry_after)))

            hits.append(now)

    def reset(self) -> None:
        """Forget every hit. Used by the test fixtures."""
        with self._lock:
            self._hits.clear()
            self._calls = 0

    def _sweep(self, now: float) -> None:
        cutoff = now - self._longest_window
        stale = [key for key, hits in self._hits.items() if not hits or hits[-1] <= cutoff]
        for key in stale:
            del self._hits[key]


# Shared by the whole process. Tests call ``rate_limiter.reset()`` between cases.
rate_limiter = SlidingWindowRateLimiter()
