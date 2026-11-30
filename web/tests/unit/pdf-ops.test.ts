import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "@cantoo/pdf-lib";
import * as ops from "@/lib/pdf/ops";

async function makePdf(pages: number, size: [number, number] = [300, 400]) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(size).drawText(`Page ${i + 1}`, { x: 20, y: 20 });
  return doc.save();
}
const pageCount = async (b: Uint8Array) => (await PDFDocument.load(b)).getPageCount();
const font = readFileSync(join(__dirname, "../../public/fonts/NotoSans-Regular.ttf"));
const fontBuf = font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength) as ArrayBuffer;

let three: Uint8Array;
let five: Uint8Array;
beforeAll(async () => {
  three = await makePdf(3);
  five = await makePdf(5);
});

describe("merge", () => {
  it("combines pages in the given order", async () => {
    const out = await ops.merge([three, five]);
    expect(await pageCount(out)).toBe(8);
  });
  it("requires two files", async () => {
    await expect(ops.merge([three])).rejects.toThrow(/at least two/);
  });
  it("reports which file is corrupted", async () => {
    await expect(ops.merge([three, new TextEncoder().encode("not a pdf")])).rejects.toThrow(/File 2/);
  });
  it("rejects a truncated PDF", async () => {
    await expect(ops.extractPages(three.slice(0, 60), [0])).rejects.toThrow();
  });
});

describe("page operations", () => {
  it("extracts selected pages", async () => {
    expect(await pageCount(await ops.extractPages(five, [0, 4]))).toBe(2);
  });
  it("deletes pages but refuses to delete all", async () => {
    expect(await pageCount(await ops.deletePages(five, [1, 2]))).toBe(3);
    await expect(ops.deletePages(three, [0, 1, 2])).rejects.toThrow(/at least one page/i);
  });
  it("rejects out-of-range indices", async () => {
    await expect(ops.extractPages(three, [7])).rejects.toThrow(/does not exist/);
  });
  it("organizes with reorder and rotation", async () => {
    const out = await ops.organize(three, [{ index: 2, rotation: 90 }, { index: 0 }]);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
    expect(doc.getPage(1).getRotation().angle).toBe(0);
  });
  it("rotates and normalises angles", async () => {
    const out = await ops.rotate(three, -90);
    const doc = await PDFDocument.load(out);
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([270, 270, 270]);
  });
});

describe("split", () => {
  it("splits each page", async () => {
    const parts = await ops.split(three, { kind: "each" });
    expect(parts.map((p) => p.label)).toEqual(["page-1", "page-2", "page-3"]);
  });
  it("splits every N pages", async () => {
    const parts = await ops.split(five, { kind: "every", size: 2 });
    expect(await Promise.all(parts.map((p) => pageCount(p.bytes)))).toEqual([2, 2, 1]);
  });
  it("splits by ranges", async () => {
    const parts = await ops.split(five, { kind: "ranges", ranges: [{ start: 1, end: 2 }, { start: 4, end: 5 }] });
    expect(parts.map((p) => p.label)).toEqual(["pages-1-2", "pages-4-5"]);
  });
});

describe("stamps", () => {
  it("adds page numbers", async () => {
    const out = await ops.addPageNumbers(three, { position: "bottom-center", format: "page-n-of-total", startAt: 1, fontSize: 10, margin: 20, color: "#333333" });
    expect(await pageCount(out)).toBe(3);
    expect(out.byteLength).toBeGreaterThan(three.byteLength);
  });
  it("adds a unicode watermark using the embedded font", async () => {
    const out = await ops.watermark(three, { text: "Конфиденциально — ČEŠTINA", fontSize: 40, opacity: 0.3, angle: 45, color: "#ff0000", layout: "tile" }, fontBuf);
    expect(await pageCount(out)).toBe(3);
  });
  it("rejects empty watermark", async () => {
    await expect(ops.watermark(three, { text: "  ", fontSize: 40, opacity: 0.3, angle: 45, color: "#ff0000", layout: "center" })).rejects.toThrow(/Enter watermark/);
  });
});

describe("security", () => {
  it("protects and unlocks with the right password only", async () => {
    const locked = await ops.protect(three, { userPassword: "s3cret!", allowPrinting: true, allowCopying: false, allowModifying: false });
    expect((await ops.getInfo(locked)).encrypted).toBe(true);
    await expect(ops.merge([locked, three])).rejects.toThrow(/password-protected/);
    await expect(ops.unlock(locked, "wrong")).rejects.toThrow();
    const unlocked = await ops.unlock(locked, "s3cret!");
    expect((await ops.getInfo(unlocked)).encrypted).toBe(false);
    expect(await pageCount(unlocked)).toBe(3);
  });
  it("refuses to unlock an unencrypted file", async () => {
    await expect(ops.unlock(three, "x")).rejects.toThrow(/not password-protected/);
  });
  it("enforces minimum password length", async () => {
    await expect(ops.protect(three, { userPassword: "ab", allowPrinting: true, allowCopying: true, allowModifying: true })).rejects.toThrow(/at least 4/);
  });
});

describe("metadata", () => {
  it("round-trips metadata", async () => {
    const out = await ops.writeMetadata(three, { title: "Report", author: "Ada", subject: "Q3", keywords: "a, b", creator: "UniConvert", producer: "UniConvert" });
    const m = await ops.readMetadata(out);
    expect(m).toMatchObject({ title: "Report", author: "Ada", subject: "Q3", pageCount: 3 });
    expect(m.keywords).toContain("a");
  });
});

describe("builders", () => {
  it("lays out long unicode text across pages", async () => {
    const text = Array.from({ length: 400 }, (_, i) => `Line ${i} — naïve façade Ελληνικά ${"x".repeat(i % 50)}`).join("\n");
    const out = await ops.textToPdf(text, fontBuf, { fontSize: 11, pageSize: "a4", margin: 50 });
    expect(await pageCount(out)).toBeGreaterThan(5);
  });
  it("builds a PDF from PNG images", async () => {
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0));
    const out = await ops.imagesToPdf([{ bytes: png, type: "png" }, { bytes: png, type: "png" }], { pageSize: "a4", orientation: "auto", margin: 20 });
    expect(await pageCount(out)).toBe(2);
  });
  it("optimises losslessly", async () => {
    expect(await pageCount(await ops.optimise(five))).toBe(5);
  });
});
