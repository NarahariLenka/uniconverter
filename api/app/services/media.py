"""Media inspection and download jobs (yt-dlp, Unlicense; FFmpeg for merging).

Security model
  * URLs are SSRF-validated before use; direct links are fetched by our own
    client, which re-validates every redirect hop.
  * yt-dlp runs with only the matched platform's extractors enabled, no
    cookies, no credentials, no cache, no playlists and size/duration caps.
  * DRM-protected formats are never selected.
  * Each job writes to its own temp directory, deleted after delivery,
    cancellation, failure or TTL expiry.
"""
from __future__ import annotations

import logging
import re
import shutil
import socket
import ssl
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urlsplit

import httpx

from ..config import settings
from ..security.files import new_workspace, sanitize_filename
from ..security.ssrf import UnsafeURLError, normalize_url, open_stream, validate_url
from .policy import Platform, decide, is_direct_media, match_platform

MB = 1024 * 1024
USER_AGENT = "Mozilla/5.0 (compatible; UniConvert/1.0; +https://github.com)"
log = logging.getLogger(__name__)


class MediaError(Exception):
    def __init__(
        self, message: str, status: int = 422, code: str | None = None, *,
        upstream_status: int | None = None, signal: str | None = None,
    ):
        super().__init__(message)
        self.status = status
        self.code = code or {
            400: "invalid-url", 403: "permission-restricted", 413: "too-large",
            429: "server-busy", 503: "server-busy", 504: "timeout",
        }.get(status, "unsupported-format")
        self.upstream_status = upstream_status
        self.signal = signal
        self.diagnostic_id = uuid.uuid4().hex

    def public(self) -> dict:
        return {"detail": str(self), "code": self.code, "diagnostic_id": self.diagnostic_id}


def _upstream_error(status: int) -> MediaError:
    response = {
        401: ("This source requires signing in. UniConvert can access public media.", 401, "authentication-required"),
        403: ("The source website refused access to this media from our server. Try another authorized source.", 502, "source-access-restricted"),
        404: ("The media could not be found at the source.", 404, "media-unavailable"),
        410: ("The media is no longer available at the source.", 404, "media-unavailable"),
        429: ("The source website is rate limiting our server. Try again later.", 503, "source-rate-limited"),
    }.get(status)
    if response is None:
        response = ("The source website could not serve this media. Try again shortly.", 502, "source-unavailable")
    return MediaError(*response, upstream_status=status)


def _failure_causes(exc: Exception):
    pending = [exc]
    seen = set()
    while pending:
        cause = pending.pop()
        if not isinstance(cause, BaseException) or id(cause) in seen:
            continue
        seen.add(id(cause))
        yield cause
        pending.extend((cause.__context__, cause.__cause__, getattr(cause, "cause", None)))
        exc_info = getattr(cause, "exc_info", None)
        if isinstance(exc_info, tuple) and len(exc_info) == 3:
            pending.append(exc_info[1])


def _log_failure(
    stage: str, platform: str, error: MediaError, exc: Exception | None = None, *, player_trace=(),
) -> None:
    causes = list(_failure_causes(exc)) if exc else []
    locations = {}
    for cause in causes:
        frames = []
        frame = cause.__traceback__
        while frame is not None:
            module = frame.tb_frame.f_globals.get("__name__", "")
            if module.startswith(("yt_dlp.extractor.", "yt_dlp.networking.", "app.security.")):
                frames.append(f"{module}.{frame.tb_frame.f_code.co_name}:{frame.tb_lineno}")
            frame = frame.tb_next
        for location in reversed(frames[-2:]):
            locations[location] = None
    types = ",".join(type(cause).__name__ for cause in causes) or "-"
    log.warning(
        "media diagnostic_id=%s stage=%s platform=%s code=%s status=%d upstream_status=%s signal=%s causes=%s locations=%s player_trace=%s",
        error.diagnostic_id, stage, platform, error.code, error.status, error.upstream_status,
        error.signal or "-", types, ",".join(list(locations)[:6]) or "-", ",".join(player_trace) or "-",
    )


# ------------------------------------------------------------------ yt-dlp


