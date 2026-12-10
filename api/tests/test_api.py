import io
import shutil
import time

import pytest

from tests.conftest import make_pdf, tmp_leftovers


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert set(body["engines"]) == {"libreoffice", "pdf2docx", "pdfplumber", "ytdlp", "ffmpeg", "ffprobe"}
    assert body["engineVersions"]["ytdlp"]
    assert {"deno", "ffmpeg", "ffprobe"} <= body["engineVersions"].keys()
    assert body["limits"]["maxUploadMb"] > 0
    assert r.headers["x-content-type-options"] == "nosniff"


def test_cors_only_allows_configured_origins(client):
    ok = client.options("/api/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    bad = client.options("/api/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers


def test_pdf_to_docx_real_conversion_and_cleanup(client):
    r = client.post("/api/convert/pdf-to-docx", files={"file": ("My Report.pdf", make_pdf(2), "application/pdf")})
    assert r.status_code == 200, r.text
    assert r.content[:2] == b"PK"
    assert "My%20Report.docx" in r.headers["content-disposition"]
    import docx

    text = "\n".join(p.text for p in docx.Document(io.BytesIO(r.content)).paragraphs)
    assert "Hello page 1" in text
    time.sleep(0.2)
    assert tmp_leftovers() == [], "workspace must be deleted after the response"


def test_pdf_to_xlsx_extracts_table(client):
    r = client.post("/api/convert/pdf-to-xlsx", files={"file": ("t.pdf", make_pdf(1, table=True), "application/pdf")})
    assert r.status_code == 200, r.text
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(r.content))
    rows = [[c for c in row if c is not None] for row in wb.worksheets[0].iter_rows(values_only=True)]
    assert ["Region", "Q1", "Q2"] in rows
    assert ["North", 120, 140] in rows


def test_pdf_to_xlsx_without_tables_explains(client):
    r = client.post("/api/convert/pdf-to-xlsx", files={"file": ("t.pdf", make_pdf(1), "application/pdf")})
    assert r.status_code == 422
    assert "No tables" in r.json()["detail"]


def test_rejects_non_pdf_disguised_as_pdf(client):
    r = client.post("/api/convert/pdf-to-docx", files={"file": ("x.pdf", b"MZ\x90\x00 not a pdf", "application/pdf")})
    assert r.status_code == 415
    assert tmp_leftovers() == []


def test_rejects_corrupted_pdf(client):
    r = client.post("/api/convert/pdf-to-docx", files={"file": ("x.pdf", b"%PDF-1.7\n garbage garbage", "application/pdf")})
    assert r.status_code == 422


def test_rejects_encrypted_pdf(client):
    r = client.post("/api/convert/pdf-to-docx", files={"file": ("x.pdf", make_pdf(1, password="pw"), "application/pdf")})
    assert r.status_code == 422
    assert "password" in r.json()["detail"].lower()


def test_page_limit(client):
    from app import config

    object.__setattr__(config.settings, "max_pdf_pages", 3)
    try:
        r = client.post("/api/convert/pdf-to-docx", files={"file": ("x.pdf", make_pdf(5), "application/pdf")})
        assert r.status_code == 413
    finally:
        object.__setattr__(config.settings, "max_pdf_pages", 50)


def test_upload_size_limit(client):
    from app.config import settings

    big = b"%PDF-1.7\n" + b"0" * ((settings.max_upload_mb + 2) * 1024 * 1024)
    r = client.post("/api/convert/pdf-to-docx", files={"file": ("big.pdf", big, "application/pdf")})
    assert r.status_code == 413
    assert tmp_leftovers() == []


def test_empty_upload(client):
    r = client.post("/api/convert/pdf-to-docx", files={"file": ("e.pdf", b"", "application/pdf")})
    assert r.status_code == 400


def test_office_rejects_non_office(client):
    r = client.post("/api/convert/office-to-pdf", files={"file": ("x.docx", b"just text, not a document", "application/octet-stream")})
    assert r.status_code == 415


@pytest.mark.skipif(shutil.which("soffice") is None and shutil.which("libreoffice") is None, reason="LibreOffice not installed")
def test_word_to_pdf_with_libreoffice(client):
    import docx

    d = docx.Document()
    d.add_paragraph("Converted by LibreOffice")
    buf = io.BytesIO()
    d.save(buf)
    r = client.post("/api/convert/office-to-pdf", files={"file": ("a.docx", buf.getvalue(), "application/octet-stream")})
    assert r.status_code == 200, r.text
    assert r.content.startswith(b"%PDF-")


def test_office_without_libreoffice_reports_unavailable(client, monkeypatch):
    from app.services import convert

    monkeypatch.setattr(convert, "soffice_binary", lambda: None)
    import docx

    d = docx.Document()
    d.add_paragraph("x")
    buf = io.BytesIO()
    d.save(buf)
    r = client.post("/api/convert/office-to-pdf", files={"file": ("a.docx", buf.getvalue(), "application/octet-stream")})
    assert r.status_code == 503
    assert "LibreOffice" in r.json()["detail"]
    assert tmp_leftovers() == []


def test_html_rejects_binary(client):
    r = client.post("/api/convert/html-to-pdf", files={"file": ("a.html", b"\x00\x01\x02binary", "text/html")})
    assert r.status_code == 415


def test_rate_limit_returns_429(client, monkeypatch):
    from app.config import settings
    from app.security.ratelimit import limiter

    # Exhaust the bucket for this client, then hit the endpoint.
    for _ in range(settings.rate_media_per_min):
        limiter.check("media", "testclient", settings.rate_media_per_min)
    r = client.post("/api/media/inspect", json={"url": "https://vimeo.com/1"})
    assert r.status_code == 429
    assert "Retry-After" in r.headers


def test_concurrent_conversions(client):
    from concurrent.futures import ThreadPoolExecutor

    pdf = make_pdf(1)

    def go(_):
        return client.post("/api/convert/pdf-to-docx", files={"file": ("x.pdf", pdf, "application/pdf")}).status_code

    with ThreadPoolExecutor(4) as ex:
        codes = list(ex.map(go, range(4)))
    assert all(c == 200 for c in codes), codes
    time.sleep(0.3)
    assert tmp_leftovers() == []
