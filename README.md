# UniConvert

**One Platform. Every File. Endless Possibilities.**

**Live website: https://uniconverter-app.vercel.app**

UniConvert is an open-source, privacy-first platform with **48 file tools**: a complete PDF toolkit, document conversion, image processing, audio/video processing and a permitted-media downloader. **41 tools run entirely in the browser** — files never leave the user's device. The remaining 7 use a small, hardened processing API that deletes every file immediately after use.

- **Website:** Next.js 16 · TypeScript · Tailwind CSS 4 — statically generated, Lighthouse 98–99 / 100 / 100 / 100
- **Processing API:** Python FastAPI · LibreOffice · pdf2docx · pdfplumber · yt-dlp · FFmpeg — one Docker image
- **Tests:** 43 unit (web) · 67 API (pytest) · 61 browser end-to-end (Playwright), incl. 13 full-stack (run against production) and 2 mobile

| Document | Purpose |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How it's built, where each tool runs, how to add a tool |
| [SECURITY.md](SECURITY.md) | Threat model, controls, reporting vulnerabilities |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Free hosting options, costs, limits, step-by-step deploys |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development workflow and standards |
| [MAINTENANCE.md](MAINTENANCE.md) | Running unattended: automation, monitoring and known risks |

---

## Feature status matrix

The eight Audio & Video tools accept local files and, when the processing API
is configured, permitted media URLs. Choose **Paste URL**, fetch the available
details, and confirm your permission before importing. The tool processes the
imported file on your device. URL imports are limited to 50 MB in the browser
and also follow the server's media limits and platform policies.
Backend tests verify real MP4 and MP3 output with FFmpeg and FFprobe.
Browser tests exercise both input methods and the retry path for interrupted
transfers. The opt-in live-fixture tests verify URL processing output without
using production services. See [AGENTS.md](AGENTS.md) for the test command.

Platform links depend on the source allowing access from Render. A source
may refuse an otherwise public link or require authentication. If a URL
cannot be imported, the eight browser tools can still process a file you
already have permission to use. YouTube downloads require a Creative Commons
license indicated by the source metadata.
Some Dailymotion links require browser impersonation, which the guarded
outbound transport does not support.
The Video Downloader offers 128, 192 and 256 kbps for MP3 output.

Direct file links use validated HTTP streaming. Allowlisted platform pages use
guarded yt-dlp for extraction, with FFmpeg restricted to local processing.
The Render configuration allows one inspection and one download at a time.
When the inspection slot is occupied, the API returns a retryable busy
response without queuing more extraction work. Direct metadata checks and the
policy re-check before job creation share this limit.

Additional providers require an authorized fixture showing a coverage gain,
equivalent outbound validation, and resource use within the existing free
deployment. Cobalt's platform adapters and response model inform that design.
Its hosted API requires the operator's permission. gallery-dl targets galleries
and collections and is not used for single-video quality selection.

### Media URL availability

The hosted results below describe specific production fixtures. A recognized
platform can return different results for other links.

| Source | Hosted result |
| --- | --- |
| Wikimedia Commons | Verified MP4 and MP3 downloads and URL imports in all eight browser tools. |
| Internet Archive | Verified MP3 download from a permitted item with an audio-only derivative. |
| Direct media links | Verified MDN MP4 import and direct MP3 download. The MDN WebM fixture passed inspection. An upstream host can still deny access to a direct file. |
| YouTube | Tested hosted requests included HTTP 429 for the watch page and HTTP 403 for player requests. If inspection succeeds, the app requires a confirmed Creative Commons Attribution license. YouTube, Shorts and Music downloads remain unverified. |
| Vimeo | The tested fixture required authentication. |
| Dailymotion | The tested fixture required browser impersonation outside the guarded transport's capabilities. |
| TED | One public talk passed production metadata inspection. Download and conversion remain unverified. |
| Facebook | A permitted public NASA video produced a playable MP4. Availability varies by post. |
| Instagram, Reddit | A tested reel and a tested post, respectively, required authentication. Downloads remain unverified. |
| X | Extraction failed for a tested post. Downloads remain unverified. |
| TikTok | The application recognizes the platform. Production downloads remain unverified. |
| Pinterest, Twitch, SoundCloud, Bandcamp | Platform pages are outside the extractor allowlist. A permitted direct file URL or a local file can still be used where compatible. |

