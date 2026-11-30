"""In-memory sliding-window rate limiting keyed by client IP.

Suitable for a single instance (the free-tier deployment model). For
multiple replicas, put a shared limiter (e.g. at the proxy) in front.
"""
from __future__ import annotations

import ipaddress
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from ..config import settings


def client_ip(request: Request) -> str:
    if settings.trust_proxy:
        fwd = request.headers.get("x-forwarded-for", "")
        # The right-most entry was added by our trusted proxy.
        parts = [p.strip() for p in fwd.split(",") if p.strip()]
        if parts:
            candidate = parts[-1]
            try:
                ipaddress.ip_address(candidate)
                return candidate
            except ValueError:
                pass
    return request.client.host if request.client else "unknown"


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, bucket: str, key: str, limit: int, window: float = 60.0) -> None:
        now = time.monotonic()
        with self._lock:
            q = self._hits[(bucket, key)]
            while q and now - q[0] > window:
                q.popleft()
            if len(q) >= limit:
                retry = max(1, int(window - (now - q[0])))
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many requests. Please wait {retry} seconds and try again.",
                    headers={"Retry-After": str(retry)},
                )
            q.append(now)
            # Opportunistic cleanup so memory stays bounded.
            if len(self._hits) > 10_000:
                for k in [k for k, v in self._hits.items() if not v or now - v[-1] > window]:
                    del self._hits[k]

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()


def limit(bucket: str, per_minute: int):
    """FastAPI dependency factory."""

    def dep(request: Request) -> None:
        limiter.check(bucket, client_ip(request), per_minute)

    return dep