def _ydl_opts(platform: Platform, extra: dict | None = None) -> dict:
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "noplaylist": True,
        "playlist_items": "1",
        "allowed_extractors": list(platform.extractors),
        "cachedir": False,
        "cookiefile": None,
        "socket_timeout": 20,
        "retries": 2,
        "extractor_retries": 1,
        "geo_bypass": False,
        "http_headers": {"User-Agent": USER_AGENT} if platform.id in ("archive", "wikimedia") else {},
        "max_filesize": settings.max_download_mb * MB,
        "restrictfilenames": True,
        "windowsfilenames": True,
        "check_formats": False,
    }
    if settings.ffmpeg_location:
        opts["ffmpeg_location"] = settings.ffmpeg_location
    if extra:
        opts.update(extra)
    return opts


def _friendly_ydl_error(exc: Exception) -> MediaError:
    from yt_dlp.networking.exceptions import CertificateVerifyError, HTTPError, SSLError, TransportError
    from yt_dlp.utils import DownloadError, ExtractorError

    causes = list(_failure_causes(exc))
    low = re.sub(r"https?://\S+", "", str(exc), flags=re.IGNORECASE).lower()
    if isinstance(exc, (DownloadError, ExtractorError)):
        normalized = low.replace("’", "'")
        signal = None
        if "sign in to confirm you're not a bot" in normalized:
            signal = "bot-verification"
        elif "requiring a captcha challenge before playback" in normalized:
            signal = "playback-captcha"
        if signal:
            return MediaError(
                "The platform requires a human verification check for requests from our server.",
                502, "source-access-restricted", signal=signal,
            )
        if "has been rate-limited by youtube" in normalized:
            return MediaError(
                "YouTube is temporarily rate limiting this server's requests. Try again later.",
                503, "source-rate-limited", signal="youtube-playback-rate-limit",
            )
    for cause in causes:
        if isinstance(cause, HTTPError):
            return _upstream_error(cause.status)
    if any(isinstance(cause, (ssl.SSLError, SSLError, CertificateVerifyError)) for cause in causes):
        return MediaError("A secure connection to the media source could not be established.", 502, "source-tls")
    if any(isinstance(cause, socket.gaierror) for cause in causes):
        return MediaError("The media source hostname could not be resolved.", 502, "source-dns")
    if any(isinstance(cause, TimeoutError) for cause in causes) or "timed out" in low:
        return MediaError("The media site took too long to respond.", 504, "timeout")
    if not isinstance(exc, (DownloadError, ExtractorError, TransportError)):
        return MediaError("The processing server encountered an unexpected media error.", 500, "unexpected-backend-error")
    if "attempting impersonation" in low and "impersonate targets are available" in low:
        return MediaError("This source requires a browser connection that UniConvert's secure media fetcher does not support. Try another authorized source.", 502, "source-transport-unsupported")
    if any(token in low for token in ("sign in", "login required", "log in", "private video", "private account", "use --cookies")):
        return MediaError("This media requires signing in or is private. UniConvert can access public media.", 401, "authentication-required")
    if "drm" in low:
        return MediaError("This media is protected by DRM and cannot be downloaded.", 403)
    if any(token in low for token in ("unsupported url", "no suitable extractor", "no suitable infoextractor")):
        return MediaError("This link isn't a supported single video page. Paste the link to one video.", 400, "unsupported-site")
    if "no video formats found" in low:
        return MediaError("The extraction engine found no playable media formats at this link.", 422, "unsupported-format")
    if "requested format is not available" in low:
        return MediaError("None of this video's formats match the selected quality. Try another quality or audio only.")
    if "not available" in low or "removed" in low or "video unavailable" in low:
        return MediaError("The platform reports that this media is unavailable.", 404, "media-unavailable")
    if "larger than max-filesize" in low or "file is larger" in low:
        return MediaError(f"This media is larger than the {settings.max_download_mb} MB limit.", 413)
    if any(isinstance(cause, TransportError) for cause in causes):
        return MediaError("A network error interrupted the connection to the media source.", 502, "source-network")
    return MediaError("The extraction engine could not read this media page.", 502, "extraction-failed")


