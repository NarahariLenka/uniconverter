"""Document conversion services (LibreOffice, pdf2docx, pdfplumber)."""
from __future__ import annotations

import logging
import shutil
from pathlib import Path

import nh3

from ..config import settings
from .sandbox import ConversionError, run, run_python_worker

log = logging.getLogger("uniconvert.convert")


def _log_failure(engine: str, result) -> None:
    """Logs exit status and the tail of stderr for diagnosis (never file contents or names)."""
    tail = " | ".join((result.stderr or b"")[-300:].decode("utf-8", "replace").splitlines())
    log.warning("%s failed: exit=%s stderr=%s", engine, result.returncode, tail)


def soffice_binary() -> str | None:
    if settings.soffice_path:
        return settings.soffice_path
    return shutil.which("soffice") or shutil.which("libreoffice")


def office_to_pdf(src: Path, workdir: Path, *, html: bool = False) -> Path:
    """Converts an office/HTML file with LibreOffice in headless mode.

    A fresh LibreOffice profile per job allows concurrent conversions and
    keeps jobs isolated. Macros are never executed in headless conversion.
    """
    binary = soffice_binary()
    if not binary:
        raise ConversionError("LibreOffice is not installed on this server, so this conversion is unavailable.", 503)
    out = workdir / "out"
    out.mkdir()
    profile = (workdir / "profile").as_uri()
    cmd = [
        binary,
        "--headless",
        "--norestore",
        "--nologo",
        "--nodefault",
        "--nolockcheck",
        "--nofirststartwizard",
        f"-env:UserInstallation={profile}",
    ]
    if html:
        cmd += ["--infilter=HTML (StarWriter)", "--convert-to", "pdf:writer_pdf_Export"]
    else:
        cmd += ["--convert-to", "pdf"]
    cmd += ["--outdir", str(out), str(src)]
    result = run(cmd, cwd=workdir, timeout=settings.convert_timeout, mem_mb=2048)
    produced = list(out.glob("*.pdf"))
    if result.returncode != 0 or not produced or produced[0].stat().st_size == 0:
        _log_failure("libreoffice", result)
        raise ConversionError("LibreOffice could not convert this document. It may be corrupted, password-protected or use an unsupported feature.")
    return produced[0]


def pdf_page_count(src: Path) -> int:
    import fitz

    try:
        with fitz.open(src) as doc:
            if doc.needs_pass:
                raise ConversionError("This PDF is password-protected. Unlock it first with the Unlock PDF tool.")
            return doc.page_count
    except ConversionError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ConversionError("This file could not be read as a PDF. It may be corrupted.") from exc


def pdf_to_docx(src: Path, workdir: Path) -> Path:
    dst = workdir / "output.docx"
    result = run_python_worker("pdf2docx_worker", [str(src), str(dst)], cwd=workdir, timeout=settings.convert_timeout)
    if result.returncode == 3:
        raise ConversionError("This PDF is password-protected. Unlock it first with the Unlock PDF tool.")
    if result.returncode != 0 or not dst.exists():
        _log_failure("pdf2docx", result)
        raise ConversionError("This PDF could not be converted to Word. It may be corrupted or have an unusual structure.")
    return dst


def pdf_to_xlsx(src: Path, workdir: Path) -> Path:
    dst = workdir / "output.xlsx"
    result = run_python_worker("pdf2xlsx_worker", [str(src), str(dst)], cwd=workdir, timeout=settings.convert_timeout)
    if result.returncode == 3:
        raise ConversionError("This PDF is password-protected. Unlock it first with the Unlock PDF tool.")
    if result.returncode == 5:
        raise ConversionError("No tables were found in this PDF. Table extraction needs a text-based PDF (not a scan) with clearly aligned or ruled tables.")
    if result.returncode != 0 or not dst.exists():
        _log_failure("pdfplumber", result)
        raise ConversionError("Tables could not be extracted from this PDF.")
    return dst


# ------------------------------------------------------------------- HTML

_ALLOWED_TAGS = {
    "a", "abbr", "b", "blockquote", "br", "caption", "code", "col", "colgroup", "dd", "del", "div", "dl", "dt", "em",
    "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "kbd", "li", "mark", "ol", "p",
    "pre", "q", "s", "small", "span", "strong", "sub", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul",
}
_ALLOWED_ATTRS = {
    "*": {"style", "class", "id", "title", "lang", "dir", "align"},
    "a": {"href"},
    "img": {"src", "alt", "width", "height"},
    "td": {"colspan", "rowspan"},
    "th": {"colspan", "rowspan", "scope"},
    "col": {"span", "width"},
    "table": {"border", "cellpadding", "cellspacing", "width"},
}
_BAD_CSS = ("url(", "@import", "expression(", "behavior", "-moz-binding", "javascript:")


def _attr_filter(tag: str, attr: str, value: str) -> str | None:
    if attr == "style" and any(b in value.lower().replace(" ", "") for b in _BAD_CSS):
        return None
    if tag == "img" and attr == "src" and not value.lower().startswith("data:image/"):
        return None  # remote images would make the server fetch arbitrary URLs
    return value


def sanitize_html(raw: str) -> str:
    """Removes scripts, external resources and anything that could make the
    renderer fetch URLs (SSRF) — only inline styles and data: images remain."""
    body = nh3.clean(
        raw,
        tags=_ALLOWED_TAGS,
        attributes=_ALLOWED_ATTRS,
        url_schemes={"data", "http", "https", "mailto"},
        attribute_filter=_attr_filter,
        link_rel="noopener noreferrer",
        strip_comments=True,
    )
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>{body}</body></html>'
