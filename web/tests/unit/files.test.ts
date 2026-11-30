import { describe, it, expect } from "vitest";
import { sniffBytes, sanitizeFilename, dedupeNames, withExtension } from "@/lib/files";

const b = (...xs: number[]) => Uint8Array.from(xs);
const s = (str: string) => Uint8Array.from(str, (c) => c.charCodeAt(0));

describe("sniffBytes", () => {
  it("detects real formats regardless of extension", () => {
    expect(sniffBytes(s("%PDF-1.7\n"))).toBe("pdf");
    expect(sniffBytes(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(sniffBytes(b(0xff, 0xd8, 0xff, 0xe0))).toBe("jpeg");
    expect(sniffBytes(s("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("webp");
    expect(sniffBytes(s("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))).toBe("wav");
    expect(sniffBytes(s("\u0000\u0000\u0000\u0018ftypheic"))).toBe("heic");
    expect(sniffBytes(s("\u0000\u0000\u0000\u0018ftypisom"))).toBe("mp4");
    expect(sniffBytes(b(0x50, 0x4b, 0x03, 0x04))).toBe("zip");
    expect(sniffBytes(b(0x1a, 0x45, 0xdf, 0xa3))).toBe("webm");
    expect(sniffBytes(s("ID3\u0004"))).toBe("mp3");
    expect(sniffBytes(s("name,age\nada,36\n"))).toBe("text");
  });
  it("flags binary junk as unknown", () => {
    expect(sniffBytes(b(0x00, 0x01, 0x02, 0x03, 0x04))).toBe("unknown");
  });
  it("does not trust a PDF extension on an executable", () => {
    expect(sniffBytes(s("MZ\u0090\u0000\u0003\u0000\u0000\u0000"))).not.toBe("pdf");
  });
});

describe("sanitizeFilename", () => {
  it("strips paths and reserved characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\Users\\x\\a<b>c?.pdf")).toBe("abc.pdf");
    expect(sanitizeFilename("  ..hidden. ")).toBe("hidden");
  });
  it("falls back for empty or reserved names", () => {
    expect(sanitizeFilename("", "out")).toBe("out");
    expect(sanitizeFilename("CON.txt", "out")).toBe("out");
  });
  it("replaces extensions and dedupes", () => {
    expect(withExtension("report.final.docx", "pdf")).toBe("report.final.pdf");
    expect(dedupeNames(["a.pdf", "A.pdf", "a.pdf"])).toEqual(["a.pdf", "A (2).pdf", "a (3).pdf"]);
  });
});