def inspect(url: str) -> dict:
    try:
        url = validate_url(url)
    except UnsafeURLError as exc:
        error = _direct_connection_error(exc)
        _log_failure("validate-url", "unknown", error, exc)
        raise error from exc
    platform = match_platform(url)
    if platform is None:
        if is_direct_media(url):
            return _inspect_direct(url)
        raise MediaError("This site isn't supported. Supported: " + ", ".join(p.name for p in _platforms()) + ", and direct links to media files.", 400, "unsupported-site")

    try:
        from ..security.extractor import GuardedYoutubeDL
    except ImportError as exc:
        error = MediaError("The media extraction engine is unavailable.", 503, "engine-unavailable")
        _log_failure("extractor-init", platform.id, error, exc)
        raise error from exc
    ydl = None
    try:
        with GuardedYoutubeDL(
            _ydl_opts(platform, {"skip_download": True, "extract_flat": False, "format": "b/bv/ba"}),
            trace_player=platform.id == "youtube",
        ) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as exc:  # noqa: BLE001 - yt-dlp raises many types
        error = _friendly_ydl_error(exc)
        trace = getattr(ydl, "player_diagnostics", None)
        _log_failure("extractor-inspect", platform.id, error, exc, player_trace=trace.events if trace else ())
        raise error from exc
    if not info:
        raise MediaError("No media was found at this link.", 404, "media-unavailable")
    if info.get("_type") in ("playlist", "multi_video") or info.get("entries"):
        raise MediaError("Playlists and multi-video posts aren't supported. Paste the link to a single video.")

    extracted_formats = info.get("formats") or ([info] if info.get("url") else [])
    formats = [f for f in extracted_formats if not f.get("has_drm")]
    if extracted_formats and not formats:
        raise MediaError("This media is protected by DRM and cannot be downloaded.", 403)
    heights = sorted(
        {int(f["height"]) for f in formats if f.get("vcodec") not in (None, "none") and f.get("height") and int(f["height"]) <= settings.max_video_height},
        reverse=True,
    )
    has_audio = any(f.get("acodec") not in (None, "none") for f in formats)
    duration = info.get("duration")
    thumb = info.get("thumbnail")
    return {
        "platform": {"id": platform.id, "name": platform.name},
        "policy": decide(platform, info),
        "info": {
            "title": str(info.get("title") or "Untitled")[:300],
            "duration": float(duration) if isinstance(duration, (int, float)) else None,
            "thumbnail": thumb if isinstance(thumb, str) and thumb.startswith("https://") else None,
            "uploader": (str(info.get("uploader") or info.get("channel") or "") or None),
            "license": (str(info.get("license")) if info.get("license") else None),
            "webpage_url": info.get("webpage_url") or url,
            "is_live": bool(info.get("is_live")),
        },
        "formats": {"heights": heights[:6], "audio": has_audio, "direct": None},
    }


def _platforms():
    from .policy import PLATFORMS

    return PLATFORMS


def _format_selector(kind: str, requested_height: int | None) -> str:
    height = min(requested_height or settings.max_video_height, settings.max_video_height)
    if kind == "audio":
        # Some extractors leave vcodec unset on an explicitly audio-only MP3.
        return f"bestaudio/b*[ext=mp3][acodec=mp3][height=0]/b[height<={min(height, 480)}]"
    # yt-dlp probes separate HLS inputs before invoking its restricted merger.
    # Use native HLS only for combined downloads to keep all fetching guarded.
    video = f"bv[height<={height}][protocol!^=m3u8]"
    audio = "ba[protocol!^=m3u8]"
    combined = f"b[height<={height}]"
    return f"{video}[ext=mp4]+{audio}[ext=m4a]/{combined}[ext=mp4]/{video}+{audio}/{combined}/{video}[ext=mp4]/{video}"


def _direct_media_type(content_type: str) -> bool:
    return not content_type or content_type.startswith(("video/", "audio/")) or content_type in (
        "application/octet-stream", "binary/octet-stream",
    )


