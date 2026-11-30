"""Child process: PDF -> DOCX with pdf2docx (MIT) on PyMuPDF (AGPL).

Usage: pdf2docx_worker <input.pdf> <output.docx>
Exit codes: 0 ok, 3 encrypted, 4 conversion failed.
"""
import sys


def main() -> int:
    src, dst = sys.argv[1], sys.argv[2]
    import fitz  # PyMuPDF
    from pdf2docx import Converter

    with fitz.open(src) as doc:
        if doc.needs_pass:
            return 3
    try:
        cv = Converter(src)
        try:
            cv.convert(dst, multi_processing=False)
        finally:
            cv.close()
    except Exception as exc:  # noqa: BLE001
        print(type(exc).__name__, str(exc)[:500], file=sys.stderr)
        return 4
    return 0


if __name__ == "__main__":
    sys.exit(main())
