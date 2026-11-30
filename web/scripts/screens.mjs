// Usage: node scripts/screens.mjs <baseUrl> <outDir> <prefix>
import { chromium } from "@playwright/test";
const [base, out, prefix] = process.argv.slice(2);
const b = await chromium.launch();
for (const [vname, vp] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
  for (const theme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: theme });
    await ctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
    const p = await ctx.newPage();
    for (let i = 0; i < 3; i++) { try { await p.goto(base, { waitUntil: "networkidle", timeout: 60000 }); break; } catch { } }
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/${prefix}-home-${vname}-${theme}.png`, fullPage: vname === "desktop" ? false : false });
    await p.screenshot({ path: `${out}/${prefix}-home-${vname}-${theme}-full.png`, fullPage: true });
    await ctx.close();
  }
}
await b.close();
console.log("screenshots done");
