import { test, expect } from "@playwright/test";
import { addFiles, fixture, openTool, readDownload, runAndDownload } from "./helpers";

// These tests download the ffmpeg.wasm core (~31 MB) from jsDelivr on first use.
test.describe.configure({ mode: "serial", timeout: 300_000 });

const isMp3 = (b: Buffer) => b.subarray(0, 3).toString() === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);

test.describe("audio & video (ffmpeg.wasm)", () => {
  test("WAV to MP3", async ({ page }) => {
    await openTool(page, "audio-converter");
    await addFiles(page, [fixture("tone.wav")]);
    const d = await runAndDownload(page, "Convert audio", 240_000);
    expect(d.suggestedFilename()).toBe("tone.mp3");
    expect(isMp3(await readDownload(d))).toBe(true);
  });

  test("MP3 to WAV", async ({ page }) => {
    await openTool(page, "audio-converter");
    await addFiles(page, [fixture("tone.mp3")]);
    await page.getByLabel("Convert to").selectOption("wav");
    const d = await runAndDownload(page, "Convert audio", 240_000);
    const b = await readDownload(d);
    expect(b.subarray(8, 12).toString()).toBe("WAVE");
  });

  test("MP4 to MP3", async ({ page }) => {
    await openTool(page, "mp4-to-mp3");
    await addFiles(page, [fixture("clip.mp4")]);
    const d = await runAndDownload(page, "Convert to MP3", 240_000);
    expect(isMp3(await readDownload(d))).toBe(true);
  });

  test("Video to GIF", async ({ page }) => {
    await openTool(page, "video-to-gif");
    await addFiles(page, [fixture("clip.mp4")]);
    await page.getByLabel("Length").fill("2");
    const d = await runAndDownload(page, "Create GIF", 240_000);
    expect((await readDownload(d)).subarray(0, 6).toString()).toBe("GIF89a");
  });

  test("Trim audio produces a shorter file", async ({ page }) => {
    await openTool(page, "trim-audio");
    await addFiles(page, [fixture("tone.wav")]);
    const end = page.getByLabel("End", { exact: true });
    await expect(end).not.toHaveValue("0:00");
    await end.fill("1.5");
    await end.blur();
    await page.getByRole("button", { name: "Trim audio", exact: true }).click();
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 240_000 }), page.getByRole("button", { name: /^Download$/ }).click({ timeout: 240_000 })]);
    const b = await readDownload(d);
    expect(b.subarray(8, 12).toString()).toBe("WAVE");
    expect(b.length).toBeLessThan(132_344 * 0.7);
  });

  test("cancelling a conversion stops it", async ({ page }) => {
    await openTool(page, "compress-video");
    await addFiles(page, [fixture("clip.mp4")]);
    await page.getByRole("button", { name: "Compress video", exact: true }).click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("Cancelled").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Compress video", exact: true })).toBeEnabled();
  });
});
