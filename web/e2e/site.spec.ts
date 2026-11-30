import { test, expect } from "@playwright/test";

test.describe("site shell", () => {
  test("landing page renders key sections and links work", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/UniConvert/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Every file");
    await expect(page.getByRole("heading", { name: "Popular right now" })).toBeVisible();
    await page.getByRole("link", { name: "Explore all tools" }).click();
    await expect(page).toHaveURL(/\/tools$/);
    await expect(page.getByRole("heading", { level: 1, name: "All tools" })).toBeVisible();
  });

  test("hero search finds and opens a tool with the keyboard", async ({ page }) => {
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Search for a tool" });
    await box.fill("pdf to word");
    await expect(page.getByRole("option").first()).toContainText("PDF to Word");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/tools\/pdf-to-word$/);
  });

  test("command palette opens with Ctrl+K and navigates", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const input = page.getByPlaceholder(/Search 45\+ tools/);
    await expect(input).toBeVisible();
    await input.fill("heic");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/tools\/heic-to-jpg$/);
  });

  test("theme toggle switches to dark and persists", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    // system -> light -> dark
    const toggle = page.getByRole("button", { name: /^Theme:/ });
    await toggle.click();
    await expect(html).toHaveClass(/light/);
    await toggle.click();
    await expect(html).toHaveClass(/dark/);
    await page.reload();
    await expect(html).toHaveClass(/dark/);
  });

  test("favourites and filters work and persist locally", async ({ page }) => {
    await page.goto("/tools");
    await page.getByRole("button", { name: "Add Merge PDF to favourites" }).click();
    await page.getByRole("button", { name: /Favourites/ }).click();
    await expect(page.getByRole("main").getByRole("link", { name: "Merge PDF", exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: /Favourites/ }).click();
    await expect(page.getByRole("main").getByRole("link", { name: "Merge PDF", exact: true })).toBeVisible();
    await page.getByLabel("Filter tools").fill("zzzz-no-match");
    await expect(page.getByText("No tools match")).toBeVisible();
  });

  test("category, legal and 404 pages", async ({ page }) => {
    await page.goto("/category/image");
    await expect(page.getByRole("heading", { level: 1, name: "Images" })).toBeVisible();
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1, name: "Terms of Use" })).toBeVisible();
    const res = await page.goto("/tools/does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("This page doesn't exist")).toBeVisible();
  });

  test("SEO endpoints and security headers", async ({ request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBeTruthy();
    expect(await sitemap.text()).toContain("/tools/merge-pdf");
    const robots = await request.get("/robots.txt");
    expect(await robots.text()).toContain("Sitemap:");
    const home = await request.get("/");
    const h = home.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-powered-by"]).toBeUndefined();
    const html = await home.text();
    expect(html).toContain('rel="canonical"');
    expect(html).toContain("application/ld+json");
    expect(html).toContain('property="og:title"');
  });

  test("server tools explain when no backend is configured", async ({ page }) => {
    test.skip(!!process.env.NEXT_PUBLIC_API_URL, "backend configured");
    await page.goto("/tools/word-to-pdf");
    await expect(page.getByText(/isn.t connected to this deployment/)).toBeVisible();
  });
});
