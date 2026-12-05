# Architecture

## Guiding principle

> If a browser can do the job well, the browser does it.

Client-side processing gives the best privacy (nothing is uploaded), the lowest latency (no upload/download round trip) and near-zero hosting cost (static files on a CDN). The server exists only for work that genuinely needs desktop-class software.

```
                ┌───────────────────────────── Browser ─────────────────────────────┐
 Static site    │  Next.js pages (SSG)    Tool UI (React, lazy-loaded per category)  │
 (Vercel / any  │                                                                    │
  static host)  │  Web Workers / WASM:  pdf-lib worker · PDF.js worker · ffmpeg.wasm │
                │                       tesseract.js · libheif · Canvas              │
                └──────────────┬─────────────────────────────────────────────────────┘
                               │ HTTPS, only for 7 server tools (CORS-restricted)
                ┌──────────────▼──────────────── Processing API (Docker) ───────────┐
                │ FastAPI · rate limit · size/type validation · isolated temp dirs  │
                │  ├─ LibreOffice headless (Office/HTML → PDF)     subprocess+limits │
                │  ├─ pdf2docx / pdfplumber (PDF → DOCX/XLSX)     subprocess+limits  │
                │  └─ yt-dlp + FFmpeg (permitted media)  SSRF guard · policy · jobs  │
                └────────────────────────────────────────────────────────────────────┘
```

## Repository layout

```
web/                       Next.js 16 app (TypeScript, Tailwind CSS 4)
  src/app/                 Routes: /, /tools, /tools/[slug], /category/[id], legal, sitemap, robots, OG image
  src/lib/tools/registry.ts  Single source of truth for all tools (SEO copy, runtime, limits)
  src/lib/pdf/             ops.ts (pure pdf-lib ops) · client.ts (worker RPC) · render.ts (PDF.js)
  src/lib/image/ops.ts     Canvas pipeline: decode → crop → rotate → resize → encode
  src/lib/media/ffmpeg.ts  ffmpeg.wasm loader (CDN with fallback), runner, cancellation
  src/lib/api.ts           Client for the processing API (upload progress, errors)
  src/workers/pdf.worker.ts  Runs pdf-lib off the main thread
  src/tools/framework/     Generic tool engine: dropzone, validation, queue, options, results, previews
  src/tools/groups/*.tsx   Tool configs per category (pdf, convert, image, media, download)
  src/tools/{pdf,image,media}/  Custom UIs: page editor, metadata, crop, trim
  e2e/ tests/unit/         Playwright and Vitest suites
api/                       FastAPI processing service
  app/security/            files.py (upload, sniffing, zip bombs) · ssrf.py · ratelimit.py
  app/services/            convert.py · sandbox.py · media.py · policy.py
  app/workers/             Child-process converters (pdf2docx, pdfplumber)
  app/routers/             HTTP endpoints
  tests/                   pytest suite
```

## Frontend

* **Static generation.** Every page — including 48 tool pages and 5 category pages — is prerendered at build time (`generateStaticParams`, `dynamicParams = false`). Tool UIs are client components loaded with `next/dynamic` per category, so a visitor to *Merge PDF* never downloads the FFmpeg code.
* **Heavy work off the main thread.** pdf-lib operations run in a module Web Worker (`pdf.worker.ts`) with transferable buffers; PDF.js parses in its own worker; ffmpeg.wasm and tesseract.js run in workers. Canvas work (images) is fast enough on the main thread and uses `createImageBitmap` for async decoding.
* **Memory safety.** Canvases are released explicitly, object URLs are revoked, page rendering is capped at 36 MP, images at 60 MP, PDFs at 2000 pages, media at 700 MB.
* **Real type detection.** `lib/files.ts` sniffs magic bytes; a file's extension is never trusted.
* **Engines from CDNs.** ffmpeg.wasm core (31 MB) and Tesseract data are fetched on first use from jsDelivr (unpkg as fallback for FFmpeg), pinned to exact versions, cached by the browser. Only engine code is fetched — never user data. Small workers (pdf.js, ffmpeg wrapper) are served from our own origin (`public/vendor`, copied by `scripts/copy-assets.mjs`).
* **UI system.** Design tokens in `globals.css` (warm off-white / graphite, one rust accent, every pair WCAG AA), Schibsted Grotesk + IBM Plex Mono self-hosted with `next/font`, a custom 20px SVG icon set (`components/icons.tsx`), the tools-only command palette loaded on first use (`command-palette-host.tsx`), dnd-kit for drag-and-drop (mouse, touch and keyboard), and a homepage file finder that routes a dropped file to matching tools (`lib/file-routes.ts`) without uploading it.

