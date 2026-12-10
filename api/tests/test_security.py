import io
import zipfile

import pytest

from app.security import ssrf
from app.security.files import check_zip_bomb, detect_office, sanitize_filename, UploadError
from app.security.ratelimit import RateLimiter
from app.services.convert import sanitize_html
from app.services.policy import decide, match_platform, PLATFORMS


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/admin",
        "http://localhost/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "http://10.0.0.5/",
        "http://192.168.1.1/",
        "http://0.0.0.0/",
        "http://[::ffff:127.0.0.1]/",
        "http://2130706433/",  # decimal-encoded 127.0.0.1
        "file:///etc/passwd",
        "gopher://example.com/",
        "ftp://example.com/x.mp4",
        "http://user:pass@example.com/",
        "http://example.com:8080/",
        "javascript:alert(1)",
        "",
        "http://" + "a" * 3000 + ".com/",
    ],
)
def test_ssrf_blocks_unsafe_urls(url):
    with pytest.raises(ssrf.UnsafeURLError):
        ssrf.validate_url(url)


def test_private_literal_ip_rejected_without_dns(monkeypatch):
    def no_dns(*a, **k):
        raise AssertionError("DNS must not be consulted for IP literals")

    monkeypatch.setattr(ssrf.socket, "getaddrinfo", no_dns)
    with pytest.raises(ssrf.UnsafeURLError):
        ssrf.validate_url("http://127.0.0.1/")


def test_ssrf_blocks_hostnames_resolving_to_private_ips(monkeypatch):
    monkeypatch.setattr(ssrf.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("10.1.2.3", 0))])
    with pytest.raises(ssrf.UnsafeURLError):
        ssrf.validate_url("https://rebind.example.com/video.mp4")


def test_ssrf_blocks_if_any_resolved_ip_is_private(monkeypatch):
    monkeypatch.setattr(ssrf.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0)), (2, 1, 6, "", ("127.0.0.1", 0))])
    with pytest.raises(ssrf.UnsafeURLError):
        ssrf.validate_url("https://mixed.example.com/")


def test_ssrf_allows_public(monkeypatch):
    monkeypatch.setattr(ssrf.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))])
    assert ssrf.validate_url("example.com/video.mp4") == "https://example.com/video.mp4"


def test_redirect_to_private_ip_is_blocked(monkeypatch):
    import httpx

    monkeypatch.setattr(ssrf.socket, "getaddrinfo", lambda host, *a, **k: [(2, 1, 6, "", ("93.184.216.34", 0))])

    def handler(request):
        return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(ssrf.UnsafeURLError):
        ssrf.open_stream(client, "https://public.example.com/file.mp4")


def test_direct_fetch_connects_to_validated_ip_with_original_tls_name(monkeypatch):
    import httpx

    monkeypatch.setattr(ssrf, "resolve_public", lambda host: ["93.184.216.34"])
    destinations = []

    def handler(request):
        destinations.append((request.url.host, request.headers["host"], request.extensions["sni_hostname"]))
        if request.url.path == "/first.mp4":
            return httpx.Response(302, headers={"location": "https://cdn.example.com/final.mp4"})
        return httpx.Response(200, content=b"test")

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        response = ssrf.open_stream(client, "https://media.example.com/first.mp4")
        try:
            assert response.url.host == "cdn.example.com"
            assert response.read() == b"test"
        finally:
            response.close()
    assert destinations == [
        ("93.184.216.34", "media.example.com", "media.example.com"),
        ("93.184.216.34", "cdn.example.com", "cdn.example.com"),
    ]


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("../../etc/passwd", "passwd"),
        ("C:\\Windows\\system32\\evil.exe", "evil.exe"),
        ('a<b>c:"d|e?f*.pdf', "abcdef.pdf"),
        ("CON.txt", "file"),
        ("  ...  ", "file"),
        ("report\x00.pdf", "report.pdf"),
        ("$(rm -rf ~).pdf", "$(rm -rf ~).pdf"),  # harmless: never reaches a shell
    ],
)
def test_sanitize_filename(raw, expected):
    assert sanitize_filename(raw) == expected


def _zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for k, v in entries.items():
            zf.writestr(k, v)
    return buf.getvalue()


