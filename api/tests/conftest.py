import io
import os
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("UNICONVERT_TMP", str(Path(tempfile.gettempdir()) / "uniconvert-test"))
os.environ.setdefault("RATE_LIMIT_CONVERT_PER_MINUTE", "1000")
os.environ.setdefault("RATE_LIMIT_MEDIA_PER_MINUTE", "1000")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.security.ratelimit import limiter  # noqa: E402


@pytest.fixture()
def client():
    limiter.reset()
    with TestClient(app) as c:
        yield c


def make_pdf(pages: int = 2, table: bool = False, password: str | None = None) -> bytes:
    import fitz

    doc = fitz.open()
    for n in range(pages):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 72), f"Hello page {n + 1}. This is a UniConvert test document.", fontsize=12)
        if table:
            x0, y0, cw, rh = 72, 120, 140, 24
            rows = [["Region", "Q1", "Q2"], ["North", "120", "140"], ["South", "98", "101"]]
            for r, row in enumerate(rows):
                for c, val in enumerate(row):
                    rect = fitz.Rect(x0 + c * cw, y0 + r * rh, x0 + (c + 1) * cw, y0 + (r + 1) * rh)
                    page.draw_rect(rect, color=(0, 0, 0), width=0.8)
                    page.insert_text((rect.x0 + 6, rect.y1 - 7), val, fontsize=11)
    buf = io.BytesIO()
    if password:
        doc.save(buf, encryption=fitz.PDF_ENCRYPT_AES_256, user_pw=password, owner_pw=password)
    else:
        doc.save(buf)
    return buf.getvalue()


def tmp_leftovers() -> list[str]:
    from app.config import settings

    return [p.name for p in settings.tmp_root.glob("*")] if settings.tmp_root.exists() else []
