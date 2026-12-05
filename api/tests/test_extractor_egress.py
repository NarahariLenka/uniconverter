import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from yt_dlp.networking.exceptions import RequestError
from yt_dlp.utils import DownloadError

from app.security import extractor, ssrf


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
                with pytest.raises(RequestError):
                    ydl.urlopen("http://media.example.com/redirect")
                with pytest.raises(RequestError):
                    ydl.urlopen("file:///unused")
        finally:
            server.shutdown()
            thread.join()
        assert attempts == [("93.184.216.34", 80)] * 2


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
