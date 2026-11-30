/**
 * Full-stack tests: require the API running and the site built with
 * NEXT_PUBLIC_API_URL pointing at it. Skipped otherwise.
 *   E2E_FULLSTACK=1 npx playwright test e2e/fullstack.spec.ts
 */
import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { addFiles, makePdf, openTool, readDownload, runAndDownload } from "./helpers";

test.skip(!process.env.E2E_FULLSTACK, "set E2E_FULLSTACK=1 with the API running");
test.describe.configure({ timeout: 300_000 });

test("server status shows online", async ({ page }) => {
  await openTool(page, "pdf-to-word");
  await expect(page.getByText("Processing server online")).toBeVisible();
});

test("PDF to Word via the API", async ({ page }) => {
  await openTool(page, "pdf-to-word");
  await addFiles(page, [await makePdf(2, "Server")]);
  const d = await runAndDownload(page, "Convert to Word", 180_000);
  expect(d.suggestedFilename()).toBe("server.docx");
  const zip = await JSZip.loadAsync(await readDownload(d));
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toContain("Server page 1");
});

test("server errors are shown clearly (no tables found)", async ({ page }) => {
  await openTool(page, "pdf-to-excel");
  await addFiles(page, [await makePdf(1, "Plain")]);
  await page.getByRole("button", { name: "Convert to Excel", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No tables were found" })).toBeVisible({ timeout: 120_000 });
});

test("downloader: YouTube non-CC video is refused with official alternatives", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expect(page.getByText("YouTube", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Download not available for this video")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("link", { name: /YouTube Premium offline downloads/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Download$/ })).toHaveCount(0);
});

test("downloader: private network URLs are rejected", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("http://169.254.169.254/latest/meta-data/video.mp4");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /private or local network/ })).toBeVisible({ timeout: 60_000 });
});

test("downloader: Wikimedia Commons video downloads as audio with progress", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Download permitted")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "Big Buck Bunny 4K" })).toBeVisible();
  await page.getByText("Audio only · MP3").click();
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 240_000 }), page.getByRole("button", { name: /^Download$/ }).click()]);
  expect(d.suggestedFilename()).toMatch(/\.mp3$/);
  const b = await readDownload(d);
  expect(b.subarray(0, 3).toString()).toBe("ID3");
  await expect(page.getByText("Saved to your downloads folder.")).toBeVisible();
});

test("downloader: cancel stops a running download", async ({ page }) => {
  await openTool(page, "video-downloader");
  await page.getByLabel("Video link").fill("https://commons.wikimedia.org/wiki/File:Big_Buck_Bunny_4K.webm");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Download permitted")).toBeVisible({ timeout: 90_000 });
  await page.getByText("MP4 · 480p").click();
  await page.getByRole("button", { name: /^Download$/ }).click();
  await page.getByRole("button", { name: "Cancel download" }).click();
  await expect(page.getByText("Download cancelled")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Download$/ })).toBeVisible();
});
