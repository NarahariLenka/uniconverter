import { expect, type Page, type Download } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "@cantoo/pdf-lib";

export const FIX = join(__dirname, "fixtures", "files");
export const fixture = (name: string) => join(FIX, name);

export async function makePdf(pages: number, label = "Doc"): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([400, 500]).drawText(`${label} page ${i + 1}`, { x: 40, y: 250, size: 24 });
  doc.setTitle(`${label} title`);
  return { name: `${label.toLowerCase()}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}

export async function pdfPages(buf: Buffer, password?: string) {
  const doc = await PDFDocument.load(buf, password !== undefined ? { password } : {});
  return doc.getPageCount();
}

export async function readDownload(d: Download): Promise<Buffer> {
  const p = await d.path();
  return readFileSync(p!);
}

/** Opens a tool and waits for its client UI to mount. */
export async function openTool(page: Page, slug: string) {
  await page.goto(`/tools/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export async function addFiles(page: Page, files: Parameters<Page["setInputFiles"]>[1]) {
  const input = page.locator('input[type="file"]').first();
  await input.waitFor({ state: "attached" });
  await input.setInputFiles(files);
}

/** Clicks the primary action and returns the single-file download. */
export async function runAndDownload(page: Page, cta: string | RegExp, timeout = 90_000): Promise<Download> {
  await page.getByRole("button", { name: cta, exact: typeof cta === "string" }).click();
  const results = page.getByRole("region", { name: /ready/i }).or(page.locator("#results-heading"));
  await expect(results.first()).toBeVisible({ timeout });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: /^Download$|Download all/ })
      .first()
      .click(),
  ]);
  return download;
}
