/**
 * Full-stack tests: the website + the processing API, driven through the UI.
 * Every test verifies the downloaded file's contents.
 *
 *   Local:      E2E_FULLSTACK=1 npx playwright test e2e/fullstack.spec.ts
 *   Production: E2E_FULLSTACK=1 E2E_BASE_URL=https://uniconverter-app.vercel.app npx playwright test e2e/fullstack.spec.ts --workers=1
 *
 * Run with one worker: the API's free plan processes one job at a time and rate-limits per IP.
 */
import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { PDFDocument, rgb, StandardFonts } from "@cantoo/pdf-lib";
import { addFiles, fixture, makePdf, openTool, readDownload, runAndDownload } from "./helpers";

test.skip(!process.env.E2E_FULLSTACK, "set E2E_FULLSTACK=1 with the API running");
test.describe.configure({ mode: "serial", timeout: 420_000 });

/** Extracts all text from a PDF with pdf.js (Node build). */
async function pdfText(buf: Buffer): Promise<{ pages: number; text: string }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), useWorkerFetch: false });
  const doc = await task.promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    text += c.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  const pages = doc.numPages;
  await task.destroy();
  return { pages, text };
}

async function tablePdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Quarterly sales", { x: 72, y: 780, size: 14, font });
  const rows = [
    ["Region", "Q1", "Q2"],
    ["North", "120", "140"],
    ["South", "98", "101"],
  ];
  rows.forEach((row, r) =>
    row.forEach((val, c) => {
      const x = 72 + c * 140;
      const y = 740 - r * 24;
      page.drawRectangle({ x, y, width: 140, height: 24, borderColor: rgb(0, 0, 0), borderWidth: 0.8 });
      page.drawText(val, { x: x + 6, y: y + 7, size: 11, font });
    }),
  );
  return { name: "sales.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

/** Waits for the (possibly sleeping) API to report online. */
async function waitForServer(page: Page) {
  await expect(page.getByText("Processing server online")).toBeVisible({ timeout: 150_000 });
}

test("server status shows online", async ({ page }) => {
  await openTool(page, "pdf-to-word");
  await waitForServer(page);
});

for (const [slug, file, cta, expected] of [
  ["word-to-pdf", "report.docx", "Convert to PDF", ["Quarterly report", "Revenue grew"]],
  ["excel-to-pdf", "book.xlsx", "Convert to PDF", ["Region", "North"]],
  ["powerpoint-to-pdf", "deck.pptx", "Convert to PDF", ["UniConvert deck", "Second slide"]],
] as const) {
  test(`${slug}: real PDF with the document's text`, async ({ page }) => {
    await openTool(page, slug);
    await waitForServer(page);
    await addFiles(page, [fixture(file)]);
    const d = await runAndDownload(page, cta, 300_000);
    expect(d.suggestedFilename()).toMatch(/\.pdf$/);
    const buf = await readDownload(d);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    const { pages, text } = await pdfText(buf);
    expect(pages).toBeGreaterThan(0);
    for (const e of expected) expect(text).toContain(e);
  });
}

test("html-to-pdf: renders content and strips scripts", async ({ page }) => {
  await openTool(page, "html-to-pdf");
  await waitForServer(page);
  await addFiles(page, [fixture("page.html")]);
  const d = await runAndDownload(page, "Convert to PDF", 300_000);
  const { text } = await pdfText(await readDownload(d));
  expect(text).toContain("Hello");
  expect(text).toContain("Inline style kept");
  expect(text).not.toContain("alert");
});

test("pdf-to-word: editable DOCX containing the PDF's text", async ({ page }) => {
  await openTool(page, "pdf-to-word");
  await waitForServer(page);
  await addFiles(page, [await makePdf(2, "Server")]);
  const d = await runAndDownload(page, "Convert to Word", 300_000);
  expect(d.suggestedFilename()).toBe("server.docx");
  const zip = await JSZip.loadAsync(await readDownload(d));
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toContain("Server page 1");
  expect(xml).toContain("Server page 2");
});

test("pdf-to-excel: table cells extracted into XLSX", async ({ page }) => {
  await openTool(page, "pdf-to-excel");
  await waitForServer(page);
  await addFiles(page, [await tablePdf()]);
  const d = await runAndDownload(page, "Convert to Excel", 300_000);
  const wb = XLSX.read(await readDownload(d));
  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
  const flat = rows.map((r) => r.filter((v) => v !== undefined && v !== ""));
  expect(flat).toContainEqual(["Region", "Q1", "Q2"]);
  expect(flat).toContainEqual(["North", 120, 140]);
});

test("pdf-to-excel: clear message when no tables exist", async ({ page }) => {
  await openTool(page, "pdf-to-excel");
  await waitForServer(page);
  await addFiles(page, [await makePdf(1, "Plain")]);
  await page.getByRole("button", { name: "Convert to Excel", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No tables were found" })).toBeVisible({ timeout: 240_000 });
});

test("downloader: YouTube non-CC video is refused with official alternatives", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expect(page.getByText("YouTube. Hosted requests have been refused for some videos.")).toBeVisible();
  await page.getByRole("button", { name: "Analyse" }).click();
  // Cloud IPs are sometimes blocked by YouTube; either outcome must be honest and offer no download.
  const refused = page.getByText("Download not available for this video");
  const blockedByPlatform = page.getByRole("alert").filter({ hasText: /refus|sign|verification|unavailable|could not be retrieved|restrict|too many requests/i });
  await expect(refused.or(blockedByPlatform).first()).toBeVisible({ timeout: 180_000 });
  await expect(page.getByRole("link", { name: /YouTube Studio or Takeout/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Download$/ })).toHaveCount(0);
});

test("downloader: private network URLs are rejected", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("http://169.254.169.254/latest/meta-data/video.mp4");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /private or local network/ })).toBeVisible({ timeout: 180_000 });
});

test("downloader: permitted video downloads as a real MP4", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Download permitted")).toBeVisible({ timeout: 180_000 });
  await expect(page.getByRole("heading", { name: "Big Buck Bunny 4K" })).toBeVisible();
  await page.getByText("MP4 · 240p").click();
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 360_000 }), page.getByRole("button", { name: /^Download$/ }).click()]);
  expect(d.suggestedFilename()).toMatch(/\.mp4$/);
  const b = await readDownload(d);
  expect(b.subarray(4, 8).toString()).toBe("ftyp");
  expect(b.length).toBeGreaterThan(1_000_000);
  await expect(page.getByText("Saved to your downloads folder.")).toBeVisible();
});

test("downloader: audio-only MP3", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Download permitted")).toBeVisible({ timeout: 180_000 });
  await page.getByText("Audio only · MP3").click();
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 360_000 }), page.getByRole("button", { name: /^Download$/ }).click()]);
  expect(d.suggestedFilename()).toMatch(/\.mp3$/);
  expect((await readDownload(d)).subarray(0, 3).toString()).toBe("ID3");
});

test("downloader: cancel stops a running download", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Download permitted")).toBeVisible({ timeout: 180_000 });
  await page.getByText("MP4 · 480p").click();
  await page.getByRole("button", { name: /^Download$/ }).click();
  await page.getByRole("button", { name: "Cancel download" }).click({ timeout: 60_000 });
  await expect(page.getByText("Download cancelled")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: /^Download$/ })).toBeVisible();
});
