"""UniConvert processing API.

Only operations that cannot run in a browser live here: LibreOffice
conversions, PDF layout analysis and permitted media downloads.
"""
from __future__ import annotations

import asyncio
import contextlib
import importlib.util
import logging
import re
import shutil
import subprocess
from contextlib import asynccontextmanager
from importlib.metadata import PackageNotFoundError, version

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .routers import convert, media as media_router
from .services import media
from .services.convert import soffice_binary

__version__ = "1.1.6"
log = logging.getLogger("uniconvert")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)


async def _janitor() -> None:
    """Deletes expired download jobs and orphaned temp folders every minute."""
    import time

    while True:
        await asyncio.sleep(60)
        try:
            removed = media.jobs.sweep()
            cutoff = time.time() - settings.job_ttl
            live = {str(j.workdir) for j in media.jobs.jobs.values() if j.workdir}
            for p in settings.tmp_root.glob("*"):
                if str(p) not in live and p.stat().st_mtime < cutoff:
                    shutil.rmtree(p, ignore_errors=True)
                    removed += 1
            if removed:
                log.info("janitor removed %d expired item(s)", removed)
        except Exception:  # noqa: BLE001
            log.exception("janitor failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Start clean: nothing from a previous run may survive a restart.
    shutil.rmtree(settings.tmp_root, ignore_errors=True)
    settings.tmp_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    app.state.binary_versions = await asyncio.to_thread(_binary_versions)
    task = asyncio.create_task(_janitor())
    yield
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
    shutil.rmtree(settings.tmp_root, ignore_errors=True)


app = FastAPI(
    title="UniConvert API",
    version=__version__,
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_origin_regex=settings.allowed_origin_regex,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["content-type", "range"],
    expose_headers=["content-disposition", "content-length", "content-range"],
    max_age=600,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    # Reject obviously oversized bodies before reading them.
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > (settings.max_upload_mb + 1) * 1024 * 1024:
        return JSONResponse({"detail": f"File is larger than the {settings.max_upload_mb} MB limit."}, status_code=413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    return JSONResponse({"detail": "Invalid request: " + "; ".join(e.get("msg", "") for e in exc.errors()[:3])}, status_code=422)


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    # Never leak stack traces, paths or file names to clients.
    log.exception("unhandled error: %s", type(exc).__name__)
    return JSONResponse({"detail": "An unexpected server error occurred."}, status_code=500)


def _has(module: str) -> bool:
    return importlib.util.find_spec(module) is not None


def _package_version(name: str) -> str | None:
    try:
        return version(name)
    except PackageNotFoundError:
        return None


def _binary_versions() -> dict[str, str | None]:
    versions = {}
    for name, path, flag in (
        ("deno", shutil.which("deno"), "--version"),
        ("ffmpeg", media._ffmpeg(), "-version"),
        ("ffprobe", shutil.which("ffprobe"), "-version"),
    ):
        versions[name] = None
        if not path:
            continue
        try:
            result = subprocess.run([path, flag], capture_output=True, timeout=3, check=True)
        except (OSError, subprocess.SubprocessError):
            continue
        match = re.match(rb"\S+ (?:version )?([0-9A-Za-z.+~:_-]{1,100})(?:\s|$)", result.stdout)
        if match:
            versions[name] = match[1].decode("ascii")
    return versions


@app.get("/api/health")
async def health(request: Request):
    ffmpeg = bool(settings.ffmpeg_location or shutil.which("ffmpeg"))
    return {
        "version": __version__,
        "engineVersions": {
            "ytdlp": _package_version("yt-dlp"), "ytdlpEjs": _package_version("yt-dlp-ejs"),
            **getattr(request.app.state, "binary_versions", {}),
        },
        "runtime": {"deno": shutil.which("deno") is not None},
        "engines": {
            "libreoffice": soffice_binary() is not None,
            "pdf2docx": _has("pdf2docx"),
            "pdfplumber": _has("pdfplumber"),
            "ytdlp": _has("yt_dlp"),
            "ffmpeg": ffmpeg,
            "ffprobe": shutil.which("ffprobe") is not None,
        },
        "limits": {"maxUploadMb": settings.max_upload_mb, "maxDownloadMb": settings.max_download_mb, "jobTtlSeconds": settings.job_ttl},
    }


@app.get("/")
async def root():
    return {"service": "UniConvert API", "health": "/api/health"}


app.include_router(convert.router)
app.include_router(media_router.router)
