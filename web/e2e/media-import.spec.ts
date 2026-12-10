import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { addFiles, fixture, openTool, runAndDownload } from "./helpers";

test.skip(!process.env.NEXT_PUBLIC_API_URL, "Requires a build with an API URL to exercise mocked media requests.");

const tools = [
  "mp4-to-mp3", "audio-converter", "extract-audio", "compress-video",
  "trim-video", "trim-audio", "video-converter", "video-to-gif",
];

for (const slug of tools) {
  test(`${slug} accepts uploads and imported media`, async ({ page }) => {
    const filename = slug === "trim-audio" || slug === "audio-converter" ? "tone.wav" : "clip.mp4";
    const mime = filename.endsWith(".wav") ? "audio/wav" : "video/mp4";
    const action = page.getByRole("button", { name: /convert audio|convert to mp3|extract audio|compress video|trim video|trim audio|convert video|create gif/i });
    await page.route("**/api/media/inspect", (route) => route.fulfill({ json: {
      platform: { id: "direct", name: "Direct media link" },
      info: { title: filename, duration: 3, is_live: false },
      policy: { status: "attestation", reason: "Confirm permission." },
      formats: { heights: [], direct: { content_type: mime } },
    } }));
    await page.route("**/api/media/jobs", (route) => route.fulfill({ json: { id: "test-job" } }));
    await page.route("**/api/media/jobs/test-job", (route) => route.fulfill({
      json: { status: "ready", filename },
    }));
    await page.route("**/api/media/jobs/test-job/file", (route) => route.fulfill({
      path: fixture(filename), contentType: mime, headers: {
        "access-control-allow-origin": "*",
      },
    }));

    await openTool(page, slug);
    await addFiles(page, [fixture(filename)]);
    await expect(action).toBeEnabled();
    await page.reload();
    await page.getByRole("button", { name: "Paste URL", exact: true }).click();
    await page.getByLabel("Media URL").fill(`https://media.example.org/${filename}`);
    await expect(page.getByText(filename, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Import Media" })).toBeDisabled();
    await page.getByRole("checkbox", { name: /I own this media/ }).check();
    await page.getByRole("button", { name: "Import Media" }).click();
    await expect(action).toBeEnabled();
  });
}

test("media tool offers official export and upload after an inspection refusal", async ({ page }) => {
  await page.route("**/api/media/inspect", (route) => route.fulfill({
    status: 502,
    json: { detail: "The source website refused access from this server.", code: "source-access-restricted" },
  }));
  await openTool(page, "mp4-to-mp3");
  await page.getByRole("button", { name: "Paste URL", exact: true }).click();
  await page.getByLabel("Media URL").fill("https://youtu.be/abcdefghijk");
  await expect(page.getByRole("alert").filter({ hasText: "The source website refused access from this server." })).toBeVisible();
  await page.getByText("Media import help", { exact: true }).click();
  await expect(page.getByRole("link", { name: /YouTube Studio or Takeout/ })).toHaveAttribute("href", "https://support.google.com/youtube/answer/56100");
  await page.getByRole("button", { name: "Upload a file instead" }).click();
  await expect(page.getByRole("button", { name: "Upload File", exact: true })).toHaveAttribute("aria-pressed", "true");
  await addFiles(page, [fixture("clip.mp4")]);
  await expect(page.getByRole("button", { name: "Convert to MP3" })).toBeEnabled();
});

test("downloader shows a source refusal with optional help and upload", async ({ page }) => {
  await page.route("**/api/media/inspect", (route) => route.fulfill({
    status: 401,
    json: { detail: "This platform requires authentication.", code: "authentication-required" },
  }));
  await openTool(page, "video-downloader");
  await page.getByRole("textbox", { name: "Video link" }).fill("https://vm.tiktok.com/example/");
  await expect(page.getByRole("alert").filter({ hasText: "This platform requires authentication." })).toBeVisible();
  await expect(page.getByRole("link", { name: /creator-enabled Save video/ })).toBeHidden();
  await page.getByText("Download help and permissions", { exact: true }).click();
  await expect(page.getByRole("link", { name: /creator-enabled Save video/ })).toBeVisible();
  await page.getByRole("link", { name: "Upload a file in Video Converter" }).click();
  await expect(page.getByRole("button", { name: "Upload File", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("automatically inspects one canonical video, supports cancellation, and waits for download", async ({ page }) => {
  const urls: string[] = [];
  let jobs = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/media/inspect", async (route) => {
    urls.push(route.request().postDataJSON().url);
    if (urls.length === 1) await pending;
    await route.fulfill({ json: {
      ...downloaderInspection("Authorized video"),
      formats: { direct: null, heights: [480, 240], audio: true },
    } }).catch(() => {});
  });
  await page.route("**/api/media/jobs", (route) => {
    jobs++;
    return route.abort();
  });
  await openTool(page, "video-downloader");
  const input = page.getByRole("textbox", { name: "Video link" });
  await input.fill("https://www.youtube.com/playlist?list=RDabcdefghijk");
  await expect(page.getByText("Open a video in the playlist and paste its video link.")).toBeVisible();
  expect(urls).toHaveLength(0);
  await input.fill("https://music.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk&si=tracking");
  await expect.poll(() => urls.length).toBe(1);
  await page.getByRole("button", { name: "Cancel analysis" }).click();
  await page.getByRole("button", { name: "Retry analysis" }).click();
  release();
  await expect(page.getByRole("heading", { name: "Authorized video" })).toBeVisible();
  await input.fill("https://youtu.be/abcdefghijk?si=other");
  await expect(page.getByRole("heading", { name: "Authorized video" })).toBeVisible();
  await page.getByRole("radio", { name: /480p/ }).check();
  await expect(page.getByRole("radio", { name: /720p/ })).toHaveCount(0);
  expect(urls).toEqual(Array(2).fill("https://www.youtube.com/watch?v=abcdefghijk"));
  expect(jobs).toBe(0);
});

test("editing the downloader URL discards delayed inspection results", async ({ page }) => {
  const first = "https://media.example.org/first.mp4";
  const second = "https://media.example.org/second.mp4";
  let releaseFirst!: () => void;
  let firstRequest!: () => void;
  const waitForFirst = new Promise<void>((resolve) => { firstRequest = resolve; });
  const delayed = new Promise<void>((resolve) => { releaseFirst = resolve; });
  await page.route("**/api/media/inspect", async (route) => {
    const url = route.request().postDataJSON().url as string;
    if (url === first) {
      firstRequest();
      await delayed;
    }
    await route.fulfill({ json: downloaderInspection(url === first ? "First clip" : "Second clip") }).catch(() => {});
  });
  await openTool(page, "video-downloader");
  const input = page.getByRole("textbox", { name: "Video link" });
  await input.fill(first);
  await waitForFirst;
  await input.fill(second);
  await expect(page.getByRole("heading", { name: "Second clip" })).toBeVisible();
  releaseFirst();
  await expect(page.getByRole("heading", { name: "First clip" })).toHaveCount(0);
});

test("pasting a replacement downloader URL clears the previous result", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/api/media/inspect", (route) => route.fulfill({ json: downloaderInspection("Old clip") }));
  await openTool(page, "video-downloader");
  const input = page.getByRole("textbox", { name: "Video link" });
  await input.fill("https://media.example.org/old.mp4");
  await expect(page.getByRole("heading", { name: "Old clip" })).toBeVisible();
  const replacement = "https://media.example.org/new.mp4";
  await page.evaluate((url) => navigator.clipboard.writeText(url), replacement);
  await page.getByRole("button", { name: "Paste link from clipboard" }).click();
  await expect(input).toHaveValue(replacement);
  await expect(page.getByRole("heading", { name: "Old clip" })).toHaveCount(0);
});

test("a large download retries an interrupted byte range and assembles the result", async ({ page }) => {
  const body = Buffer.alloc(5 * 1024 * 1024, 7);
  const ranges: string[] = [];
  await page.route("**/api/media/inspect", (route) => route.fulfill({ json: downloaderInspection("Range clip") }));
  await page.route("**/api/media/jobs", (route) => route.fulfill({ json: { id: "range-job" } }));
  let cleaned = false;
  await page.route("**/api/media/jobs/range-job", (route) => {
    if (route.request().method() === "DELETE") cleaned = true;
    return route.fulfill({ json: { status: "ready", filename: "clip.mp4", size: body.length, range_download: true } });
  });
  await page.route("**/api/media/jobs/range-job/file", (route) => {
    const range = route.request().headers()["range"];
    ranges.push(range);
    if (ranges.length === 1) return route.abort("connectionreset");
    const match = /^bytes=(\d+)-(\d+)$/.exec(range);
    if (!match) return route.abort();
    const [, first, last] = match;
    return route.fulfill({
      status: 206,
      body: body.subarray(Number(first), Number(last) + 1),
      headers: {
        "content-range": `bytes ${first}-${last}/${body.length}`,
        "access-control-expose-headers": "content-range",
        "access-control-allow-origin": "*",
      },
    });
  });
  await openTool(page, "video-downloader");
  await page.getByRole("textbox", { name: "Video link" }).fill("https://media.example.org/clip.mp4");
  await page.getByRole("checkbox", { name: /I own this media/ }).check();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const file = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of file) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks)).toEqual(body);
  expect(ranges).toEqual(["bytes=0-4194303", "bytes=0-4194303", "bytes=4194304-5242879"]);
  await expect.poll(() => cleaned).toBe(true);
});

function downloaderInspection(title: string) {
  return {
    platform: { id: "direct", name: "Direct media link" },
    info: { title, duration: 3, is_live: false },
    policy: { status: "attestation", reason: "Confirm permission.", alternatives: [] },
    formats: { heights: [], audio: true, direct: { content_type: "video/mp4" } },
  };
}

const realSource = process.env.E2E_REAL_MEDIA_URL;
const actions: Record<string, string> = {
  "mp4-to-mp3": "Convert to MP3", "audio-converter": "Convert audio",
  "extract-audio": "Extract audio", "compress-video": "Compress video",
  "trim-video": "Trim video", "trim-audio": "Trim audio",
  "video-converter": "Convert video", "video-to-gif": "Create GIF",
};

for (const slug of tools) {
  test(`real URL import and output for ${slug}`, async ({ page }) => {
    const ffprobe = process.env.E2E_FFPROBE;
    test.skip(!realSource || !ffprobe, "Requires a permitted media fixture URL, live API, and FFprobe.");
    test.setTimeout(240_000);
    await openTool(page, slug);
    await page.getByRole("button", { name: "Paste URL", exact: true }).click();
    await page.getByLabel("Media URL").fill(realSource!);
    await page.getByRole("checkbox", { name: /I own this media/ }).check();
    await page.getByRole("button", { name: "Import Media" }).click();
    const action = page.getByRole("button", { name: actions[slug], exact: true });
    await expect(action).toBeEnabled({ timeout: 90_000 });
    if (slug.startsWith("trim-")) {
      await page.getByLabel("End", { exact: true }).fill("1.5");
      await page.getByLabel("End", { exact: true }).blur();
    }
    if (slug === "video-to-gif") await page.getByLabel("Length").fill("1");
    const result = await runAndDownload(page, actions[slug], 120_000);
    const output = JSON.parse(execFileSync(ffprobe!, [
      "-v", "error", "-show_format", "-show_streams", "-of", "json", (await result.path())!,
    ], { encoding: "utf8", timeout: 15_000 })) as {
      format: { size: string; format_name: string; duration?: string };
      streams: { codec_type: string }[];
    };
    expect(Number(output.format.size)).toBeGreaterThan(0);
    const has = (type: string) => output.streams.some((stream) => stream.codec_type === type);
    if (["mp4-to-mp3", "audio-converter"].includes(slug)) expect(output.format.format_name).toBe("mp3");
    if (["extract-audio", "trim-audio", "mp4-to-mp3", "audio-converter"].includes(slug)) {
      expect(has("audio")).toBe(true);
      expect(has("video")).toBe(false);
    } else {
      expect(has("video")).toBe(true);
    }
    if (slug.startsWith("trim-")) expect(Number(output.format.duration)).toBeLessThan(2);
    if (slug === "video-to-gif") expect(output.format.format_name).toBe("gif");
  });
}
