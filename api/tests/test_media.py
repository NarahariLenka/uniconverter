import threading
import time
from concurrent.futures import ThreadPoolExecutor
import json
import shutil
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from app.routers import media as media_router
from app.services import media
from tests.conftest import tmp_leftovers
from app.security import ssrf


@pytest.mark.parametrize(
    "url,code",
    [
        ("http://127.0.0.1/video.mp4", 400),
        ("http://169.254.169.254/latest/meta-data/", 400),
        ("file:///etc/passwd", 400),
        ("https://unsupported-site.example/watch/1", 400),
    ],
)
def test_inspect_rejects_unsafe_or_unsupported(client, url, code, monkeypatch):
    real = ssrf.socket.getaddrinfo
    monkeypatch.setattr(ssrf.socket, "getaddrinfo", lambda host, *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))] if "example" in host else real(host, *a, **k))
    r = client.post("/api/media/inspect", json={"url": url})
    assert r.status_code == code, r.text


def _fake_info(status="attestation", is_live=False, url="https://vimeo.com/123"):
    return {
        "platform": {"id": "vimeo", "name": "Vimeo"},
        "policy": {"status": status, "reason": "test", "alternatives": []},
        "info": {"title": "t", "duration": 3, "thumbnail": None, "uploader": None, "license": None, "webpage_url": url, "is_live": is_live},
        "formats": {"heights": [720], "audio": True, "direct": None},
    }


def test_inspection_timeout_still_bounds_workers_for_both_endpoints(client, monkeypatch):
    started = threading.Event()
    finish = threading.Event()
    slots = threading.BoundedSemaphore(1)
    calls = []
    body = {"url": "https://vimeo.com/123"}

    def inspect(url):
        calls.append(url)
        started.set()
        assert finish.wait(5)
        return _fake_info()

    monkeypatch.setattr(media_router, "inspection_slots", slots)
    monkeypatch.setattr(media_router, "INSPECTION_TIMEOUT", 0.5)
    monkeypatch.setattr(media, "inspect", inspect)
    with ThreadPoolExecutor(max_workers=1) as requests:
        result = requests.submit(client.post, "/api/media/inspect", json=body)
        try:
            assert started.wait(3)
            assert result.result(timeout=3).status_code == 504
            for path in ("/api/media/inspect", "/api/media/jobs"):
                rejected = client.post(path, json=body)
                assert rejected.status_code == 503
                assert rejected.json()["code"] == "server-busy"
            assert calls == [body["url"]]
        finally:
            finish.set()
    assert slots.acquire(timeout=3)
    slots.release()
    assert client.post("/api/media/inspect", json=body).status_code == 200


def test_job_requires_attestation(client, monkeypatch):
    monkeypatch.setattr(media, "inspect", lambda url: _fake_info())
    r = client.post("/api/media/jobs", json={"url": "https://vimeo.com/123", "attest": False})
    assert r.status_code == 403
    assert "confirm" in r.json()["detail"]


def test_blocked_policy_refused_even_with_attestation(client, monkeypatch):
    monkeypatch.setattr(media, "inspect", lambda url: _fake_info(status="blocked"))
    r = client.post("/api/media/jobs", json={"url": "https://youtube.com/watch?v=x", "attest": True})
    assert r.status_code == 403


def test_live_streams_refused(client, monkeypatch):
    monkeypatch.setattr(media, "inspect", lambda url: _fake_info(is_live=True))
    r = client.post("/api/media/jobs", json={"url": "https://vimeo.com/123", "attest": True})
    assert r.status_code == 422


def test_unknown_job_404_and_bad_ids(client):
    assert client.get("/api/media/jobs/" + "0" * 32).status_code == 404
    assert client.get("/api/media/jobs/../../etc/passwd").status_code == 404
    assert client.get("/api/media/jobs/not-a-valid-id").status_code == 404


# --------------------------------------------- full direct-link job lifecycle

MP4 = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 200_000


