"""Upload handling: size-capped streaming to disk, content-based type
validation, decompression-bomb checks and isolated temporary workspaces.
"""
from __future__ import annotations

import re
import shutil
import unicodedata
import uuid
import zipfile
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from fastapi import HTTPException, UploadFile

from ..config import settings

CHUNK = 1024 * 1024


class UploadError(HTTPException):
    def __init__(self, status: int, message: str):
        super().__init__(status_code=status, detail=message)


@contextmanager
def workspace(prefix: str = "job") -> Iterator[Path]:
    """A private, randomly named directory that is always deleted."""
    settings.tmp_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = settings.tmp_root / f"{prefix}-{uuid.uuid4().hex}"
    path.mkdir(mode=0o700)
    try:
        yield path
    finally:
        shutil.rmtree(path, ignore_errors=True)


def new_workspace(prefix: str) -> Path:
    """For long-lived jobs: caller is responsible for deleting it."""
    settings.tmp_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = settings.tmp_root / f"{prefix}-{uuid.uuid4().hex}"
    path.mkdir(mode=0o700)
    return path


async def save_upload(upload: UploadFile, dest: Path, max_bytes: int) -> int:
    """Streams an upload to `dest`, aborting as soon as it exceeds the limit."""
    size = 0
    with dest.open("wb") as fh:
        while True:
            chunk = await upload.read(CHUNK)
            if not chunk:
                break
            size += len(chunk)
            if size > max_bytes:
                raise UploadError(413, f"File is larger than the {max_bytes // CHUNK} MB limit.")
            fh.write(chunk)
    if size == 0:
        raise UploadError(400, "The uploaded file is empty.")
    return size


def sanitize_filename(name: str | None, fallback: str = "file") -> str:
    """Safe display/download name: no paths, control chars or reserved names."""
    name = unicodedata.normalize("NFKC", name or "")
    name = re.split(r"[\\/]", name)[-1]
    name = re.sub(r'[\x00-\x1f\x7f<>:"|?*]', "", name)
    name = re.sub(r"\s+", " ", name).strip(" .")
    name = name[:150]
    if not name or re.fullmatch(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?", name):
        return fallback
    return name


def stem(name: str | None, fallback: str = "file") -> str:
    clean = sanitize_filename(name, fallback)
    return clean.rsplit(".", 1)[0] if "." in clean[1:] else clean


# --------------------------------------------------------------- sniffing

OOXML_MARKERS = {
    "docx": "word/document.xml",
    "xlsx": "xl/workbook.xml",
    "pptx": "ppt/presentation.xml",
}
ODF_MIMES = {
    "odt": b"application/vnd.oasis.opendocument.text",
    "ods": b"application/vnd.oasis.opendocument.spreadsheet",
    "odp": b"application/vnd.oasis.opendocument.presentation",
}
OLE_MAGIC = bytes.fromhex("d0cf11e0a1b11ae1")


def detect_office(path: Path) -> str | None:
    """Returns the real document type (docx, xlsx, pptx, odt, ods, odp, doc/xls/ppt->'ole', rtf) or None."""
    with path.open("rb") as fh:
        head = fh.read(8)
    if head.startswith(b"{\\rtf"):
        return "rtf"
    if head == OLE_MAGIC:
        return "ole"
    if not head.startswith(b"PK\x03\x04"):
        return None
    try:
        with zipfile.ZipFile(path) as zf:
            names = set(zf.namelist())
            for kind, marker in OOXML_MARKERS.items():
                if marker in names and "[Content_Types].xml" in names:
                    return kind
            if "mimetype" in names:
                mime = zf.read("mimetype")[:100].strip()
                for kind, m in ODF_MIMES.items():
                    if mime == m:
                        return kind
    except (zipfile.BadZipFile, KeyError, OSError):
        return None
    return None


def check_zip_bomb(path: Path) -> None:
    """Rejects ZIP containers (OOXML/ODF) that expand to unreasonable sizes."""
    try:
        with zipfile.ZipFile(path) as zf:
            infos = zf.infolist()
            if len(infos) > 10_000:
                raise UploadError(400, "This document contains too many internal parts.")
            total = 0
            for info in infos:
                total += info.file_size
                if info.compress_size and info.file_size > 50 * CHUNK and info.file_size / info.compress_size > 200:
                    raise UploadError(400, "This document looks like a decompression bomb and was rejected.")
            if total > settings.max_unzipped_mb * CHUNK:
                raise UploadError(400, "This document expands to more data than the server allows.")
    except zipfile.BadZipFile as exc:
        raise UploadError(400, "This document is corrupted.") from exc


def is_pdf(path: Path) -> bool:
    with path.open("rb") as fh:
        return b"%PDF-" in fh.read(1024)


def looks_like_html(path: Path) -> bool:
    with path.open("rb") as fh:
        head = fh.read(4096)
    if b"\x00" in head:
        return False
    text = head.decode("utf-8", errors="ignore").lower()
    return any(tag in text for tag in ("<html", "<!doctype html", "<body", "<head", "<div", "<p", "<h1", "<table"))