def _direct_connection_error(exc: Exception) -> MediaError:
    causes = list(_failure_causes(exc))
    if any(isinstance(cause, socket.gaierror) for cause in causes):
        return MediaError("The media source hostname could not be resolved.", 502, "source-dns")
    if isinstance(exc, UnsafeURLError):
        return MediaError(str(exc), 400)
    if any(isinstance(cause, ssl.SSLError) for cause in causes):
        return MediaError("A secure connection to the media source could not be established.", 502, "source-tls")
    if isinstance(exc, httpx.TimeoutException):
        return MediaError("The media source took too long to respond.", 504, "timeout")
    return MediaError("A network error interrupted the connection to the media source.", 502, "source-network")


def _inspect_direct(url: str) -> dict:
    stage = "direct-head"
    try:
        with httpx.Client(timeout=15, trust_env=False, headers={"User-Agent": USER_AGENT}) as client:
            resp = open_stream(client, url, "HEAD")
            if resp.status_code in (403, 405, 501):
                # Some file hosts authorize GET only, including method-bound signed URLs.
                resp.close()
                stage = "direct-range-probe"
                resp = open_stream(client, url, "GET", probe_range=True)
            try:
                if resp.status_code >= 400:
                    raise _upstream_error(resp.status_code)
                ctype = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
                if resp.status_code == 206:
                    content_range = re.fullmatch(r"bytes 0-0/([1-9][0-9]*|\*)", resp.headers.get("content-range", ""))
                    if not content_range:
                        raise MediaError("The source returned invalid media range information.", 502, "source-unavailable")
                    total = content_range[1]
                else:
                    total = resp.headers.get("content-length", "")
                size = int(total) if total.isascii() and total.isdecimal() else None
            finally:
                resp.close()
    except MediaError as exc:
        _log_failure(stage, "direct", exc)
        raise
    except (UnsafeURLError, httpx.HTTPError) as exc:
        error = _direct_connection_error(exc)
        _log_failure(stage, "direct", error, exc)
        raise error from exc
    if not _direct_media_type(ctype):
        raise MediaError("This link doesn't point to an audio or video file.")
    if size and size > settings.max_download_mb * MB:
        raise MediaError(f"This file is larger than the {settings.max_download_mb} MB limit.", 413)
    name = sanitize_filename(unquote(urlsplit(url).path.rsplit("/", 1)[-1]), "media")
    return {
        "platform": {"id": "direct", "name": "Direct media link"},
        "policy": decide(None, None),
        "info": {"title": name, "duration": None, "thumbnail": None, "uploader": urlsplit(url).hostname, "license": None, "webpage_url": url, "is_live": False},
        "formats": {"heights": [], "audio": _ffmpeg() is not None, "direct": {"content_type": ctype or None, "size": size}},
    }


# -------------------------------------------------------------------- jobs


@dataclass
class Job:
    id: str
    owner: str
    url: str
    kind: str  # video | audio
    height: int | None
    attest: bool = False
    max_bytes: int | None = None
    audio_bitrate: int = 192
    status: str = "queued"  # queued | downloading | processing | ready | error | cancelled
    progress: float | None = 0.0
    downloaded_bytes: int = 0
    total_bytes: int | None = None
    speed: float | None = None
    eta: float | None = None
    error: str | None = None
    error_code: str | None = None
    filename: str | None = None
    path: Path | None = None
    workdir: Path | None = None
    created: float = field(default_factory=time.time)
    cancel: threading.Event = field(default_factory=threading.Event)

    @property
    def byte_limit(self) -> int:
        server_limit = settings.max_download_mb * MB
        return min(server_limit, self.max_bytes) if self.max_bytes is not None else server_limit

    def public(self) -> dict:
        path = self.path
        try:
            size = path.stat().st_size if path else None
        except FileNotFoundError:
            size = None
        return {
            "id": self.id,
            "status": self.status,
            "progress": self.progress,
            "downloaded_bytes": self.downloaded_bytes,
            "total_bytes": self.total_bytes,
            "speed": self.speed,
            "eta": self.eta,
            "error": self.error,
            "error_code": self.error_code,
            "filename": self.filename,
            "size": size,
            "range_download": True,
        }


