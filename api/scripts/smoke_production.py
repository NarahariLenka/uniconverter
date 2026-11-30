"""Production smoke test: uploads real documents to a deployed API and
verifies the *contents* of every converted file (not just HTTP 200).

Usage: python api/scripts/smoke_production.py https://uniconverter-api.onrender.com [fixtures_dir]
Requires: httpx, pymupdf, python-docx, openpyxl.
"""
from __future__ import annotations

import io
import sys
import time
from pathlib import Path

import httpx

API = (sys.argv[1] if len(sys.argv) > 1 else "https://uniconverter-api.onrender.com").rstrip("/")
FIX = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).resolve().parents[2] / "web" / "e2e" / "fixtures" / "files")
ORIGIN = "https://uniconverter-app.vercel.app"
results: list[tuple[str, bool, str]] = []


def post(path: str, name: str, data: bytes, attempts: int = 4) -> httpx.Response:
    last: Exception | None = None
    for i in range(attempts):
        try:
            return httpx.post(f"{API}{path}", files={"file": (name, data)}, headers={"Origin": ORIGIN}, timeout=360)
        except httpx.HTTPError as exc:  # cold start / transient network
            last = exc
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"request failed: {last}")


def pdf_text(b: bytes) -> tuple[int, str]:
    import fitz

    with fitz.open(stream=b, filetype="pdf") as d:
        return d.page_count, "\n".join(p.get_text() for p in d)


def check(name: str, fn) -> None:
    t = time.time()
    try:
        detail = fn()
        results.append((name, True, f"{detail} ({time.time() - t:.1f}s)"))
    except Exception as exc:  # noqa: BLE001
        results.append((name, False, f"{type(exc).__name__}: {exc} ({time.time() - t:.1f}s)"))


def office(name: str, fixture: str, expect: list[str]):
    def run():
        r = post("/api/convert/office-to-pdf", fixture, (FIX / fixture).read_bytes())
        assert r.status_code == 200, f"HTTP {r.status_code}: {r.text[:200]}"
        assert r.content.startswith(b"%PDF-"), "not a PDF"
        assert r.headers.get("access-control-allow-origin") == ORIGIN, "CORS header missing"
        pages, text = pdf_text(r.content)
        missing = [e for e in expect if e not in text]
        assert not missing, f"text missing from PDF: {missing}"
        return f"{pages} page(s), {len(r.content)} bytes, text verified"

    check(name, run)


def make_pdf(table: bool) -> bytes:
    import fitz

    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Production smoke test document for UniConvert.", fontsize=12)
    if table:
        rows = [["Region", "Q1", "Q2"], ["North", "120", "140"], ["South", "98", "101"]]
        for r, row in enumerate(rows):
            for c, val in enumerate(row):
                rect = fitz.Rect(72 + c * 140, 120 + r * 24, 72 + (c + 1) * 140, 144 + r * 24)
                page.draw_rect(rect, color=(0, 0, 0), width=0.8)
                page.insert_text((rect.x0 + 6, rect.y1 - 7), val, fontsize=11)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def pdf_to_word():
    r = post("/api/convert/pdf-to-docx", "smoke.pdf", make_pdf(False))
    assert r.status_code == 200, f"HTTP {r.status_code}: {r.text[:200]}"
    import docx

    text = "\n".join(p.text for p in docx.Document(io.BytesIO(r.content)).paragraphs)
    assert "Production smoke test document" in text, "text missing from DOCX"
    return f"DOCX {len(r.content)} bytes, text verified"


def pdf_to_excel():
    r = post("/api/convert/pdf-to-xlsx", "table.pdf", make_pdf(True))
    assert r.status_code == 200, f"HTTP {r.status_code}: {r.text[:200]}"
    from openpyxl import load_workbook

    rows = [[c for c in row if c is not None] for row in load_workbook(io.BytesIO(r.content)).worksheets[0].iter_rows(values_only=True)]
    assert ["Region", "Q1", "Q2"] in rows and ["North", 120, 140] in rows, f"table not found: {rows[:5]}"
    return f"XLSX {len(r.content)} bytes, table cells verified"


def html_to_pdf():
    r = post("/api/convert/html-to-pdf", "page.html", (FIX / "page.html").read_bytes())
    assert r.status_code == 200, f"HTTP {r.status_code}: {r.text[:200]}"
    _, text = pdf_text(r.content)
    assert "Hello" in text and "Inline style kept" in text, "text missing"
    assert "alert" not in text, "script content leaked into PDF"
    return "PDF text verified, script stripped"


def negative_cases():
    bad = post("/api/convert/office-to-pdf", "fake.docx", b"MZ\x90\x00 not a document")
    assert bad.status_code == 415, f"disguised file got HTTP {bad.status_code}"
    big = post("/api/convert/pdf-to-docx", "big.pdf", b"%PDF-1.7\n" + b"0" * (21 * 1024 * 1024), attempts=2)
    assert big.status_code == 413, f"oversized file got HTTP {big.status_code}"
    return "disguised file → 415, 21 MB upload → 413"


if __name__ == "__main__":
    print(f"API: {API}")
    t0 = time.time()
    h = httpx.get(f"{API}/api/health", timeout=180).json()
    print("engines:", h["engines"], f"(health {time.time() - t0:.1f}s)")
    office("Word → PDF", "report.docx", ["Quarterly report", "Revenue grew"])
    office("Excel → PDF", "book.xlsx", ["Region", "North", "120"])
    office("PowerPoint → PDF", "deck.pptx", ["UniConvert deck", "Second slide"])
    check("HTML → PDF", html_to_pdf)
    check("PDF → Word", pdf_to_word)
    check("PDF → Excel", pdf_to_excel)
    check("Rejections", negative_cases)
    width = max(len(n) for n, _, _ in results)
    for name, ok, detail in results:
        print(f"{'PASS' if ok else 'FAIL'}  {name:<{width}}  {detail}")
    sys.exit(0 if all(ok for _, ok, _ in results) else 1)
