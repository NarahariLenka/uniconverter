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

import shutil
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urlsplit

import httpx

from ..config import settings
from ..security.files import new_workspace, sanitize_filename
from ..security.ssrf import UnsafeURLError, open_stream, validate_url
from .policy import Platform, decide, is_direct_media, match_platform

MB = 1024 * 1024
USER_AGENT = "Mozilla/5.0 (compatible; UniConvert/1.0; +https://github.com)"


class MediaError(Exception):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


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
    if settings.media_proxy:
        opts["proxy"] = settings.media_proxy
    if extra:
        opts.update(extra)
    return opts


def _friendly_ydl_error(exc: Exception) -> MediaError:
    msg = str(exc)
    low = msg.lower()
    if "sign in" in low or "login" in low or "log in" in low or "private" in low or "cookies" in low:
        return MediaError("This content requires signing in or is private. UniConvert only accesses public content and never uses accounts.")
    if "drm" in low:
        return MediaError("This media is protected by DRM and cannot be downloaded.")
    if "unsupported url" in low or "no suitable extractor" in low:
        return MediaError("This link isn't a supported single video page. Paste the link to one video (not a profile, search or playlist).")
    if "certificate" in low or "ssl" in low:
        return MediaError("A secure connection to the site could not be established. Please try again.", 502)
    if "requested format is not available" in low:
        return MediaError("None of this video's formats match the selected quality. Try another quality or audio only.")
    if "not available" in low or "removed" in low or "404" in low:
        return MediaError("This video is unavailable — it may have been removed, made private or be blocked in the server's region.")
    if "rate" in low and "limit" in low or "429" in low or "bot" in low:
        return MediaError("The platform is temporarily refusing requests from our server (rate limiting / bot protection). Try again later.", 503)
    if "larger than max-filesize" in low or "file is larger" in low:
        return MediaError(f"This media is larger than the {settings.max_download_mb} MB limit.", 413)
    return MediaError("The media information could not be retrieved from this link. The site may have changed or blocked the request.")


def inspect(url: str) -> dict:
    try:
        url = validate_url(url)
    except UnsafeURLError as exc:
        raise MediaError(str(exc), 400) from exc
    platform = match_platform(url)
    if platform is None:
        if is_direct_media(url):
            return _inspect_direct(url)
        raise MediaError("This site isn't supported. Supported: " + ", ".join(p.name for p in _platforms()) + ", and direct links to media files.", 400)

    import yt_dlp

    try:
        with yt_dlp.YoutubeDL(_ydl_opts(platform, {"skip_download": True, "extract_flat": False})) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as exc:  # noqa: BLE001 - yt-dlp raises many types
        raise _friendly_ydl_error(exc) from exc
    if not info:
        raise MediaError("No media was found at this link.")
    if info.get("_type") in ("playlist", "multi_video") or info.get("entries"):
        raise MediaError("Playlists and multi-video posts aren't supported. Paste the link to a single video.")

    formats = [f for f in (info.get("formats") or []) if not f.get("has_drm")]
    if info.get("formats") and not formats:
        raise MediaError("This media is protected by DRM and cannot be downloaded.")
    heights = sorted(
        {int(f["height"]) for f in formats if f.get("vcodec") not in (None, "none") and f.get("height") and int(f["height"]) <= settings.max_video_height},
        reverse=True,
    )
    has_audio = any(f.get("acodec") not in (None, "none") for f in formats) or not formats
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


def _inspect_direct(url: str) -> dict:
    try:
        with httpx.Client(timeout=15, headers={"User-Agent": USER_AGENT}) as client:
            resp = open_stream(client, url, "GET")
            try:
                if resp.status_code >= 400:
                    raise MediaError(f"The server hosting this file responded with an error ({resp.status_code}).")
                ctype = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
                size = int(resp.headers["content-length"]) if resp.headers.get("content-length", "").isdigit() else None
            finally:
                resp.close()
    except UnsafeURLError as exc:
        raise MediaError(str(exc), 400) from exc
    except httpx.HTTPError as exc:
        raise MediaError("The file could not be reached.") from exc
    if ctype and not (ctype.startswith(("video/", "audio/")) or ctype in ("application/octet-stream", "binary/octet-stream")):
        raise MediaError("This link doesn't point to an audio or video file.")
    if size and size > settings.max_download_mb * MB:
        raise MediaError(f"This file is larger than the {settings.max_download_mb} MB limit.", 413)
    name = sanitize_filename(unquote(urlsplit(url).path.rsplit("/", 1)[-1]), "media")
    return {
        "platform": {"id": "direct", "name": "Direct media link"},
        "policy": decide(None, None),
        "info": {"title": name, "duration": None, "thumbnail": None, "uploader": urlsplit(url).hostname, "license": None, "webpage_url": url, "is_live": False},
        "formats": {"heights": [], "audio": False, "direct": {"content_type": ctype or None, "size": size}},
    }


