"""Runtime configuration, read once from environment variables.

Every value has a safe default so the service runs with zero configuration.
"""
from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass, field
from pathlib import Path


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    return default if v is None else v.strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: str) -> list[str]:
    return [x.strip().rstrip("/") for x in os.environ.get(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    # CORS: exact origins allowed to call the API (your website).
    allowed_origins: list[str] = field(default_factory=lambda: _list("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:3100"))
    # Optional regex for preview deployments, e.g. ^https://uniconvert-[a-z0-9-]+\.vercel\.app$
    allowed_origin_regex: str | None = os.environ.get("ALLOWED_ORIGIN_REGEX") or None

    max_upload_mb: int = _int("MAX_UPLOAD_MB", 50)
    max_html_mb: int = _int("MAX_HTML_MB", 5)
    max_pdf_pages: int = _int("MAX_PDF_PAGES", 50)
    max_unzipped_mb: int = _int("MAX_UNZIPPED_MB", 300)
    convert_timeout: int = _int("CONVERT_TIMEOUT_SECONDS", 120)

    max_download_mb: int = _int("MAX_DOWNLOAD_MB", 500)
    max_video_height: int = _int("MAX_VIDEO_HEIGHT", 1080)
    max_media_duration: int = _int("MAX_MEDIA_DURATION_SECONDS", 3 * 3600)
    download_timeout: int = _int("DOWNLOAD_TIMEOUT_SECONDS", 900)
    job_ttl: int = _int("JOB_TTL_SECONDS", 900)

    max_concurrent_conversions: int = _int("MAX_CONCURRENT_CONVERSIONS", 2)
    max_concurrent_downloads: int = _int("MAX_CONCURRENT_DOWNLOADS", 2)
    max_jobs_per_ip: int = _int("MAX_JOBS_PER_IP", 2)

    rate_convert_per_min: int = _int("RATE_LIMIT_CONVERT_PER_MINUTE", 10)
    rate_media_per_min: int = _int("RATE_LIMIT_MEDIA_PER_MINUTE", 20)
    rate_poll_per_min: int = _int("RATE_LIMIT_POLL_PER_MINUTE", 240)

    # Only trust X-Forwarded-For when running behind a known reverse proxy.
    trust_proxy: bool = _bool("TRUST_PROXY_HEADERS", False)
    # Headers set by the trusted edge, checked in order (lower-case).
    client_ip_headers: list[str] = field(default_factory=lambda: [h.lower() for h in _list("CLIENT_IP_HEADERS", "cf-connecting-ip,true-client-ip,x-real-ip")])
    tmp_root: Path = Path(os.environ.get("UNICONVERT_TMP", Path(tempfile.gettempdir()) / "uniconvert"))
    ffmpeg_location: str | None = os.environ.get("FFMPEG_LOCATION") or None
    soffice_path: str | None = os.environ.get("SOFFICE_PATH") or None
    # Optional outbound proxy for media extraction (some hosts' IPs are blocked by platforms).
    media_proxy: str | None = os.environ.get("MEDIA_PROXY") or None


settings = Settings()
