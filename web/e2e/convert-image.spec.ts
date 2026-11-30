import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { PDFDocument } from "@cantoo/pdf-lib";
import { addFiles, fixture, makePdf, openTool, readDownload, runAndDownload } from "./helpers";

const isJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8;
const isPng = (b: Buffer) => b.subarray(1, 4).toString() === "PNG";
const isWebp = (b: Buffer) => b.subarray(8, 12).toString() === "WEBP";
function pngSize(b: Buffer) {
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

test.describe("document conversion (in browser)", () => {
  test("Word to TXT extracts the text", async ({ page }) => {
    await openTool(page, "word-to-txt");
    await addFiles(page, [fixture("report.docx")]);
    const d = await runAndDownload(page, "Extract text");
    const text = (await readDownload(d)).toString("utf8");
    expect(text).toContain("Quarterly report");
    expect(text).toContain("Revenue grew");
    expect(text).toContain("4200");
  });

  test("CSV to Excel detects semicolons", async ({ page }) => {
    await openTool(page, "csv-to-excel");
    await addFiles(page, [fixture("data.csv")]);
    const d = await runAndDownload(page, "Convert to Excel");
    const wb = XLSX.read(await readDownload(d));
    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    expect(rows[0]).toEqual(["name", "age", "city"]);
    expect(rows[1]).toEqual(["Ada", 36, "London"]);
  });

  test("Excel to CSV creates one CSV per sheet", async ({ page }) => {
    await openTool(page, "excel-to-csv");
    await addFiles(page, [fixture("book.xlsx")]);
    const d = await runAndDownload(page, "Convert to CSV");
    const zip = await JSZip.loadAsync(await readDownload(d));
    expect(Object.keys(zip.files).sort()).toEqual(["book-Notes.csv", "book-Sales.csv"]);
    const sales = await zip.file("book-Sales.csv")!.async("string");
    expect(sales).toContain("Søuth,98.5,101");
  });

  test("TXT to PDF with Unicode text paginates", async ({ page }) => {
    await openTool(page, "txt-to-pdf");
    await addFiles(page, [fixture("notes.txt")]);
    const d = await runAndDownload(page, "Convert to PDF");
    const doc = await PDFDocument.load(await readDownload(d));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  test("PDF to PowerPoint builds a PPTX with one slide per page", async ({ page }) => {
    await openTool(page, "pdf-to-powerpoint");
    await addFiles(page, [await makePdf(3, "Slides")]);
    const d = await runAndDownload(page, "Convert to PowerPoint");
    const zip = await JSZip.loadAsync(await readDownload(d));
    expect(Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(3);
  });

  test("OCR recognises text in a scanned image", async ({ page }) => {
    test.setTimeout(240_000);
    await openTool(page, "ocr");
    await addFiles(page, [fixture("scan.png")]);
    await page.getByText("Text", { exact: true }).click();
    const d = await runAndDownload(page, "Recognise text", 200_000);
    const text = (await readDownload(d)).toString("utf8").toLowerCase();
    expect(text).toContain("quick brown fox");
  });
});

test.describe("image toolkit", () => {
  test("JPG to PNG", async ({ page }) => {
    await openTool(page, "jpg-to-png");
    await addFiles(page, [fixture("photo.jpg")]);
    const d = await runAndDownload(page, "Convert to PNG");
    expect(d.suggestedFilename()).toBe("photo.png");
    expect(isPng(await readDownload(d))).toBe(true);
  });

  test("PNG to JPG flattens transparency", async ({ page }) => {
    await openTool(page, "png-to-jpg");
    await addFiles(page, [fixture("logo.png")]);
    const d = await runAndDownload(page, "Convert to JPG");
    expect(isJpeg(await readDownload(d))).toBe(true);
  });

  test("Image to WebP", async ({ page }) => {
    await openTool(page, "convert-to-webp");
    await addFiles(page, [fixture("photo.jpg")]);
    const d = await runAndDownload(page, "Convert to WEBP");
    expect(isWebp(await readDownload(d))).toBe(true);
  });

  test("batch resize by pixels keeps aspect ratio and zips results", async ({ page }) => {
    await openTool(page, "resize-image");
    await addFiles(page, [fixture("photo.jpg"), fixture("logo.png")]);
    await page.getByText("Pixels", { exact: true }).click();
    await page.getByLabel("Width").fill("300");
    await page.getByLabel("Height").fill("0");
    const d = await runAndDownload(page, "Resize images");
    const zip = await JSZip.loadAsync(await readDownload(d));
    const png = Buffer.from(await zip.file(Object.keys(zip.files).find((n) => n.endsWith(".png"))!)!.async("uint8array"));
    expect(pngSize(png)).toEqual({ w: 300, h: 225 });
  });

  test("rotate image 90° swaps dimensions", async ({ page }) => {
    await openTool(page, "rotate-image");
    await addFiles(page, [fixture("logo.png")]);
    const d = await runAndDownload(page, "Rotate images");
    expect(pngSize(await readDownload(d))).toEqual({ w: 480, h: 640 });
  });

  test("compress image reports size and offers comparison", async ({ page }) => {
    await openTool(page, "compress-image");
    await addFiles(page, [fixture("photo.jpg")]);
    await page.getByRole("button", { name: "Compress images", exact: true }).click();
    await expect(page.getByRole("button", { name: /Compare photo/ })).toBeVisible();
    await page.getByRole("button", { name: /Compare photo/ }).click();
    await expect(page.getByRole("img", { name: "Before" })).toBeVisible();
  });

  test("crop to exact pixels", async ({ page }) => {
    await openTool(page, "crop-image");
    await addFiles(page, [fixture("logo.png")]);
    await page.getByRole("button", { name: "PNG", exact: true }).click();
    await page.getByLabel("Width (px)").fill("200");
    await page.getByLabel("Height (px)").fill("100");
    await page.getByLabel("X (px)").fill("10");
    await page.getByRole("button", { name: "Crop image", exact: true }).click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download$/ }).click()]);
    expect(pngSize(await readDownload(d))).toEqual({ w: 200, h: 100 });
  });

  test("rejects a file that only pretends to be an image", async ({ page }) => {
    await openTool(page, "compress-image");
    await addFiles(page, [fixture("fake.jpg")]);
    await expect(page.getByText(/not a supported file type/)).toBeVisible();
  });
});
