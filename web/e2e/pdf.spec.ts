import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { PDFDocument } from "@cantoo/pdf-lib";
import { addFiles, fixture, makePdf, openTool, pdfPages, readDownload, runAndDownload } from "./helpers";

test.describe("PDF toolkit", () => {
  test("merge: two PDFs, reorder, custom name", async ({ page }) => {
    await openTool(page, "merge-pdf");
    await addFiles(page, [await makePdf(2, "Alpha"), await makePdf(3, "Beta")]);
    await expect(page.getByRole("list", { name: "Selected files" }).getByRole("listitem")).toHaveCount(2);
    // Keyboard reorder: move Beta above Alpha.
    const handle = page.getByRole("button", { name: /Reorder beta\.pdf/ });
    await handle.focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(250);
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(250);
    await page.keyboard.press("Space");
    await page.waitForTimeout(250);
    await expect(page.getByRole("list", { name: "Selected files" }).getByRole("listitem").first()).toContainText("beta.pdf");
    await page.getByLabel("Output file name").fill("combined report");
    const d = await runAndDownload(page, "Merge PDFs");
    expect(d.suggestedFilename()).toBe("combined report.pdf");
    const buf = await readDownload(d);
    const doc = await PDFDocument.load(buf);
    expect(doc.getPageCount()).toBe(5);
  });

  test("merge requires at least two files", async ({ page }) => {
    await openTool(page, "merge-pdf");
    await addFiles(page, [await makePdf(1, "Solo")]);
    await expect(page.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
    await expect(page.getByText("Add at least 2 files")).toBeVisible();
  });

  test("rejects a non-PDF disguised as PDF", async ({ page }) => {
    await openTool(page, "merge-pdf");
    await addFiles(page, [{ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ\x90\x00 not a pdf at all") }]);
    await expect(page.getByText(/not a supported file type/)).toBeVisible();
  });

  test("split every page into a ZIP", async ({ page }) => {
    await openTool(page, "split-pdf");
    await addFiles(page, [await makePdf(3, "Split")]);
    await page.getByText("Every page", { exact: true }).click();
    const d = await runAndDownload(page, "Split PDF");
    const zip = await JSZip.loadAsync(await readDownload(d));
    expect(Object.keys(zip.files).sort()).toEqual(["split-page-1.pdf", "split-page-2.pdf", "split-page-3.pdf"]);
  });

  test("split shows a clear error for out-of-range input", async ({ page }) => {
    await openTool(page, "split-pdf");
    await addFiles(page, [await makePdf(2, "Short")]);
    await page.getByLabel("Ranges", { exact: true }).fill("1-9");
    await page.getByRole("button", { name: "Split PDF", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "out of range" })).toBeVisible();
  });

  test("protect then unlock round-trip", async ({ page }) => {
    await openTool(page, "protect-pdf");
    await addFiles(page, [await makePdf(2, "Secret")]);
    await page.getByLabel("Password", { exact: true }).fill("correct horse");
    await page.getByLabel("Confirm password").fill("correct horse");
    const d = await runAndDownload(page, "Protect PDF");
    const locked = await readDownload(d);
    await expect(PDFDocument.load(locked)).rejects.toThrow();
    expect(await pdfPages(locked, "correct horse")).toBe(2);

    await openTool(page, "unlock-pdf");
    await addFiles(page, [{ name: "locked.pdf", mimeType: "application/pdf", buffer: locked }]);
    await page.getByLabel("Current password").fill("wrong");
    await page.getByRole("button", { name: "Unlock PDF", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: /password/i })).toBeVisible();
    await page.getByLabel("Current password").fill("correct horse");
    const d2 = await runAndDownload(page, "Unlock PDF");
    expect(await pdfPages(await readDownload(d2))).toBe(2);
  });

  test("organize: delete and rotate pages visually", async ({ page }) => {
    await openTool(page, "organize-pdf");
    await addFiles(page, [await makePdf(3, "Org")]);
    await expect(page.getByRole("button", { name: "Remove page 2" })).toBeVisible();
    await page.getByRole("button", { name: "Remove page 2" }).click();
    await page.getByRole("button", { name: "Rotate page 1 right" }).click();
    await page.getByRole("button", { name: "Save PDF", exact: true }).click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download$/ }).click()]);
    const doc = await PDFDocument.load(await readDownload(d));
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
  });

  test("extract pages by typed range", async ({ page }) => {
    await openTool(page, "extract-pages");
    await addFiles(page, [await makePdf(5, "Ext")]);
    await page.getByPlaceholder("e.g. 1-3, 7, 10-").fill("2, 4-5");
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await expect(page.getByText("3 selected")).toBeVisible();
    await page.getByRole("button", { name: "Extract pages", exact: true }).click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download$/ }).click()]);
    expect(await pdfPages(await readDownload(d))).toBe(3);
  });

  test("watermark, page numbers and lossless compress produce valid PDFs", async ({ page }) => {
    for (const [slug, cta] of [
      ["watermark-pdf", "Add watermark"],
      ["add-page-numbers", "Add page numbers"],
      ["compress-pdf", "Compress PDF"],
    ] as const) {
      await openTool(page, slug);
      await addFiles(page, [await makePdf(2, "Stamp")]);
      const d = await runAndDownload(page, cta);
      expect(await pdfPages(await readDownload(d))).toBe(2);
    }
  });

  test("strong compression rasterises pages", async ({ page }) => {
    await openTool(page, "compress-pdf");
    await addFiles(page, [await makePdf(2, "Raster")]);
    await page.getByText("Strong", { exact: true }).click();
    const d = await runAndDownload(page, "Compress PDF");
    expect(await pdfPages(await readDownload(d))).toBe(2);
  });

  test("edit metadata", async ({ page }) => {
    await openTool(page, "edit-pdf-metadata");
    await addFiles(page, [await makePdf(1, "Meta")]);
    await expect(page.getByLabel("Title")).toHaveValue("Meta title");
    await page.getByLabel("Title").fill("New title");
    await page.getByLabel(/^Author/).fill("Grace Hopper");
    await page.getByRole("button", { name: "Save metadata" }).click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Download$/ }).click()]);
    const doc = await PDFDocument.load(await readDownload(d));
    expect(doc.getTitle()).toBe("New title");
    expect(doc.getAuthor()).toBe("Grace Hopper");
  });

  test("images to PDF and PDF to images", async ({ page }) => {
    await openTool(page, "images-to-pdf");
    await addFiles(page, [fixture("photo.jpg"), fixture("logo.png"), fixture("photo.webp")]);
    const d = await runAndDownload(page, "Create PDF");
    const pdf = await readDownload(d);
    expect(await pdfPages(pdf)).toBe(3);

    await openTool(page, "pdf-to-jpg");
    await addFiles(page, [{ name: "imgs.pdf", mimeType: "application/pdf", buffer: pdf }]);
    const d2 = await runAndDownload(page, "Convert to JPG");
    const zip = await JSZip.loadAsync(await readDownload(d2));
    const names = Object.keys(zip.files);
    expect(names).toHaveLength(3);
    const first = await zip.file(names[0])!.async("uint8array");
    expect([first[0], first[1], first[2]]).toEqual([0xff, 0xd8, 0xff]);
  });

  test("corrupted PDF shows a helpful error", async ({ page }) => {
    await openTool(page, "rotate-pdf");
    const good = await makePdf(2, "Broken");
    await addFiles(page, [{ name: "broken.pdf", mimeType: "application/pdf", buffer: good.buffer.subarray(0, 80) }]);
    await expect(page.getByRole("alert").or(page.getByText(/could not be opened|corrupted/i)).first()).toBeVisible();
  });
});
