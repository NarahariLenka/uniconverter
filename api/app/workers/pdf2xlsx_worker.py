"""Child process: extract tables from a PDF into an XLSX workbook.

Uses pdfplumber (MIT). Ruled tables are detected first; if a page has
none, a text-alignment strategy is tried. Each page with data becomes a
sheet. Exit codes: 0 ok, 3 encrypted, 4 failed, 5 no tables found.
"""
import re
import sys

ILLEGAL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def clean(v):
    if v is None:
        return None
    s = ILLEGAL.sub("", str(v)).strip()
    if re.fullmatch(r"-?\d{1,15}", s):
        return int(s)
    if re.fullmatch(r"-?\d{1,15}\.\d{1,10}", s):
        return float(s)
    # Prevent spreadsheet formula injection from PDF content.
    if s[:1] in ("=", "+", "-", "@") and not re.fullmatch(r"-?\d[\d.,]*", s):
        s = "'" + s
    return s


def main() -> int:
    src, dst = sys.argv[1], sys.argv[2]
    import pdfplumber
    from openpyxl import Workbook
    from openpyxl.styles import Font
    from pdfminer.pdfdocument import PDFPasswordIncorrect, PDFEncryptionError

    try:
        pdf = pdfplumber.open(src)
    except (PDFPasswordIncorrect, PDFEncryptionError):
        return 3
    except Exception as exc:  # noqa: BLE001
        print(exc, file=sys.stderr)
        return 4
    wb = Workbook()
    wb.remove(wb.active)
    found = 0
    with pdf:
        for n, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables()
            if not tables:
                tables = page.extract_tables({"vertical_strategy": "text", "horizontal_strategy": "text", "min_words_vertical": 2})
                tables = [t for t in tables if len(t) >= 2 and max((len(r) for r in t), default=0) >= 2]
            if not tables:
                continue
            ws = wb.create_sheet(f"Page {n}")
            row = 1
            for t_index, table in enumerate(tables):
                if t_index:
                    row += 1
                for r in table:
                    for c, value in enumerate(r, start=1):
                        ws.cell(row=row, column=c, value=clean(value))
                    if r is table[0]:
                        for c in range(1, len(r) + 1):
                            ws.cell(row=row, column=c).font = Font(bold=True)
                    row += 1
                found += 1
            for col in ws.columns:
                width = max((len(str(c.value)) for c in col if c.value is not None), default=8)
                ws.column_dimensions[col[0].column_letter].width = min(60, max(8, width + 2))
    if not found:
        return 5
    wb.save(dst)
    return 0


if __name__ == "__main__":
    sys.exit(main())
