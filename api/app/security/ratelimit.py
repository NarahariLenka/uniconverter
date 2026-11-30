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


def _valid_ip(value: str) -> str | None:
    value = value.strip()
    try:
        ipaddress.ip_address(value)
        return value
    except ValueError:
        return None


def client_ip(request: Request) -> str:
    """The real client IP.

    Behind a trusted edge (Render/Cloudflare, Fly, Nginx…) the edge sets a
    dedicated header that clients cannot forge past it; those are preferred.
    `X-Forwarded-For` is the fallback (right-most entry = added by our proxy).
    Headers are only trusted when TRUST_PROXY_HEADERS=true.
    """
    if settings.trust_proxy:
        for header in settings.client_ip_headers:
            ip = _valid_ip(request.headers.get(header, ""))
            if ip:
                return ip
        parts = [p for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if parts:
            ip = _valid_ip(parts[-1])
            if ip:
                return ip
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