class _Handler(BaseHTTPRequestHandler):
    def do_HEAD(self):  # noqa: N802
        if self.path.startswith(("/refused.mp4", "/get-only.mp4")):
            self.send_response(403)
            self.end_headers()
            return
        if self.path == "/clip.mp4":
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(len(MP4)))
            self.end_headers()
        else:
            self.send_response(405)
            self.end_headers()

    def do_GET(self):  # noqa: N802
        if self.path.startswith(("/refused.mp4", "/get-only.mp4")):
            assert self.headers["Range"] == "bytes=0-0"
            assert self.headers["Accept-Encoding"] == "identity"
            if self.path.startswith("/refused.mp4"):
                self.send_response(403)
            else:
                self.send_response(206)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", "1")
                self.send_header("Content-Range", f"bytes 0-0/{len(MP4)}")
            self.end_headers()
            return
        if self.path == "/slow.mp4":
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(50_000_000))
            self.end_headers()
            try:
                for _ in range(5000):
                    self.wfile.write(b"\x00" * 10_000)
                    time.sleep(0.01)
            except OSError:
                pass
            return
        body = MP4 if self.path == "/clip.mp4" else b"<html>not media</html>"
        self.send_response(200)
        self.send_header("Content-Type", "video/mp4" if self.path.endswith(".mp4") else "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


@pytest.fixture()
def local_server(monkeypatch):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    # Map a public-looking host to the test server; SSRF checks see a public IP.
    real = ssrf.socket.getaddrinfo
    monkeypatch.setattr(ssrf.socket, "getaddrinfo", lambda host, *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))] if host == "media.test-cdn.com" else real(host, *a, **k))
    import httpx

    orig_send = httpx.Client.send

    def send(self, request, **kw):
        if request.headers.get("host") == "media.test-cdn.com":
            assert request.url.host == "93.184.216.34"
            assert request.extensions["sni_hostname"] == "media.test-cdn.com"
            request.url = request.url.copy_with(scheme="http", host="127.0.0.1", port=port)
        return orig_send(self, request, **kw)

    monkeypatch.setattr(httpx.Client, "send", send)
    yield "https://media.test-cdn.com"
    srv.shutdown()


