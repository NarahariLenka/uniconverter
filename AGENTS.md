# UniConvert development

UniConvert has a statically generated Next.js frontend in `web/` and a
Dockerized FastAPI processing API in `api/`. Browser tools use workers and
WebAssembly for PDF, image, OCR and audio/video work. Keep file uploads in the
browser for those tools. The API handles document conversion and permitted
remote media. Read `web/AGENTS.md` before editing Next.js code.

The initial implementation and production rollout predate the Codex takeover.
`d3645da` fixed media job lookup behind proxies by using random capability IDs.
`2079e5c` added CI-gated Render deployment. The takeover branch
`codex/media-downloader` extends the existing downloader and shares URL input
across the eight browser media tools.

## Development and verification

- In `web/`, run `npm ci`, then `npm run dev` for development. Run
  `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`
  before delivery.
- In `api/`, use Python 3.12 in a virtual environment. Install
  `requirements-dev.txt` and run `python -m pytest`. FFmpeg and LibreOffice
  are available in the Docker build and required to exercise real conversions.
- Run Playwright via `npm run test:e2e` after building. Generate the test
  fixtures with `web/e2e/fixtures/make_fixtures.py`. Tests that mock the API
  verify UI behavior. Use permitted content and inspect output streams when
  verifying the real processing pipeline.
- For a real URL-to-output browser run, start the API and website locally, set
  `NEXT_PUBLIC_API_URL` and `E2E_BASE_URL` to those services, and set
  `E2E_REAL_MEDIA_URL` to a permitted audio/video fixture and `E2E_FFPROBE` to
  the FFprobe executable. Run `npx playwright test e2e/media-import.spec.ts
  --grep "real URL import" --workers=1`. The test verifies the actual output
  stream types with FFprobe.

## Remote media and deployment

The shared media input inspects a URL, shows available metadata, obtains
permission, and uses the existing media job endpoints. Downloaded bytes are
validated with the same input checks as uploads and passed to the tool as a
browser File. URL imports are capped at 50 MB to limit browser memory use.

Direct fetches validate each redirect and connect to a validated IP while
preserving TLS hostname verification. yt-dlp uses a guarded HTTP(S) transport,
with address validation on every connection and native media downloads.
FFmpeg is restricted to local inputs. Download clients request bounded byte
ranges when the backend advertises support and delete the job after transfer.
Preserve each platform's licensing policy and treat job IDs as secrets.
Keep temporary files isolated and do not log user URLs, job IDs or credentials.

Vercel builds `web/` on main. The Render Blueprint requires passing checks
for Git-triggered deploys. The existing CI deploy hook also waits for both
test jobs. Dependabot proposes yt-dlp, EJS and Deno updates for review and
Docker CI. Keep EJS bundled locally and remote components disabled.
Verify real deployed revisions and engine availability after merging. The
checked-in Free blueprint sets 20 MB uploads, 200 MB downloads, one concurrent
download, one concurrent inspection, and a 720p platform video cap. Both
inspection endpoints share a limit with no waiting queue. A timed-out HTTP
request holds its slot until the worker finishes. Render can sleep, restart, and lose
temporary jobs. Some platforms reject cloud-origin requests. Record support
only where a permitted live download has been verified.

The downloader and all eight URL tools use the same debounced metadata
inspection hook and compact official export help. Keep media jobs behind an
explicit download or import action. YouTube links with an explicit video ID
select that video. Playlist-only links require an individual video URL.
Preserve the browser upload fallback when a URL cannot be used.
Keep the default MP3 output bitrate at 192 kbps for existing API clients.
Select extraction by source capability. Require a permitted live fixture and
guarded egress before adding a provider. An upstream refusal, authentication
requirement, rate limit, or DRM response is terminal for that request.

Keep the README media availability table tied to fixture-level production
evidence. Record inspection and actual downloads separately. For production
extraction failures, search the Render service's Logs by `diagnostic_id`.
Use the warning's stage, cause types and code locations in reports. For
YouTube inspection, `player_trace` identifies fixed operations and outcomes.
