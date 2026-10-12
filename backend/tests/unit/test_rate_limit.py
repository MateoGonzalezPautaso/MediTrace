import pytest

from app.core.rate_limit import RateLimitExceeded, RateLimitRule, SlidingWindowRateLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


RULE = RateLimitRule(limit=3, window_seconds=60)


def test_allows_up_to_the_limit_then_refuses() -> None:
    limiter = SlidingWindowRateLimiter(clock=FakeClock())

    for _ in range(3):
        limiter.hit("login:ip", RULE)

    with pytest.raises(RateLimitExceeded):
        limiter.hit("login:ip", RULE)


def test_retry_after_counts_down_to_the_oldest_hit_leaving_the_window() -> None:
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(clock=clock)
    limiter.hit("k", RULE)
    clock.now += 10
    limiter.hit("k", RULE)
    limiter.hit("k", RULE)
    clock.now += 5

    with pytest.raises(RateLimitExceeded) as error:
        limiter.hit("k", RULE)

    # The first hit was 15 s ago, so it leaves the 60 s window in 45 s.
    assert error.value.retry_after == 45


def test_the_window_slides() -> None:
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(clock=clock)
    for _ in range(3):
        limiter.hit("k", RULE)
        clock.now += 10

    clock.now += 31  # the first hit is now 61 s old
    limiter.hit("k", RULE)
    with pytest.raises(RateLimitExceeded):
        limiter.hit("k", RULE)


def test_refused_hits_do_not_extend_the_block() -> None:
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(clock=clock)
    for _ in range(3):
        limiter.hit("k", RULE)
    for _ in range(10):
        clock.now += 5
        with pytest.raises(RateLimitExceeded):
            limiter.hit("k", RULE)

    clock.now += 11  # 61 s after the three accepted hits
    limiter.hit("k", RULE)


def test_keys_are_independent() -> None:
    limiter = SlidingWindowRateLimiter(clock=FakeClock())
    for _ in range(3):
        limiter.hit("login:1.2.3.4:ana@example.com", RULE)

    limiter.hit("login:1.2.3.4:bruno@example.com", RULE)
    limiter.hit("login:5.6.7.8:ana@example.com", RULE)


def test_reset_forgets_every_hit() -> None:
    limiter = SlidingWindowRateLimiter(clock=FakeClock())
    for _ in range(3):
        limiter.hit("k", RULE)

    limiter.reset()

    limiter.hit("k", RULE)


def test_retry_after_is_at_least_one_second() -> None:
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(clock=clock)
    rule = RateLimitRule(limit=1, window_seconds=1)
    limiter.hit("k", rule)
    clock.now += 0.999

    with pytest.raises(RateLimitExceeded) as error:
        limiter.hit("k", rule)

    assert error.value.retry_after == 1


def test_idle_keys_are_swept() -> None:
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(clock=clock)
    limiter.hit("old", RULE)
    clock.now += 120

    for index in range(SlidingWindowRateLimiter._SWEEP_EVERY):
        limiter.hit(f"new-{index}", RULE)

    assert "old" not in limiter._hits
