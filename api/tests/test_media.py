import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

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
    def do_GET(self):  # noqa: N802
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
        if request.url.host == "media.test-cdn.com":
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
    # One-time delivery: the file is deleted afterwards.
    time.sleep(0.2)
    assert client.get(f"/api/media/jobs/{jid}").status_code == 404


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