# -------------------------------------------------------------------- jobs


@dataclass
class Job:
    id: str
    owner: str
    url: str
    kind: str  # video | audio
    height: int | None
    status: str = "queued"  # queued | downloading | processing | ready | error | cancelled
    progress: float | None = 0.0
    downloaded_bytes: int = 0
    total_bytes: int | None = None
    speed: float | None = None
    eta: float | None = None
    error: str | None = None
    filename: str | None = None
    path: Path | None = None
    workdir: Path | None = None
    created: float = field(default_factory=time.time)
    cancel: threading.Event = field(default_factory=threading.Event)
    delivered: bool = False

    def public(self) -> dict:
        size = self.path.stat().st_size if self.path and self.path.exists() else None
        return {
            "id": self.id,
            "status": self.status,
            "progress": self.progress,
            "downloaded_bytes": self.downloaded_bytes,
            "total_bytes": self.total_bytes,
            "speed": self.speed,
            "eta": self.eta,
            "error": self.error,
            "filename": self.filename,
            "size": size,
        }


class Cancelled(Exception):
    pass


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, Job] = {}
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(settings.max_concurrent_downloads)

    def create(self, owner: str, url: str, kind: str, height: int | None) -> Job:
        with self.lock:
            active = sum(1 for j in self.jobs.values() if j.owner == owner and j.status in ("queued", "downloading", "processing"))
            if active >= settings.max_jobs_per_ip:
                raise MediaError("You already have downloads in progress. Wait for them to finish or cancel one.", 429)
            job = Job(id=uuid.uuid4().hex, owner=owner, url=url, kind=kind, height=height)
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
        expired = [j.id for j in list(self.jobs.values()) if now - j.created > settings.job_ttl]
        for jid in expired:
            job = self.get(jid)
            if job:
                job.cancel.set()
            self.remove(jid)
        return len(expired)

    # ---------------------------------------------------------- worker

    def _run(self, job: Job) -> None:
        acquired = False
        try:
            while not acquired:
                if job.cancel.is_set():
                    raise Cancelled()
                acquired = self.slots.acquire(timeout=1)
            job.workdir = new_workspace("media")
            job.status = "downloading"
            deadline = time.time() + settings.download_timeout
            platform = match_platform(job.url)
            if platform is None:
                self._download_direct(job, deadline)
            else:
                self._download_ydl(job, platform, deadline)
            if job.cancel.is_set():
                raise Cancelled()
            job.status = "ready"
            job.progress = 1.0
        except Cancelled:
            job.status = "cancelled"
            self.remove(job.id)
        except MediaError as exc:
            job.status, job.error = "error", str(exc)
            self._clean_files(job)
        except Exception as exc:  # noqa: BLE001
            err = _friendly_ydl_error(exc)
            job.status, job.error = "error", str(err)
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

        def hook(d: dict) -> None:
            if job.cancel.is_set() or time.time() > deadline:
                if time.time() > deadline:
                    job.error = "The download took too long and was stopped."
                raise yt_dlp.utils.DownloadCancelled()
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                job.downloaded_bytes = int(d.get("downloaded_bytes") or 0)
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

        h = job.height or settings.max_video_height
        if job.kind == "audio":
            # Prefer an audio-only stream; otherwise the smallest reasonable rendition
            # (the audio is extracted from it afterwards).
            fmt = "bestaudio/b[height<=?360]/b[height<=?480]/worst"
            post = []
            extra = {}
        else:
            # "<=?" also accepts formats with unknown height. DRM formats are
            # never downloaded: yt-dlp refuses them and inspect() rejects DRM-only media.
            fmt = f"bv*[height<=?{h}][ext=mp4]+ba[ext=m4a]/bv*[height<=?{h}]+ba/b[height<=?{h}]/b"
            post = []
            extra = {"merge_output_format": "mp4", "remux_video": "mp4"}
        opts = _ydl_opts(
            platform,
            {
                "format": fmt,
                "outtmpl": {"default": str(job.workdir / "media.%(ext)s")},
                "paths": {"home": str(job.workdir), "temp": str(job.workdir)},
                "progress_hooks": [hook],
                "postprocessor_hooks": [pp_hook],
                "postprocessors": post,
                "match_filter": _match_filter,
                **extra,
            },
        )
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(job.url, download=True)
        except yt_dlp.utils.DownloadCancelled as exc:
            if job.error:
                raise MediaError(job.error, 504) from exc
            raise Cancelled() from exc
        policy = decide(platform, info)
        if policy["status"] == "blocked":  # re-checked on the actual item, not trusted from the client
            raise MediaError(policy["reason"], 403)
        produced = [p for p in job.workdir.iterdir() if p.is_file() and p.name.startswith("media.") and not p.name.endswith((".part", ".ytdl"))]
        if not produced:
            # yt-dlp silently skips files above max_filesize.
            raise MediaError(
                f"No file was downloaded. The selected version is probably larger than the {settings.max_download_mb} MB limit — try a lower quality.",
                413,
            )
        path = max(produced, key=lambda p: p.stat().st_size)
        job.status, job.progress = "processing", None
        path = _postprocess(path, job.kind, job.cancel, deadline)
        title = sanitize_filename(str((info or {}).get("title") or "video"), "video")[:120]
        job.path = path
        job.filename = f"{title}{path.suffix}"

    def _download_direct(self, job: Job, deadline: float) -> None:
        limit = settings.max_download_mb * MB
        try:
            with httpx.Client(timeout=httpx.Timeout(30, read=60), headers={"User-Agent": USER_AGENT}) as client:
                resp = open_stream(client, job.url, "GET")
                try:
                    if resp.status_code >= 400:
                        raise MediaError(f"The file server responded with an error ({resp.status_code}).")
                    total = int(resp.headers["content-length"]) if resp.headers.get("content-length", "").isdigit() else None
                    if total and total > limit:
                        raise MediaError(f"This file is larger than the {settings.max_download_mb} MB limit.", 413)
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
                                raise MediaError(f"This file is larger than the {settings.max_download_mb} MB limit.", 413)
                            job.progress = job.downloaded_bytes / total if total else None
                            elapsed = max(time.time() - start, 0.001)
                            job.speed = job.downloaded_bytes / elapsed
                finally:
                    resp.close()
        except UnsafeURLError as exc:
            raise MediaError(str(exc), 400) from exc
        except httpx.HTTPError as exc:
            raise MediaError("The download was interrupted by a network error.") from exc
        _verify_media_file(dest)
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


