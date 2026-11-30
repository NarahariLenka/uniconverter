"""Document conversion endpoints. Every request gets an isolated workspace
that is deleted after the response has been fully sent."""
from __future__ import annotations

import asyncio
import shutil
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from ..config import settings
from ..security.files import (
    UploadError,
    check_zip_bomb,
    detect_office,
    is_pdf,
    looks_like_html,
    new_workspace,
    save_upload,
    stem,
)
from ..security.ratelimit import limit
from ..services import convert as svc
from ..services.sandbox import ConversionError

router = APIRouter(prefix="/api/convert", tags=["convert"])
_slots = asyncio.Semaphore(settings.max_concurrent_conversions)
MB = 1024 * 1024

MIME = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


def _content_disposition(name: str) -> str:
    ascii_name = name.encode("ascii", "ignore").decode() or "download"
    ascii_name = ascii_name.replace('"', "")
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}"


def _respond(path: Path, workdir: Path, name: str, kind: str) -> FileResponse:
    return FileResponse(
        path,
        media_type=MIME[kind],
        headers={"Content-Disposition": _content_disposition(name), "Cache-Control": "no-store"},
        background=BackgroundTask(shutil.rmtree, workdir, True),
    )


async def _run_limited(fn, *args):
    """Bounded concurrency: wait briefly for a slot, otherwise report busy."""
    try:
        await asyncio.wait_for(_slots.acquire(), timeout=30)
    except asyncio.TimeoutError as exc:
        raise HTTPException(503, "The server is busy with other conversions. Please try again in a minute.") from exc
    try:
        return await asyncio.to_thread(fn, *args)
    finally:
        _slots.release()


async def _handle(upload: UploadFile, max_mb: int, prepare, convert, out_kind: str):
    workdir = new_workspace("conv")
    try:
        raw = workdir / "upload.bin"
        await save_upload(upload, raw, max_mb * MB)
        src = prepare(raw, workdir)
        result = await _run_limited(convert, src, workdir)
        return _respond(result, workdir, f"{stem(upload.filename, 'converted')}.{out_kind}", out_kind)
    except ConversionError as exc:
        shutil.rmtree(workdir, ignore_errors=True)
        raise HTTPException(exc.status, str(exc)) from exc
    except BaseException:
        shutil.rmtree(workdir, ignore_errors=True)
        raise


# ------------------------------------------------------------ preparers


def _prep_office(raw: Path, workdir: Path) -> Path:
    kind = detect_office(raw)
    if kind is None:
        raise UploadError(415, "This is not a supported Word, Excel, PowerPoint or OpenDocument file.")
    if kind not in ("ole", "rtf"):
        check_zip_bomb(raw)
    ext = {"ole": "doc", "rtf": "rtf"}.get(kind, kind)
    # Legacy OLE files: LibreOffice detects Word/Excel/PowerPoint from content.
    src = workdir / f"input.{ext}"
    raw.rename(src)
    return src


def _prep_pdf(raw: Path, workdir: Path) -> Path:
    if not is_pdf(raw):
        raise UploadError(415, "This file is not a PDF.")
    src = workdir / "input.pdf"
    raw.rename(src)
    pages = svc.pdf_page_count(src)
    if pages > settings.max_pdf_pages:
        raise UploadError(413, f"This PDF has {pages} pages; the server limit for this conversion is {settings.max_pdf_pages}. Split it first with Split PDF.")
    return src


def _prep_html(raw: Path, workdir: Path) -> Path:
    if not looks_like_html(raw):
        raise UploadError(415, "This file does not look like an HTML document.")
    text = raw.read_bytes().decode("utf-8", errors="replace")
    src = workdir / "input.html"
    src.write_text(svc.sanitize_html(text), encoding="utf-8")
    raw.unlink()
    return src


# ------------------------------------------------------------- routes

ConvertLimit = Depends(limit("convert", settings.rate_convert_per_min))


@router.post("/office-to-pdf", dependencies=[ConvertLimit])
async def office_to_pdf(file: UploadFile = File(...)):
    return await _handle(file, settings.max_upload_mb, _prep_office, lambda s, w: svc.office_to_pdf(s, w), "pdf")


@router.post("/html-to-pdf", dependencies=[ConvertLimit])
async def html_to_pdf(file: UploadFile = File(...)):
    return await _handle(file, settings.max_html_mb, _prep_html, lambda s, w: svc.office_to_pdf(s, w, html=True), "pdf")


@router.post("/pdf-to-docx", dependencies=[ConvertLimit])
async def pdf_to_docx(file: UploadFile = File(...)):
    return await _handle(file, settings.max_upload_mb, _prep_pdf, svc.pdf_to_docx, "docx")


@router.post("/pdf-to-xlsx", dependencies=[ConvertLimit])
async def pdf_to_xlsx(file: UploadFile = File(...)):
    return await _handle(file, settings.max_upload_mb, _prep_pdf, svc.pdf_to_xlsx, "xlsx")