def _wait(client, jid, statuses, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        s = client.get(f"/api/media/jobs/{jid}").json()
        if s["status"] in statuses:
            return s
        time.sleep(0.1)
    raise AssertionError(f"job stuck: {s}")


def test_direct_inspect_classifies_upstream_403_without_logging_url(client, local_server, caplog):
    url = f"{local_server}/refused.mp4?token=private-test-value"
    result = client.post("/api/media/inspect", json={"url": url})
    assert result.status_code == 502
    assert result.json()["code"] == "source-access-restricted"
    assert "stage=direct-range-probe" in caplog.text
    assert "upstream_status=403" in caplog.text
    assert "private-test-value" not in caplog.text + result.text


def test_direct_inspect_reads_total_size_from_get_only_range(client, local_server):
    result = client.post("/api/media/inspect", json={"url": f"{local_server}/get-only.mp4"})
    assert result.status_code == 200
    assert result.json()["formats"]["direct"]["size"] == len(MP4)


def test_direct_download_full_lifecycle(client, local_server):
    url = f"{local_server}/clip.mp4"
    info = client.post("/api/media/inspect", json={"url": url})
    assert info.status_code == 200, info.text
    assert info.json()["policy"]["status"] == "attestation"
    r = client.post("/api/media/jobs", json={"url": url, "attest": True})
    assert r.status_code == 200, r.text
    jid = r.json()["id"]
    s = _wait(client, jid, {"ready", "error"})
    assert s["status"] == "ready", s
    f = client.get(f"/api/media/jobs/{jid}/file")
    assert f.status_code == 200
    assert f.content == MP4
    assert "clip.mp4" in f.headers["content-disposition"]
    partial = client.get(f"/api/media/jobs/{jid}/file", headers={"Range": "bytes=0-11"})
    assert partial.status_code == 206
    assert partial.content == MP4[:12]
    # The client deletes the job after all chunks have arrived.
    assert client.delete(f"/api/media/jobs/{jid}").status_code == 200
    assert client.get(f"/api/media/jobs/{jid}").status_code == 404


def test_direct_mp3_job_calls_audio_postprocessor(client, local_server, monkeypatch):
    def fake_postprocess(src, kind, cancel, deadline, *, audio_bitrate):
        assert kind == "audio"
        assert audio_bitrate == 128
        assert src.read_bytes() == MP4
        output = src.with_suffix(".mp3")
        output.write_bytes(b"ID3 test output")
        return output

    monkeypatch.setattr(media, "_postprocess", fake_postprocess)
    url = f"{local_server}/clip.mp4"
    response = client.post("/api/media/jobs", json={"url": url, "kind": "audio", "attest": True, "audio_bitrate": 128})
    assert response.status_code == 200, response.text
    jid = response.json()["id"]
    status = _wait(client, jid, {"ready", "error"})
    assert status["status"] == "ready", status
    assert status["filename"] == "clip.mp3"
    assert client.get(f"/api/media/jobs/{jid}/file").content == b"ID3 test output"


def test_browser_import_limit_rejects_known_oversized_media(client, local_server):
    response = client.post("/api/media/jobs", json={
        "url": f"{local_server}/clip.mp4", "attest": True, "max_bytes": 1024,
    })
    assert response.status_code == 413, response.text


def test_video_format_fallbacks_apply_height_ceiling():
    allowed_height = min(4320, media.settings.max_video_height)
    for alternative in media._format_selector("video", 4320).split("/"):
        assert f"[height<={allowed_height}]" in alternative


def test_mp4_postprocess_does_not_return_original_on_failure(tmp_path, monkeypatch):
    from subprocess import CompletedProcess

    from app.services import sandbox

    src = tmp_path / "original.webm"
    src.write_bytes(b"test media")
    monkeypatch.setattr(media, "_ffmpeg", lambda: "ffmpeg")

    def fail(cmd, **_):
        assert cmd[cmd.index("-f") + 1] == "mp4"
        return CompletedProcess(cmd, 1)

    monkeypatch.setattr(sandbox, "run", fail)
    with pytest.raises(media.MediaError, match="could not package"):
        media._postprocess(src, "video", threading.Event(), time.time() + 10)


def test_actual_ffmpeg_outputs_are_playable(tmp_path):
    ffmpeg = media._ffmpeg()
    ffprobe = shutil.which("ffprobe")
    if not ffmpeg or not ffprobe:
        pytest.skip("Real media output checks require FFmpeg and FFprobe.")

    source = tmp_path / "source.mkv"
    subprocess.run([
        ffmpeg, "-loglevel", "error", "-f", "lavfi", "-i", "color=blue:size=128x96:rate=10",
        "-f", "lavfi", "-i", "sine=frequency=440", "-t", "1", "-c:v", "libx264", "-c:a", "aac", str(source),
    ], check=True, timeout=15)
    cancel = threading.Event()
    video = media._postprocess(source, "video", cancel, time.time() + 20)
    audio = media._postprocess(
        shutil.copyfile(video, tmp_path / "copy.mp4"), "audio", cancel, time.time() + 20, audio_bitrate=128,
    )

    for output, container, streams in (
        (video, "mp4", {"video", "audio"}),
        (audio, "mp3", {"audio"}),
    ):
        assert output.stat().st_size > 0
        measured = json.loads(subprocess.check_output([
            ffprobe, "-v", "error", "-show_format", "-show_streams", "-of", "json", str(output),
        ], timeout=15))
        assert container in measured["format"]["format_name"].split(",")
        assert {stream["codec_type"] for stream in measured["streams"]} == streams
        if container == "mp3":
            assert int(measured["streams"][0]["bit_rate"]) == 128_000
        subprocess.run([ffmpeg, "-v", "error", "-xerror", "-i", str(output), "-f", "null", "-"], check=True, timeout=15)


def test_direct_link_that_is_not_media_is_rejected(client, local_server):
    r = client.post("/api/media/inspect", json={"url": f"{local_server}/page.mp4x"})
    assert r.status_code == 400  # unsupported (not a media extension)


def test_cancel_running_download(client, local_server):
    url = f"{local_server}/slow.mp4"
    jid = client.post("/api/media/jobs", json={"url": url, "attest": True}).json()["id"]
    _wait(client, jid, {"downloading"})
    assert client.delete(f"/api/media/jobs/{jid}").status_code == 200
    time.sleep(1.5)
    assert client.get(f"/api/media/jobs/{jid}").status_code == 404
    assert not any(n.startswith("media-") for n in tmp_leftovers())


def test_job_ttl_sweep_deletes_files(client, local_server):
    from app.config import settings

    jid = client.post("/api/media/jobs", json={"url": f"{local_server}/clip.mp4", "attest": True}).json()["id"]
    _wait(client, jid, {"ready"})
    job = media.jobs.get(jid)
    workdir = job.workdir
    job.created -= settings.job_ttl + 1
    assert media.jobs.sweep() >= 1
    assert not workdir.exists()
