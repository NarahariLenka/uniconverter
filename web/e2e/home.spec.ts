import { test, expect } from "@playwright/test";
import { fixture, makePdf } from "./helpers";

test.describe("homepage file finder", () => {
  test("suggests PDF tools for a PDF, detected by content", async ({ page }) => {
    await page.goto("/");
    const pdf = await makePdf(1, "Finder");
    await page.locator('input[type="file"]').first().setInputFiles({ ...pdf, name: "looks-like-an-image.jpg" });
    await expect(page.getByText(/^PDF document ·/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Merge PDF" }).first()).toBeVisible();
    await page.getByRole("link", { name: "PDF to Word" }).first().click();
    await expect(page).toHaveURL(/\/tools\/pdf-to-word$/);
  });

  test("suggests image tools for a PNG and explains unsupported files", async ({ page }) => {
    await page.goto("/");
    await page.locator('input[type="file"]').first().setInputFiles(fixture("logo.png"));
    await expect(page.getByText(/^PNG image ·/)).toBeVisible();
    await expect(page.getByRole("link", { name: "PNG to JPG" }).first()).toBeVisible();
    await page.getByRole("button", { name: "Try another file" }).click();
    await page.locator('input[type="file"]').first().setInputFiles(fixture("fake.jpg"));
    await expect(page.getByText(/isn't supported yet/)).toBeVisible();
  });
});

test.describe("cursor trail", () => {
  test("never blocks clicks", async ({ page }) => {
    await page.goto("/");
    const canvas = page.locator("canvas[aria-hidden='true']");
    await expect(canvas).toHaveCSS("pointer-events", "none");
    await page.mouse.move(100, 100);
    await page.getByRole("link", { name: "Explore all tools" }).click();
    await expect(page).toHaveURL(/\/tools$/);
  });

  test("draws nothing when reduced motion is requested", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/");
    for (let i = 0; i < 20; i++) await page.mouse.move(100 + i * 10, 300);
    const inked = await page.locator("canvas[aria-hidden='true']").evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) return true;
      return false;
    });
    expect(inked).toBe(false);
    await ctx.close();
  });
});
