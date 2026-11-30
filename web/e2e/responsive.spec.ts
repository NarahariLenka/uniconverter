import { test, expect } from "@playwright/test";
import { addFiles, makePdf, openTool, runAndDownload } from "./helpers";

test.describe("mobile", () => {
  test("mobile menu navigates and nothing overflows horizontally", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: /^PDF Toolkit/ }).click();
    await expect(page).toHaveURL(/\/category\/pdf$/);
  });

  test("a tool works end-to-end on a phone viewport", async ({ page }) => {
    await openTool(page, "merge-pdf");
    await addFiles(page, [await makePdf(1, "One"), await makePdf(1, "Two")]);
    const d = await runAndDownload(page, "Merge PDFs");
    expect(d.suggestedFilename()).toBe("merged.pdf");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