### Adding a tool

1. Add an entry to `TOOLS` in `web/src/lib/tools/registry.ts` (slug, copy, category, runtime, limitations).
2. Add a config to the matching `web/src/tools/groups/<category>.tsx`. Most tools are a `BatchConfig`:
   ```ts
   "my-tool": {
     accept: ["pdf"], acceptAttr: ".pdf", multiple: true, maxSizeMB: 100, preview: "pdf", cta: "Do it",
     fields: [{ key: "level", label: "Level", type: "segmented", default: "a", options: [...] }],
     each: async (file, opts, ctx) => [{ name: "out.pdf", blob }],   // or combine(files, ...)
   }
   ```
   The framework provides validation, queueing, progress, cancellation, errors, previews and ZIP downloads.
3. The page, sitemap entry, search, command palette and structured data appear automatically.
4. Add a Playwright test that checks the **output bytes**, not just the UI.

## Processing API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Engines available + limits (used by the UI's server status) |
| `POST /api/convert/office-to-pdf` | DOCX/DOC/ODT/RTF/XLSX/XLS/ODS/PPTX/PPT/ODP → PDF (LibreOffice) |
| `POST /api/convert/html-to-pdf` | Sanitised HTML → PDF (LibreOffice Writer) |
| `POST /api/convert/pdf-to-docx` | pdf2docx |
| `POST /api/convert/pdf-to-xlsx` | pdfplumber → openpyxl |
| `POST /api/media/inspect` | URL → platform, metadata, formats, policy |
| `POST /api/media/jobs` | Start a permitted download (policy re-checked server-side) |
| `GET /api/media/jobs/{id}` | Progress |
| `GET /api/media/jobs/{id}/file` | Media transfer with optional single byte ranges |
| `DELETE /api/media/jobs/{id}` | Cancel |

Request lifecycle for conversions: rate-limit → stream upload to a private random directory with a hard size cap → detect the real type → structural checks (zip-bomb, page count, encryption) → bounded-concurrency queue → converter in a child process with timeout and resource limits → stream the result → delete the directory in a background task after the response is sent.

Download jobs run in background threads with a concurrency semaphore, per-IP job limits, progress hooks, cooperative cancellation, a wall-clock deadline and a janitor that deletes anything older than `JOB_TTL_SECONDS`.

## Key decisions

| Decision | Why |
| --- | --- |
| `@cantoo/pdf-lib` instead of `pdf-lib` | Maintained MIT fork with AES-256 encryption *and* password decryption — protect/unlock without a server. |
| Full font embedding (no subsetting) | fontkit's subsetter crashed on Noto Sans in tests; correctness over ~430 KB. Only loaded when text needs non-Latin glyphs. |
| ffmpeg.wasm loaded from `/vendor` at runtime | Its internal `new Worker(new URL(...))` can't be bundled by Turbopack. |
| `cacheComponents` disabled | The site is fully static; Activity-based route preservation would keep large file blobs alive in hidden routes. |
| Own post-processing with FFmpeg (not yt-dlp's) | Avoids an `ffprobe` dependency and runs under the same sandbox limits as other converters. |
| HTML→PDF only from uploaded files | Rendering arbitrary URLs server-side is an SSRF vector. |
| PDF → PowerPoint as page images | The only way to keep the layout exact without a commercial converter; clearly disclosed. |
| AGPL-3.0 | PyMuPDF (used by pdf2docx) is AGPL; the whole project is open source anyway. |