class Cancelled(Exception):
    pass


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, Job] = {}
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(settings.max_concurrent_downloads)

    def create(
        self, owner: str, url: str, kind: str, height: int | None, attest: bool = False,
        max_bytes: int | None = None, *, audio_bitrate: int = 192,
    ) -> Job:
        url = normalize_url(url)
        with self.lock:
            active = [j for j in self.jobs.values() if j.status in ("queued", "downloading", "processing")]
            if sum(j.owner == owner for j in active) >= settings.max_jobs_per_ip:
                raise MediaError("You already have downloads in progress. Wait for them to finish or cancel one.", 429)
            if len(active) >= settings.max_concurrent_downloads + 4 or sum(
                job.status in ("queued", "downloading", "processing", "ready") for job in self.jobs.values()
            ) >= settings.max_concurrent_downloads + 5:
                raise MediaError("The media server is busy. Please try again shortly.", 503)
            job = Job(id=uuid.uuid4().hex, owner=owner, url=url, kind=kind, height=height,
                      attest=attest, max_bytes=max_bytes, audio_bitrate=audio_bitrate)
            self.jobs[job.id] = job
        threading.Thread(target=self._run, args=(job,), daemon=True, name=f"media-{job.id[:8]}").start()
        return job

    def get(self, job_id: str) -> Job | None:
        with self.lock:
            return self.jobs.get(job_id)

    def cancel(self, job_id: str) -> None:
        job = self.get(job_id)
        if job:
            job.cancel.set()
            if job.status in ("ready", "error"):
                self.remove(job_id)

    def remove(self, job_id: str) -> None:
        with self.lock:
            job = self.jobs.pop(job_id, None)
        if job and job.workdir:
            shutil.rmtree(job.workdir, ignore_errors=True)

    def sweep(self) -> int:
        """Deletes expired jobs and their files. Returns the number removed."""
        now = time.time()
        with self.lock:
            expired = [j.id for j in self.jobs.values() if now - j.created > settings.job_ttl]
        for jid in expired:
            self.cancel(jid)
        return len(expired)

    # ---------------------------------------------------------- worker

    def _run(self, job: Job) -> None:
        acquired = False
        platform = match_platform(job.url)
        try:
            while not acquired:
                if job.cancel.is_set():
                    raise Cancelled()
                acquired = self.slots.acquire(timeout=1)
            job.workdir = new_workspace("media")
            job.status = "downloading"
            deadline = time.time() + settings.download_timeout
            if platform is None:
                self._download_direct(job, deadline)
            else:
                self._download_ydl(job, platform, deadline)
            if job.cancel.is_set():
                raise Cancelled()
            if job.path and job.path.stat().st_size > job.byte_limit:
                raise MediaError("The output exceeds the media size limit.", 413)
            job.status = "ready"
            job.progress = 1.0
        except Cancelled:
            job.status = "cancelled"
            self.remove(job.id)
        except MediaError as exc:
            _log_failure("download", platform.id if platform else "direct", exc)
            job.status, job.error, job.error_code = "error", str(exc), exc.code
            self._clean_files(job)
        except Exception as exc:  # noqa: BLE001
            err = _friendly_ydl_error(exc)
            _log_failure("download", platform.id if platform else "direct", err, exc)
            job.status, job.error, job.error_code = "error", str(err), err.code
            self._clean_files(job)
        finally:
            if acquired:
                self.slots.release()

    @staticmethod
    def _clean_files(job: Job) -> None:
        if job.workdir:
            shutil.rmtree(job.workdir, ignore_errors=True)
            job.workdir = None
        job.path = None

    def _download_ydl(self, job: Job, platform: Platform, deadline: float) -> None:
        import yt_dlp
        from ..security.extractor import GuardedYoutubeDL

        try:
            validate_url(job.url)
        except UnsafeURLError as exc:
            raise MediaError(str(exc), 400) from exc

        def match_filter(info: dict, *, incomplete: bool = False) -> str | None:
            reason = _match_filter(info, incomplete=incomplete)
            if reason or incomplete:
                return reason
            policy = decide(platform, info)
            if policy["status"] == "blocked" or (policy["status"] == "attestation" and not job.attest):
                raise MediaError(policy["reason"], 403, policy.get("code"))
            return None

        def hook(d: dict) -> None:
            if job.cancel.is_set() or time.time() > deadline:
                if time.time() > deadline:
                    job.error = "The download took too long and was stopped."
                raise yt_dlp.utils.DownloadCancelled()
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                job.downloaded_bytes = int(d.get("downloaded_bytes") or 0)
                if job.downloaded_bytes > job.byte_limit:
                    raise MediaError("The selected media exceeds the download size limit.", 413)
                job.total_bytes = int(total) if total else None
                job.progress = (job.downloaded_bytes / total) if total else None
                job.speed = d.get("speed")
                job.eta = d.get("eta")
            elif d.get("status") == "finished":
                job.status = "processing"
                job.progress = None

        def pp_hook(d: dict) -> None:
            if job.cancel.is_set():
                raise yt_dlp.utils.DownloadCancelled()
            if d.get("status") == "started":
                job.status = "processing"
                job.progress = None

        opts = _ydl_opts(
            platform,
            {
                "format": _format_selector(job.kind, job.height),
                "max_filesize": job.byte_limit,
                "outtmpl": {"default": str(job.workdir / "media.%(ext)s")},
                "paths": {"home": str(job.workdir), "temp": str(job.workdir)},
                "progress_hooks": [hook],
                "postprocessor_hooks": [pp_hook],
                "match_filter": match_filter,
                "merge_output_format": "mp4" if job.kind == "video" else None,
            },
        )
        try:
            with GuardedYoutubeDL(opts) as ydl:
                info = ydl.extract_info(job.url, download=True)
        except yt_dlp.utils.DownloadCancelled as exc:
            if job.error:
                raise MediaError(job.error, 504) from exc
            raise Cancelled() from exc
        produced = [p for p in job.workdir.iterdir() if p.is_file() and p.name.startswith("media.") and not p.name.endswith((".part", ".ytdl"))]
        if not produced:
            # yt-dlp silently skips files above max_filesize.
            raise MediaError(
                "No file was downloaded. The selected version may exceed the size limit. Try a lower quality.",
                413,
            )
        if len(produced) != 1:
            raise MediaError("The video and audio streams could not be merged.")
        path = produced[0]
        if path.stat().st_size > job.byte_limit:
            raise MediaError("The selected media exceeds the download size limit.", 413)
        job.status, job.progress = "processing", None
        path = _postprocess(path, job.kind, job.cancel, deadline, audio_bitrate=job.audio_bitrate)
        title = sanitize_filename(str((info or {}).get("title") or "video"), "video")[:120]
        job.path = path
        job.filename = f"{title}{path.suffix}"

    def _download_direct(self, job: Job, deadline: float) -> None:
        limit = job.byte_limit
        try:
            with httpx.Client(timeout=httpx.Timeout(30, read=60), trust_env=False, headers={"User-Agent": USER_AGENT}) as client:
                resp = open_stream(client, job.url, "GET")
                try:
                    if resp.status_code >= 400:
                        raise _upstream_error(resp.status_code)
                    ctype = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
                    if not _direct_media_type(ctype):
                        raise MediaError("This link doesn't point to an audio or video file.")
                    total = int(resp.headers["content-length"]) if resp.headers.get("content-length", "").isdigit() else None
                    if total and total > limit:
                        raise MediaError("This file exceeds the download size limit.", 413)
                    job.total_bytes = total
                    name = sanitize_filename(unquote(urlsplit(str(resp.url)).path.rsplit("/", 1)[-1]), "media")
                    ext = Path(name).suffix.lower() if Path(name).suffix.lower() in (".mp4", ".m4v", ".webm", ".mov", ".mkv", ".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".ogv", ".flac", ".opus") else ".bin"
                    dest = job.workdir / f"media{ext}"
                    start = time.time()
                    with dest.open("wb") as fh:
                        for chunk in resp.iter_bytes(256 * 1024):
                            if job.cancel.is_set():
                                raise Cancelled()
                            if time.time() > deadline:
                                raise MediaError("The download took too long and was stopped.", 504)
                            fh.write(chunk)
                            job.downloaded_bytes += len(chunk)
                            if job.downloaded_bytes > limit:
                                raise MediaError("This file exceeds the download size limit.", 413)
                            job.progress = job.downloaded_bytes / total if total else None
                            elapsed = max(time.time() - start, 0.001)
                            job.speed = job.downloaded_bytes / elapsed
                finally:
                    resp.close()
        except (UnsafeURLError, httpx.HTTPError) as exc:
            raise _direct_connection_error(exc) from exc
        _verify_media_file(dest)
        if job.kind == "audio":
            job.status, job.progress = "processing", None
            job.path = _postprocess(dest, "audio", job.cancel, deadline, audio_bitrate=job.audio_bitrate)
            job.filename = f"{Path(name).stem}.mp3"
            return
        job.path = dest
        job.filename = name if Path(name).suffix else f"{name}{ext}"


def _ffmpeg() -> str | None:
    if settings.ffmpeg_location:
        loc = Path(settings.ffmpeg_location)
        if loc.is_file():
            return str(loc)
        for name in ("ffmpeg", "ffmpeg.exe"):
            if (loc / name).exists():
                return str(loc / name)
    return shutil.which("ffmpeg")


def _postprocess(src: Path, kind: str, cancel: threading.Event, deadline: float, *, audio_bitrate: int = 192) -> Path:
    """Audio -> MP3; video -> MP4 (stream copy, no re-encode). Uses the sandboxed runner."""
    from .sandbox import ConversionError, run

    ff = _ffmpeg()
    if not ff:
        raise MediaError("FFmpeg is unavailable on the processing server.", 503)
    if cancel.is_set():
        raise Cancelled()
    remaining = int(deadline - time.time())
    if remaining <= 0:
        raise MediaError("The download took too long and was stopped.", 504)
    if kind == "audio":
        dst = src.with_name("output.mp3")
        args = [ff, "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file", "-i", str(src), "-vn", "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", f"{audio_bitrate}k", "-y", str(dst)]
    else:
        dst = src.with_name("output.mp4")
        args = [ff, "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file", "-i", str(src), "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", "-movflags", "+faststart", "-f", "mp4", "-y", str(dst)]
    try:
        result = run(args, cwd=src.parent, timeout=min(remaining, 900), mem_mb=1024, fsize_mb=settings.max_download_mb, cancel=cancel)
    except ConversionError as exc:
        if cancel.is_set():
            raise Cancelled() from exc
        raise MediaError(str(exc), exc.status) from exc
    if result.returncode != 0 or not dst.exists() or dst.stat().st_size == 0:
        dst.unlink(missing_ok=True)
        if kind == "audio":
            raise MediaError("This media has no audio track that could be extracted.")
        raise MediaError("FFmpeg could not package this video as MP4. Try another quality.")
    if dst.stat().st_size > settings.max_download_mb * MB:
        raise MediaError(f"The output exceeds the {settings.max_download_mb} MB limit.", 413)
    src.unlink(missing_ok=True)
    return dst


def _match_filter(info: dict, *, incomplete: bool = False) -> str | None:
    """Rejects live streams and over-long media before downloading."""
    if info.get("is_live"):
        return "Live streams cannot be downloaded."
    duration = info.get("duration")
    if isinstance(duration, (int, float)) and duration > settings.max_media_duration:
        return "This media is longer than the server allows."
    return None


def _verify_media_file(path: Path) -> None:
    """Very small sniff to make sure a 'direct media' link really was media."""
    with path.open("rb") as fh:
        head = fh.read(16)
    signatures = (b"ID3", b"OggS", b"fLaC", b"\x1a\x45\xdf\xa3")
    riff_media = head.startswith(b"RIFF") and head[8:12] in (b"WAVE", b"AVI ")
    if riff_media or head[4:8] == b"ftyp" or head.startswith(signatures) or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return
    path.unlink(missing_ok=True)
    raise MediaError("The downloaded file is not a recognised audio or video format.")


jobs = JobManager()