def _postprocess(src: Path, kind: str, cancel: threading.Event, deadline: float) -> Path:
    """Audio -> MP3; video -> MP4 (stream copy, no re-encode). Uses the sandboxed runner."""
    from .sandbox import ConversionError, run

    if kind == "video" and src.suffix.lower() == ".mp4":
        return src
    ff = _ffmpeg()
    if not ff:
        if kind == "audio":
            raise MediaError("Audio extraction needs FFmpeg, which is not installed on this server.", 503)
        return src  # keep the original container
    if cancel.is_set():
        raise Cancelled()
    remaining = max(30, int(deadline - time.time()))
    if kind == "audio":
        dst = src.with_name("output.mp3")
        args = [ff, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(src), "-vn", "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", "192k", "-y", str(dst)]
    else:
        dst = src.with_name("output.mp4")
        args = [ff, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(src), "-map", "0:v:0?", "-map", "0:a:0?", "-c", "copy", "-movflags", "+faststart", "-y", str(dst)]
    try:
        result = run(args, cwd=src.parent, timeout=min(remaining, 900), mem_mb=2048, fsize_mb=settings.max_download_mb + 50)
    except ConversionError as exc:
        raise MediaError(str(exc), exc.status) from exc
    if result.returncode != 0 or not dst.exists() or dst.stat().st_size == 0:
        dst.unlink(missing_ok=True)
        if kind == "audio":
            raise MediaError("This media has no audio track that could be extracted.")
        return src  # codecs can't be stored in MP4 without re-encoding: deliver the original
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
    signatures = (b"ID3", b"RIFF", b"OggS", b"fLaC", b"\x1a\x45\xdf\xa3")
    if head[4:8] == b"ftyp" or head.startswith(signatures) or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return
    path.unlink(missing_ok=True)
    raise MediaError("The downloaded file is not a recognised audio or video format.")


jobs = JobManager()
