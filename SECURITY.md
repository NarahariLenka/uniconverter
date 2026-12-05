# Security

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's *Report a vulnerability* (private security advisory) on the repository. Include steps to reproduce and impact. You'll get an acknowledgement within 72 hours. Please give us reasonable time to fix before disclosure.

## Threat model and controls

### Data privacy
| Risk | Control |
| --- | --- |
| Uploaded files retained | 41 of 48 tools never upload. Server jobs use a random private directory deleted after the response (`BackgroundTask`), on error, on cancel, and by a janitor after `JOB_TTL_SECONDS`; the temp root is wiped on start and stop. Covered by tests (`tmp_leftovers() == []`). |
| Files/names in logs | Handlers never log file names or contents; unhandled errors return a generic message. |
| Tracking | No analytics, ads or cookies. Favourites/recents (slugs only) live in `localStorage`. |

### Malicious uploads
| Risk | Control |
| --- | --- |
| Disguised file types | Content sniffing (magic bytes / container structure) in browser **and** server; extensions ignored. OOXML must contain the expected parts; ODF must declare the right `mimetype`. |
| Oversized uploads | `Content-Length` pre-check + streaming hard cap (`MAX_UPLOAD_MB`). |
| ZIP/decompression bombs | Entry count, total expanded size and per-entry ratio limits before LibreOffice sees the file. Browser: pixel caps on images (60 MP) and rendered pages (36 MP). |
| PDF bombs / huge PDFs | Page limits (server 50, browser 2000), encrypted PDFs rejected up front, converters run with CPU/memory/file-size limits and timeouts. |
| Office macros | Headless LibreOffice conversion does not execute macros; fresh profile per job. |
| Formula injection (PDF→Excel) | Cell values starting with `= + - @` are prefixed with `'`. |
| HTML→PDF | `nh3` (ammonia) allow-list sanitiser: no scripts, iframes, links to stylesheets, event handlers; CSS `url()`/`@import` removed; images only as `data:` URIs — so the renderer never fetches anything. |

### Command injection & path traversal
* All converters run via `subprocess.Popen` with an **argument list** (never a shell). Input files are saved under fixed names (`input.pdf`, `input.docx`, …); user file names are never used as paths.
* Download names are sanitised (`sanitize_filename`) and sent via RFC 5987 `Content-Disposition`.
* Job IDs must match `^[0-9a-f]{32}$`. The 128-bit random ID is a capability: it is not bound to an IP address, because client IPs change across proxy hops and mobile networks.
* In the browser, ffmpeg.wasm also uses fixed virtual file names.

### SSRF (media downloader)
* Only `http/https`, default ports, no credentials, ≤ 2048 chars.
* Host resolved; **every** returned address must be globally routable (blocks loopback, RFC 1918, link-local incl. `169.254.169.254`, CGNAT, multicast, reserved, IPv4-mapped IPv6, decimal-encoded IPs).
* Direct links: redirects followed manually with re-validation of each hop (max 5).
* Platform links: yt-dlp is restricted to that platform's extractors; the **generic extractor is never enabled**, so a link cannot make the server crawl arbitrary hosts. No cookies, credentials, cache or playlists.
* Both direct downloads and platform requests connect to validated IPs while retaining the origin hostname for TLS. Platform requests use a single guarded HTTP(S) transport and skip proxy settings. Native media downloads use the same transport. FFmpeg input protocols are restricted to local files and pipes.
* Media results are private capabilities with a fixed TTL. Servers that support ranges advertise it in job status. The client deletes the job after it receives the file. Expiry and cancellation clean abandoned jobs.

### Abuse & availability
* Per-IP sliding-window rate limits (conversion, media, polling), per-IP active job limit, bounded conversion/download concurrency with a “busy” response, processing timeouts, max media size/duration/height.
* Client IP comes from the edge's own header (`CF-Connecting-IP`, `True-Client-IP`, `X-Real-IP`), falling back to the right-most `X-Forwarded-For` hop, **only** when `TRUST_PROXY_HEADERS=true`.
* Rate limiting is in-memory (single instance). With multiple replicas, enforce limits at the proxy.

### Legal / platform terms (downloader)
* YouTube: downloads only when the item carries a Creative Commons licence; otherwise refused server-side with official alternatives.
* Other platforms: user must attest ownership/permission (enforced server-side).
* DRM-protected formats rejected; live streams refused; private/login-only content inaccessible by design.

### Web security
* Strict headers on the site: CSP (`frame-ancestors 'none'`, `object-src 'none'`, limited `connect-src`), HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, `X-Frame-Options: DENY`, no `X-Powered-By`.
* `'unsafe-inline'` scripts are allowed because pages are statically prerendered (no per-request nonce); no user-controlled HTML is ever rendered.
* API: exact-origin CORS allow-list, `nosniff`, `default-src 'none'` CSP, no docs/OpenAPI endpoints exposed, generic 500 messages.
* Container: non-root user (uid 1000), `tini`, minimal packages; compose example adds read-only root FS, dropped capabilities, `no-new-privileges`, memory and PID limits.

### Monitoring
A weekly scheduled workflow converts real files on the production server and opens an issue on failure. Deploy hooks are stored as GitHub secrets and never printed.

### Secrets
No secrets are required. `.env*` files are git-ignored; `.env.example` contains placeholders only.

## Verification
`api/tests/test_security.py`, `api/tests/test_api.py`, `api/tests/test_media.py` and `web/e2e/*.spec.ts` cover the controls above (SSRF vectors, redirects to metadata IPs, disguised files, zip bombs, HTML sanitising, size/page limits, encrypted PDFs, rate limiting, CORS, cleanup after success/failure/cancel/expiry, one-time delivery, attestation and policy enforcement).
