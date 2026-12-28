"""A small in-memory rate limiter for the auth endpoints.

It counts requests per key (client IP, or email for failed logins) in a
sliding time window. State lives in this process, so it resets on restart
and isn't shared between instances. That's enough for a single backend
instance. With several instances, move the counters to Redis.
"""
import math
from typing import Optional
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status # type: ignore

from app.core.config import RATE_LIMIT_ENABLED


class RateLimiter:
    def __init__(self, limit: int, window_seconds: int, message: str):
        self.limit = limit
        self.window = window_seconds
        self.message = message
        self._hits = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, hits: deque, now: float) -> None:
        while hits and hits[0] <= now - self.window:
            hits.popleft()

    def check(self, key: str) -> None:
        """Raise 429 if `key` has used up its allowance. Doesn't record a hit."""
        if not RATE_LIMIT_ENABLED:
            return

        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            self._prune(hits, now)
            if len(hits) >= self.limit:
                retry_after = math.ceil(hits[0] + self.window - now)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"{self.message} Try again in {_describe(retry_after)}.",
                    headers={"Retry-After": str(retry_after)},
                )

    def hit(self, key: str) -> None:
        if not RATE_LIMIT_ENABLED:
            return

        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            self._prune(hits, now)
            hits.append(now)

            # Keep memory bounded if many different keys show up.
            if len(self._hits) > 10_000:
                for stale in [k for k, v in self._hits.items() if not v]:
                    del self._hits[stale]

    def check_and_hit(self, key: str) -> None:
        self.check(key)
        self.hit(key)

    def reset(self, key: Optional[str] = None) -> None:
        with self._lock:
            if key is None:
                self._hits.clear()
            else:
                self._hits.pop(key, None)


def _describe(seconds: int) -> str:
    if seconds < 60:
        return f"{seconds} second{'s' if seconds != 1 else ''}"
    minutes = math.ceil(seconds / 60)
    return f"{minutes} minute{'s' if minutes != 1 else ''}"


def client_ip(request: Request) -> str:
    # Behind a hosting proxy, uvicorn's --proxy-headers sets request.client
    # from X-Forwarded-For.
    return request.client.host if request.client else "unknown"


# Any login attempt, per IP: stops one machine hammering the endpoint.
login_ip_limiter = RateLimiter(
    limit=20, window_seconds=60, message="Too many login attempts."
)

# Failed logins per email: stops password guessing on one account from
# many IPs. Cleared after a successful login.
login_failure_limiter = RateLimiter(
    limit=10, window_seconds=15 * 60, message="Too many failed logins for this account."
)

# New accounts per IP.
register_ip_limiter = RateLimiter(
    limit=10, window_seconds=60 * 60, message="Too many accounts created from this network."
)

# Wrong passwords per signed-in user, when confirming a change to the account.
password_check_limiter = RateLimiter(
    limit=10, window_seconds=15 * 60, message="Too many wrong passwords."
)

ALL_LIMITERS = (
    login_ip_limiter,
    login_failure_limiter,
    register_ip_limiter,
    password_check_limiter,
)
