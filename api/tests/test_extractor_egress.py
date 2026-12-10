import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.metadata import requires, version

import pytest
from packaging.requirements import Requirement
from yt_dlp.networking.exceptions import RequestError
from yt_dlp.networking import Request
from yt_dlp.utils import DownloadError

from app.security import extractor, ssrf
from app.services import media


@pytest.mark.parametrize("url", [
    "https://vm.tiktok.com/Synthetic/",
    "https://vt.tiktok.com/Synthetic/",
    "https://www.tiktok.com/t/Synthetic/",
])
def test_tiktok_short_links_select_only_permitted_extractors(url):
    with extractor.GuardedYoutubeDL(media._ydl_opts(media.match_platform(url))) as ydl:
        assert ydl.get_info_extractor("TikTokVM").suitable(url)
        assert {ie.IE_NAME.lower() for ie in ydl._ies.values()} == {"tiktok", "vm.tiktok"}


@pytest.mark.parametrize(("message", "signal"), [
    ("Sign in to confirm you’re not a bot", "bot-verification"),
    ("YouTube is requiring a captcha challenge before playback", "playback-captcha"),
])
def test_extractor_human_verification_is_classified_as_source_restriction(message, signal, caplog):
    exc = DownloadError(message + " https://example.org/?token=private-test-value")
    error = media._friendly_ydl_error(exc)
    assert error.code == "source-access-restricted"
    assert error.upstream_status is None
    media._log_failure("extractor-inspect", "youtube", error, exc)
    assert f"signal={signal}" in caplog.text
    assert "private-test-value" not in caplog.text


def test_extractor_does_not_classify_arbitrary_captcha_mentions_as_verification():
    error = media._friendly_ydl_error(DownloadError("ERROR: Unable to parse captcha metadata field"))
    assert error.code == "extraction-failed"


def test_youtube_playability_rate_limit_is_distinct_from_generic_extraction_failure():
    error = media._friendly_ydl_error(DownloadError(
        "This content isn't available, try again later. The current session has been rate-limited by YouTube."
    ))
    assert error.code == "source-rate-limited"
    assert error.status == 503
    assert error.upstream_status is None


def test_extractor_browser_impersonation_requirement_reports_transport_limitation():
    error = media._friendly_ydl_error(DownloadError(
        "ERROR: [dailymotion] The extractor is attempting impersonation, "
        "but none of these impersonate targets are available: firefox."
    ))
    assert error.code == "source-transport-unsupported"
    assert error.upstream_status is None


def test_extractor_uses_only_local_deno_components():
    with extractor.GuardedYoutubeDL({"js_runtimes": {"node": {}}, "remote_components": {"ejs:npm"}}) as ydl:
        assert ydl.params["js_runtimes"] == {"deno": {}}
        assert not ydl.params["remote_components"]


def test_player_diagnostics_record_operation_and_status_without_request_data(monkeypatch):
    from yt_dlp import YoutubeDL
    from types import SimpleNamespace

    def send(_ydl, _request):
        return SimpleNamespace(status=200)

    monkeypatch.setattr(YoutubeDL, "urlopen", send)
    with extractor.GuardedYoutubeDL({}, trace_player=True) as ydl:
        request = Request("https://www.youtube.com/youtubei/v1/player?key=private-query", data=b"private-body")
        assert ydl.urlopen(request).status == 200
        ydl.urlopen("https://other.example/youtubei/v1/player")
        ydl.player_diagnostics.warning("Failed to parse JSON: private response text")
        assert list(ydl.player_diagnostics.events) == ["player:http-200", "json-parse-failed"]


def test_bundled_ejs_matches_extractor_requirement():
    pytest.importorskip("yt_dlp_ejs")
    ejs_requirement = next(requirement for requirement in map(Requirement, requires("yt-dlp") or [])
                           if requirement.name == "yt-dlp-ejs")
    assert version("yt-dlp-ejs") in ejs_requirement.specifier


def test_audio_selector_prefers_mp3_derivative_with_missing_video_codec():
    formats = [
        {"format_id": "audio", "ext": "mp3", "acodec": "mp3", "vcodec": None, "height": 0},
        {"format_id": "video", "ext": "mp4", "acodec": None, "vcodec": None, "height": 360},
    ]
    with extractor.GuardedYoutubeDL({}) as ydl:
        selector = ydl.build_format_selector(media._format_selector("audio", None))
        assert list(ydl._select_formats(formats, selector)) == formats[:1]


def test_extractor_pins_connections_and_rechecks_redirects(monkeypatch):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/redirect":
                self.send_response(302)
                self.send_header("Location", "http://127.0.0.1/blocked")
                self.end_headers()
                return
            self.send_response(200)
            self.end_headers()
            self.wfile.write(self.headers["Host"].encode("ascii"))

        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(self.headers["Host"].encode("ascii") + b"|" + body)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        real_connect = socket.create_connection
        dns = ssrf.socket.getaddrinfo
        attempts = []

        def resolve(host, *args, **kwargs):
            if host == "media.example.com":
                return [(2, 1, 6, "", ("93.184.216.34", 0))]
            return dns(host, *args, **kwargs)

        def connect(address, timeout, source_address):
            attempts.append(address)
            assert address == ("93.184.216.34", 80)
            return real_connect(server.server_address, timeout, source_address)

        monkeypatch.setattr(ssrf.socket, "getaddrinfo", resolve)
        monkeypatch.setattr(extractor.socket, "create_connection", connect)
        try:
            with extractor.GuardedYoutubeDL({"quiet": True}) as ydl:
                with ydl.urlopen("http://media.example.com/media") as response:
                    assert response.read() == b"media.example.com"
                with ydl.urlopen(Request("http://media.example.com/player", data=b'{"test":true}')) as response:
                    assert response.read() == b'media.example.com|{"test":true}'
                with pytest.raises(RequestError):
                    ydl.urlopen("http://media.example.com/redirect")
                with pytest.raises(RequestError):
                    ydl.urlopen("file:///unused")
        finally:
            server.shutdown()
            thread.join()
        assert attempts == [("93.184.216.34", 80)] * 3


def test_extractor_refuses_external_download_protocols():
    with extractor.GuardedYoutubeDL({"quiet": True}) as ydl:
        with pytest.raises(DownloadError, match="unsupported network protocol"):
            ydl.dl("unused", {"url": "https://media.example.com/", "protocol": "rtmp"})


def test_extractor_ffmpeg_download_and_merge_inputs_are_local():
    from yt_dlp.downloader.external import FFmpegFD
    from yt_dlp.postprocessor.ffmpeg import FFmpegMergerPP

    input_keys = ("_i1", "_i")
    with extractor.GuardedYoutubeDL({"quiet": True}) as ydl:
        downloader = FFmpegFD(ydl, ydl.params)
        merger = FFmpegMergerPP(ydl)
        assert downloader._configuration_args(input_keys) == extractor.LOCAL_FFMPEG_INPUT
        assert merger._configuration_args("ffmpeg", input_keys) == extractor.LOCAL_FFMPEG_INPUT
