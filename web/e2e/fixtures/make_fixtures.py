"""Generates realistic test fixtures for the end-to-end suite.

Run: python e2e/fixtures/make_fixtures.py
Requires: Pillow, openpyxl, python-docx, python-pptx, imageio-ffmpeg (dev-only).
"""
from __future__ import annotations

import subprocess
import wave
import math
import struct
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import openpyxl
import docx

OUT = Path(__file__).parent / "files"
OUT.mkdir(exist_ok=True)


def font(size: int):
    for name in ("arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def make_images() -> None:
    img = Image.new("RGB", (1200, 800), "#f3efe8")
    d = ImageDraw.Draw(img)
    d.rectangle((80, 80, 1120, 720), outline="#e8492a", width=12)
    d.text((140, 330), "UniConvert test image", fill="#0e1014", font=font(72))
    img.save(OUT / "photo.jpg", quality=92)
    rgba = Image.new("RGBA", (640, 480), (0, 0, 0, 0))
    d = ImageDraw.Draw(rgba)
    d.ellipse((80, 40, 560, 440), fill=(232, 73, 42, 220))
    rgba.save(OUT / "logo.png")
    img.save(OUT / "photo.webp", quality=85)
    # A "scanned page" for OCR: black text on white, 300-DPI-like size.
    scan = Image.new("RGB", (1700, 600), "white")
    d = ImageDraw.Draw(scan)
    d.text((80, 120), "The quick brown fox jumps", fill="black", font=font(96))
    d.text((80, 300), "over the lazy dog 2026", fill="black", font=font(96))
    scan.save(OUT / "scan.png")
    # Not an image at all, but named like one.
    (OUT / "fake.jpg").write_bytes(b"MZ\x90\x00this is not an image" * 20)


def make_office() -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sales"
    ws.append(["Region", "Q1", "Q2"])
    ws.append(["North", 120, 140])
    ws.append(["Søuth", 98.5, 101])
    ws2 = wb.create_sheet("Notes")
    ws2.append(["Café", "naïve"])
    wb.save(OUT / "book.xlsx")

    document = docx.Document()
    document.add_heading("Quarterly report", level=1)
    document.add_paragraph("Revenue grew by twelve percent in the third quarter.")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Metric"
    table.cell(0, 1).text = "Value"
    table.cell(1, 0).text = "Users"
    table.cell(1, 1).text = "4200"
    document.save(OUT / "report.docx")

    from pptx import Presentation

    deck = Presentation()
    for title, body in (("UniConvert deck", "Slide one body text"), ("Second slide", "Quarterly numbers up 12%")):
        slide = deck.slides.add_slide(deck.slide_layouts[1])
        slide.shapes.title.text = title
        slide.placeholders[1].text = body
    deck.save(OUT / "deck.pptx")

    (OUT / "data.csv").write_text("name;age;city\nAda;36;London\nLinus;54;Portland\n", encoding="utf-8")
    (OUT / "notes.txt").write_text(
        "Hello from UniConvert.\n\nUnicode: Ελληνικά, кириллица, naïve café.\n" + ("Lorem ipsum dolor sit amet. " * 400),
        encoding="utf-8",
    )
    (OUT / "page.html").write_text(
        "<html><head><title>T</title><script>alert(1)</script></head><body><h1>Hello</h1>"
        '<img src="http://169.254.169.254/latest/meta-data/"><p style="color:red">Inline style kept</p></body></html>',
        encoding="utf-8",
    )


def make_media() -> None:
    import imageio_ffmpeg

    ff = imageio_ffmpeg.get_ffmpeg_exe()
    rate = 22050
    with wave.open(str(OUT / "tone.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        frames = b"".join(struct.pack("<h", int(12000 * math.sin(2 * math.pi * 440 * i / rate))) for i in range(rate * 3))
        w.writeframes(frames)
    subprocess.run(
        [ff, "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=15:duration=4",
         "-f", "lavfi", "-i", "sine=frequency=440:duration=4", "-c:v", "libx264", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-shortest", str(OUT / "clip.mp4")],
        check=True,
    )
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", str(OUT / "tone.wav"), "-c:a", "libmp3lame", "-b:a", "128k", str(OUT / "tone.mp3")], check=True)


if __name__ == "__main__":
    make_images()
    make_office()
    make_media()
    print("fixtures written to", OUT)
