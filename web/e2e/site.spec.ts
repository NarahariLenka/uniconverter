import { test, expect } from "@playwright/test";

test.describe("site shell", () => {
  test("landing page renders key sections and links work", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/UniConvert/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Every file, beautifully handled.");
    await expect(page.getByRole("heading", { name: "Frequently used" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "All tools", level: 2 })).toBeVisible();
    await page.getByRole("link", { name: "Explore all tools" }).click();
    await expect(page).toHaveURL(/\/tools$/);
    await expect(page.getByRole("heading", { level: 1, name: "All tools" })).toBeVisible();
  });

  test("headline is one colour, one weight, not italic", async ({ page }) => {
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1 });
    expect(await h1.locator("*").count()).toBe(0); // no separately styled words
    const style = await h1.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { fontStyle: cs.fontStyle, family: cs.fontFamily };
    });
    expect(style.fontStyle).toBe("normal");
    expect(style.family).not.toMatch(/Instrument|Geist|Inter|Space Grotesk/);
  });

  test("only one search control on the homepage", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    await expect(page.getByRole("searchbox")).toHaveCount(0);
    await expect(page.locator('main input[type="search"], main input[type="text"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Search tools/ })).toHaveCount(1);
  });

  test("global search opens with Ctrl+K and from the header, and returns tools only", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const input = page.getByPlaceholder(/Search \d+ tools/);
    await expect(input).toBeVisible();
    for (const term of ["privacy", "terms", "theme", "dark mode", "home"]) {
      await input.fill(term);
      await expect(page.getByText(/No tool matches/)).toBeVisible();
    }
    await input.fill("");
    await expect(page.getByText(/Navigation/i)).toHaveCount(0);
    await expect(page.getByRole("option", { name: /Privacy policy|Terms of use|Switch to/ })).toHaveCount(0);
    await input.fill("heic");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/tools\/heic-to-jpg$/);
    await page.getByRole("button", { name: /Search tools/ }).first().click();
    await page.getByPlaceholder(/Search \d+ tools/).fill("merge");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/tools\/merge-pdf$/);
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

  test("favourites and category filters work and persist locally", async ({ page }) => {
    await page.goto("/tools");
    await page.getByRole("button", { name: "Favourites", exact: false }).first().click();
    await expect(page.getByText("No favourites yet")).toBeVisible();
    await page.getByRole("button", { name: /^All/ }).click();
    await page.getByRole("button", { name: "Add Merge PDF to favourites" }).click();
    await page.getByRole("button", { name: /^Favourites/ }).click();
    await expect(page.getByRole("main").getByRole("link", { name: "Merge PDF", exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: /^Favourites/ }).click();
    await expect(page.getByRole("main").getByRole("link", { name: "Merge PDF", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Images/ }).click();
    await expect(page.getByRole("main").getByRole("link", { name: "Crop Image", exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Merge PDF", exact: true })).toHaveCount(0);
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
