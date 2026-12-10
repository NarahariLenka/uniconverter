"""Restrict yt-dlp to validated HTTP(S) connections and local FFmpeg inputs."""

from __future__ import annotations

import socket
import urllib.error
import urllib.request
from collections import deque
from urllib.parse import urlsplit

from yt_dlp import YoutubeDL
from yt_dlp.networking import _urllib as networking
from yt_dlp.networking.exceptions import HTTPError, RequestError
from yt_dlp.utils import DownloadError

from .ssrf import UnsafeURLError, normalize_url, resolve_public

LOCAL_FFMPEG_INPUT = ["-protocol_whitelist", "file,pipe"]
NATIVE_PROTOCOLS = frozenset({"http", "https", "http_dash_segments", "http_dash_segments_generator", "m3u8", "m3u8_native"})


class _QuietLogger:
    def debug(self, message):
        pass

    warning = error = debug


class _PlayerDiagnostics(_QuietLogger):
    """Retain fixed operation and outcome labels for one YouTube inspection."""

    def __init__(self):
        self.events = deque(maxlen=20)

    def warning(self, message):
        text = str(message).lower()
        if "failed to parse json" in text:
            self.events.append("json-parse-failed")
        elif "incomplete data received" in text:
            self.events.append("incomplete-api-data")

    @staticmethod
    def operation(request):
        try:
            url = urlsplit(request if isinstance(request, str) else getattr(request, "url", ""))
        except ValueError:
            return None
        if url.hostname not in {"www.youtube.com", "m.youtube.com", "music.youtube.com", "youtubei.googleapis.com"}:
            return None
        if url.path == "/watch":
            return "watch"
        if url.path in {"/youtubei/v1/player", "/youtubei/v1/next"}:
            return url.path.rsplit("/", 1)[-1]
        if url.path.startswith("/s/player/"):
            return "player-js"
        return None


def _connect(address, timeout, source_address=None):
    host, port = address
    try:
        addresses = resolve_public(host)
    except UnsafeURLError as exc:
        raise OSError(str(exc)) from exc
    for index, ip in enumerate(addresses):
        try:
            return socket.create_connection((ip, port), timeout, source_address)
        except OSError:
            if index == len(addresses) - 1:
                raise


class _HTTPHandler(networking.HTTPHandler):
    def do_open(self, connection_factory, request, **kwargs):
        try:
            normalize_url(request.full_url)
        except UnsafeURLError as exc:
            raise urllib.error.URLError(str(exc)) from exc

        def pinned_factory(*args, **options):
            connection = connection_factory(*args, **options)
            connection._create_connection = _connect
            return connection

        return super().do_open(pinned_factory, request, **kwargs)


class _GuardedRH(networking.UrllibRH):
    _SUPPORTED_URL_SCHEMES = ("http", "https")

    def _create_instance(self, proxies, cookiejar, legacy_ssl_support=None):
        opener = urllib.request.OpenerDirector()
        opener.addheaders = []
        for handler in (
            _HTTPHandler(context=self._make_sslcontext(legacy_ssl_support=legacy_ssl_support), source_address=None),
            networking.HTTPCookieProcessor(cookiejar),
            networking.UnknownHandler(),
            networking.HTTPDefaultErrorHandler(),
            networking.HTTPErrorProcessor(),
            networking.RedirectHandler(),
        ):
            opener.add_handler(handler)
        return opener


class GuardedYoutubeDL(YoutubeDL):
    def __init__(self, params, *, trace_player=False):
        self.player_diagnostics = _PlayerDiagnostics() if trace_player else None
        super().__init__({
            **params,
            "proxy": "",
            "js_runtimes": {"deno": {}},
            "remote_components": set(),
            "external_downloader": "native",
            "external_downloader_args": {"ffmpeg_i": LOCAL_FFMPEG_INPUT},
            "postprocessor_args": {"merger+ffmpeg_i": LOCAL_FFMPEG_INPUT},
            "fixup": "never",
            "logger": self.player_diagnostics or _QuietLogger(),
            "no_warnings": False if trace_player else params.get("no_warnings", False),
        })

    def urlopen(self, request):
        trace = self.player_diagnostics
        operation = trace.operation(request) if trace else None
        if operation is None:
            return super().urlopen(request)
        try:
            response = super().urlopen(request)
        except HTTPError as exc:
            trace.events.append(f"{operation}:http-{exc.status}")
            raise
        except RequestError as exc:
            trace.events.append(f"{operation}:{type(exc).__name__}/{type(exc.cause).__name__}")
            raise
        trace.events.append(f"{operation}:http-{response.status}")
        return response

    def build_request_director(self, handlers, preferences=None):
        return super().build_request_director([_GuardedRH])

    def dl(self, name, info, subtitle=False, test=False):
        formats = info.get("requested_formats") or [info]
        if info.get("is_live") or info.get("section_start") or info.get("section_end") or any(
            fmt.get("protocol") not in NATIVE_PROTOCOLS for fmt in formats
        ):
            raise DownloadError("This media requires an unsupported network protocol.")
        return super().dl(name, info, subtitle, test)