Paste a link to automatically check its metadata. In Video Downloader, choose
an available format and quality, then select Download. In an audio or video
tool, select Import Media to bring the file into the browser for processing.
If a link fails, use the file upload or open the help section for official
export options. YouTube watch, short, Shorts and Music links select the explicit
video ID even when a playlist or Mix is attached. For a playlist-only link,
open an individual video and paste its URL.

For your own or authorized media, use the official export or download when
available, then open the resulting file with a browser tool. Examples include
[YouTube Studio](https://support.google.com/youtube/answer/56100),
[Meta Accounts Center](https://about.fb.com/news/2023/10/manage-your-information-across-apps/),
[TikTok Save video](https://support.tiktok.com/en/using-tiktok/exploring-videos/saving-videos),
[X data archive](https://help.x.com/en/managing-your-account/how-to-download-your-x-archive),
and [Vimeo's creator-enabled downloads](https://help.vimeo.com/hc/en-us/articles/12426006405265).

Legend: ✅ implemented **and verified by an automated test that checks the output file** · ☑️ implemented, verified manually or by build/unit level only · ⚠️ implemented with a documented limitation.
"Runs in" — 🖥 the user's browser, ☁️ the processing API.

### PDF toolkit
| Tool | Runs in | Status | Verified by |
| --- | --- | --- | --- |
| Merge PDF (drag-reorder, previews, custom name) | 🖥 | ✅ | e2e: keyboard reorder, name, page count |
| Split PDF (ranges / every N / every page, ZIP) | 🖥 | ✅ | e2e + unit |
| Extract pages (click or type ranges) | 🖥 | ✅ | e2e + unit |
| Delete pages | 🖥 | ✅ | unit (+ shared page editor e2e) |
| Organize PDF (drag reorder, rotate, remove) | 🖥 | ✅ | e2e: rotation + removal verified |
| Rotate PDF | 🖥 | ✅ | unit |
| Compress PDF (lossless / strong) | 🖥 | ⚠️ ✅ | e2e both modes. Strong mode rasterises pages (text no longer selectable) |
| Add page numbers | 🖥 | ✅ | e2e + unit |
| Watermark (Unicode, centred/tiled) | 🖥 | ✅ | e2e + unit (Cyrillic) |
| Protect PDF (AES-256 + permissions) | 🖥 | ✅ | e2e: opens only with password |
| Unlock PDF (correct password only) | 🖥 | ✅ | e2e: wrong password rejected |
| Edit metadata | 🖥 | ✅ | e2e: values read back |
| Images → PDF | 🖥 | ✅ | e2e (JPG + PNG + WebP) |
| PDF → images (JPG/PNG, DPI, ranges) | 🖥 | ✅ | e2e: JPEG signatures checked |

### Document conversion
| Tool | Runs in | Status | Verified by |
| --- | --- | --- | --- |
| PDF → Word (DOCX) | ☁️ pdf2docx | ✅ | API test + full-stack e2e (text read back from DOCX) |
| Word → PDF | ☁️ LibreOffice | ☑️ | API test runs in CI inside the Docker image (LibreOffice not installed on the dev machine) |
| PDF → Excel | ☁️ pdfplumber | ⚠️ ✅ | API test: table cells read back. Text-based PDFs with aligned tables only |
| Excel → PDF | ☁️ LibreOffice | ☑️ | same LibreOffice path as Word → PDF (CI) |
| PDF → PowerPoint | 🖥 pdf.js + pptxgenjs | ⚠️ ✅ | e2e: one slide per page. Slides are page images (not editable text) |
| PowerPoint → PDF | ☁️ LibreOffice | ☑️ | same LibreOffice path (CI) |
| PDF → JPG / PDF → PNG | 🖥 | ✅ | e2e |
| JPG → PDF / PNG → PDF | 🖥 | ✅ | e2e (shared images→PDF engine) |
| Word → TXT | 🖥 mammoth | ⚠️ ✅ | e2e: text read back. DOCX only (not legacy .doc) |
| TXT → PDF | 🖥 | ⚠️ ✅ | e2e + unit. Latin/Greek/Cyrillic; CJK/emoji become “?” |
| CSV → Excel | 🖥 SheetJS | ✅ | e2e: delimiter detection, cell types |
| Excel → CSV | 🖥 SheetJS | ✅ | e2e: one CSV per sheet, Unicode |
| HTML → PDF | ☁️ LibreOffice | ⚠️ ☑️ | sanitiser unit-tested (scripts/remote resources stripped); rendering via LibreOffice in CI. Uploaded files only — no live URLs (SSRF) |
| OCR (images & scanned PDFs → text / searchable PDF) | 🖥 Tesseract | ✅ | e2e: “quick brown fox” recognised |

### Images
| Tool | Runs in | Status | Verified by |
| --- | --- | --- | --- |
| JPG → PNG, PNG → JPG, → WebP, WebP → JPG/PNG | 🖥 | ✅ | e2e: output signatures |
| HEIC → JPG/PNG | 🖥 libheif | ☑️ | build + shared decode path; no HEIC fixture in CI (encoder unavailable) |
| Compress (quality, max width, before/after) | 🖥 | ✅ | e2e incl. compare view |
| Resize (px / %, aspect lock, batch) | 🖥 | ✅ | e2e: exact dimensions |
| Crop (visual + exact px, aspect presets) | 🖥 | ✅ | e2e: exact dimensions |
| Rotate / flip | 🖥 | ✅ | e2e: dimensions swapped |
| Invalid / disguised files rejected | 🖥 | ✅ | e2e (executable renamed .jpg) |

### Audio & video (FFmpeg compiled to WebAssembly)
| Tool | Runs in | Status | Verified by |
| --- | --- | --- | --- |
| MP4 → MP3 | 🖥 | ✅ | e2e |
| Audio converter (MP3, WAV, AAC/M4A, OGG, FLAC) | 🖥 | ✅ | e2e: WAV→MP3, MP3→WAV |
| Extract audio (lossless copy / MP3 / WAV) | 🖥 | ☑️ | shares the tested engine path |
| Compress video (H.264 presets) | 🖥 | ⚠️ ☑️ | e2e covers start + cancel; in-browser encoding is slow (≈0.2–1× real time) |
| Trim video / trim audio (fast copy or precise) | 🖥 | ✅ | e2e (audio) |
| Video converter (MP4, WebM, MOV, MKV) | 🖥 | ☑️ | shares the tested engine path |
| Video → GIF (palette-optimised) | 🖥 | ✅ | e2e: GIF89a |
| Cancellation | 🖥 | ✅ | e2e |

### Media downloader
| Capability | Status | Verified by |
| --- | --- | --- |
| Platform detection, title, thumbnail, duration, uploader, licence | ✅ | full-stack e2e (live Wikimedia Commons) |
| Policy engine: YouTube only when Creative Commons; others require ownership/permission confirmation; official alternatives shown | ✅ | live test: non-CC YouTube refused server-side; unit tests |
| MP4 resolution choice · audio-only MP3 | ✅ | live: MP4 (`ftypisom`) and MP3 (`ID3`) produced |
| Server progress → browser download progress · cancellation | ✅ | full-stack e2e |
| Direct media links (validated redirects, size caps, content sniffing) | ✅ | API lifecycle test |
| SSRF protection (private IPs, metadata endpoints, redirects, DNS) | ✅ | 25+ API tests + e2e |
| Never bypasses DRM, login, paywalls, private accounts | ✅ by design | no cookies/credentials; DRM formats rejected; generic extractor disabled |

Hosted availability varies by post and can change when a source requires
authentication or refuses server requests. See [DEPLOYMENT.md](DEPLOYMENT.md#what-works-for-free).

### Platform & UX
✅ Landing page · global search (combobox) · command palette (Ctrl/⌘ K) · category filters · favourites & recents (local only) · light/dark/system theme · drag-and-drop, paste and browse uploads · batch processing · per-file progress · cancellation · individual & ZIP downloads · previews (PDF pages, images, audio/video, text) · before/after compare · accessible notifications · skeletons · empty states · 404 · privacy policy · terms · mobile layout (e2e on Pixel 7) · sitemap · robots · Open Graph image · JSON-LD · canonical URLs · security headers/CSP.

---

## Local development

Requirements: **Node.js ≥ 20.9**, **Python 3.12**, optionally Docker.

```bash
# Website (browser tools work without the API)
cd web
npm install
npm run dev                # http://localhost:3000

# Processing API (optional, enables the 7 server tools)
cd api
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
ALLOWED_ORIGINS=http://localhost:3000 uvicorn app.main:app --port 8000
# then start the website with: NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev
```

LibreOffice (`soffice`) and FFmpeg must be on `PATH` for Office→PDF and media post-processing, or simply use Docker:

```bash
docker compose up --build   # website :3000, API :8000 — everything enabled
```

### Tests

```bash
cd web
npm run lint && npm run typecheck
npm test                                   # unit tests (Vitest)
npm run build
python e2e/fixtures/make_fixtures.py       # once: generates test files (needs Pillow, openpyxl, python-docx, python-pptx, imageio-ffmpeg)
npx playwright install chromium            # once
npm run test:e2e                           # desktop + mobile browser tests
E2E_FULLSTACK=1 npm run test:e2e           # + full-stack tests (API on :8000, site built with NEXT_PUBLIC_API_URL)

cd ../api && python -m pytest              # API tests
```

---

## Troubleshooting

| Symptom | Cause & fix |
| --- | --- |
| “Could not download the media engine” | The FFmpeg engine (~31 MB) loads from jsDelivr, falling back to unpkg. A firewall, VPN or TLS-intercepting proxy may block it. Allow those CDNs. |
| OCR stuck on “Loading OCR engine” | Tesseract and language data load from jsDelivr on first use; same as above. |
| Server tools say “isn't connected to this deployment” | `NEXT_PUBLIC_API_URL` was not set at **build** time. Set it and rebuild/redeploy. |
| Server tools: “not responding” for ~1 minute | Free hosts sleep when idle; the first request wakes them. Retry after a minute. |
| CORS error in the browser console | Add your website's exact origin to the API's `ALLOWED_ORIGINS`. |
| “Too many requests” | Per-IP rate limit (defaults: 10 conversions/min, 20 media requests/min). Adjust via env. |
| Word/Excel/PowerPoint → PDF returns 503 | LibreOffice isn't installed where the API runs. Use the Docker image. |
| Downloader: “requires signing in or is private” | Expected for private/login-only content. UniConvert never uses accounts. |
| Downloader: platform refused access | The source denied the request or asked for verification. Use an official export, local upload or another authorized source. |
| Downloader: temporarily unavailable | A transient source error or rate limit can clear. Retry later. |
| Downloader: license could not be verified | The extractor did not confirm the required license. Use an official export or a file you already have permission to use. |
| WebP output fails on Safari < 17 | Safari couldn't encode WebP before v17. Use another browser or format. |
| Very large files crash the tab | In-browser tools are limited by device memory (~700 MB media, a few hundred MB for PDFs). Use smaller files. |
| `npm run build` fails fetching Google Fonts | The build downloads fonts once; check network access. |

---

## Licences

UniConvert is licensed under the **GNU AGPL-3.0** (required because the API uses PyMuPDF, which is AGPL). If you run a modified version as a public service you must offer its source — set `NEXT_PUBLIC_SOURCE_URL` and a “Source code” link appears in the footer.

Key dependencies: pdf-lib (@cantoo fork, MIT) · PDF.js (Apache-2.0) · ffmpeg.wasm (MIT wrapper; core GPL-2.0+) · tesseract.js (Apache-2.0) · SheetJS CE (Apache-2.0) · mammoth (BSD-2) · pptxgenjs (MIT) · heic2any (MIT; libheif LGPL) · JSZip (MIT/GPL-3 dual) · cmdk, dnd-kit, next-themes (MIT) · Schibsted Grotesk and IBM Plex Mono (SIL OFL 1.1) · Next.js (MIT) · FastAPI (MIT) · LibreOffice (MPL-2.0) · pdf2docx (MIT) · PyMuPDF (AGPL-3.0) · pdfplumber (MIT) · openpyxl (MIT) · yt-dlp (Unlicense) · FFmpeg (LGPL/GPL) · nh3 (MIT) · Noto Sans (SIL OFL 1.1).