def test_detect_office_by_content(tmp_path):
    docx = tmp_path / "x.pdf"  # misleading extension on purpose
    docx.write_bytes(_zip({"[Content_Types].xml": b"<x/>", "word/document.xml": b"<w/>"}))
    assert detect_office(docx) == "docx"
    odt = tmp_path / "y"
    odt.write_bytes(_zip({"mimetype": b"application/vnd.oasis.opendocument.text"}))
    assert detect_office(odt) == "odt"
    exe = tmp_path / "z.docx"
    exe.write_bytes(b"MZ\x90\x00" + b"\x00" * 100)
    assert detect_office(exe) is None
    plain_zip = tmp_path / "w.docx"
    plain_zip.write_bytes(_zip({"readme.txt": b"hi"}))
    assert detect_office(plain_zip) is None


def test_zip_bomb_rejected(tmp_path):
    bomb = tmp_path / "bomb.docx"
    bomb.write_bytes(_zip({"[Content_Types].xml": b"<x/>", "word/document.xml": b"\x00" * (60 * 1024 * 1024)}))
    with pytest.raises(UploadError):
        check_zip_bomb(bomb)


def test_html_sanitizer_strips_scripts_and_remote_resources():
    out = sanitize_html(
        '<script>alert(1)</script><img src="http://169.254.169.254/x"><img src="data:image/png;base64,AAAA">'
        '<p style="background:url(http://internal/)">x</p><p style="color:red" onclick="evil()">y</p>'
        '<link rel="stylesheet" href="http://evil/x.css"><iframe src="http://internal"></iframe>'
    )
    assert "<script" not in out and "alert(1)" not in out
    assert "169.254" not in out and "internal" not in out and "evil" not in out
    assert "data:image/png" in out
    assert 'style="color:red"' in out
    assert "onclick" not in out and "<iframe" not in out and "<link" not in out


def test_rate_limiter():
    rl = RateLimiter()
    for _ in range(3):
        rl.check("b", "1.2.3.4", 3)
    with pytest.raises(Exception) as exc:
        rl.check("b", "1.2.3.4", 3)
    assert exc.value.status_code == 429
    rl.check("b", "5.6.7.8", 3)  # other clients unaffected


def test_policy_youtube_requires_creative_commons():
    yt = match_platform("https://www.youtube.com/watch?v=abc")
    assert yt and yt.id == "youtube"
    missing = decide(yt, {"license": None})
    assert missing["status"] == "blocked"
    assert missing["code"] == "license-unverified"
    assert decide(yt, {"license": "Creative Commons Attribution license (reuse allowed)"})["status"] == "allowed"
    for value in ("Standard YouTube License", "Not licensed under Creative Commons Attribution"):
        restricted = decide(yt, {"license": value})
        assert restricted["status"] == "blocked"
        assert restricted["code"] == "license-restricted"
    assert decide(yt, {})["alternatives"]


def test_policy_other_platforms():
    assert decide(match_platform("https://vimeo.com/1"), {})["status"] == "attestation"
    assert decide(match_platform("https://commons.wikimedia.org/wiki/File:x.webm"), {})["status"] == "allowed"
    assert decide(None, None)["status"] == "attestation"
    assert match_platform("https://evil-youtube.com/watch") is None
    assert match_platform("https://youtube.com.evil.net/watch") is None


def test_generic_extractor_never_enabled():
    for p in PLATFORMS:
        assert "generic" not in p.extractors
        assert all(e and e != ".*" for e in p.extractors)


def _req(headers: dict[str, str], peer: str = "10.0.0.9"):
    from starlette.requests import Request

    return Request({"type": "http", "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()], "client": (peer, 1234)})


def test_client_ip_ignores_headers_unless_proxy_trusted():
    from app.security import ratelimit

    object.__setattr__(ratelimit.settings, "trust_proxy", False)
    assert ratelimit.client_ip(_req({"cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8"})) == "10.0.0.9"


def test_client_ip_prefers_edge_header_behind_trusted_proxy():
    from app.security import ratelimit

    object.__setattr__(ratelimit.settings, "trust_proxy", True)
    try:
        # Edge header wins over a client-forged X-Forwarded-For chain.
        assert ratelimit.client_ip(_req({"cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "6.6.6.6, 198.51.100.1"})) == "203.0.113.7"
        # Fallback: right-most X-Forwarded-For entry; garbage ignored.
        assert ratelimit.client_ip(_req({"x-forwarded-for": "6.6.6.6, 198.51.100.1"})) == "198.51.100.1"
        assert ratelimit.client_ip(_req({"cf-connecting-ip": "not-an-ip"})) == "10.0.0.9"
    finally:
        object.__setattr__(ratelimit.settings, "trust_proxy", False)
