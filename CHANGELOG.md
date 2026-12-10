# Changelog

## Unreleased

- API 1.1.7 bounds concurrent media inspection on both the inspection and job-creation endpoints. Timed-out requests retain their worker slot until the inspection finishes, and excess requests receive a retryable busy response without entering a queue.

- Automatically inspect a pasted media URL after a short debounce. Keep downloads and imports explicit, offer analysis cancellation and retry, and move export links and permission details into compact help.
- Normalize YouTube watch, Shorts, short and Music links to the explicitly named video. Ask for an individual video when the link identifies only a playlist.

- Show fixture-based platform availability in the downloader and all eight URL-enabled media tools. Offer official media export options and a direct route to file upload when URL import is unavailable.

- Record bounded YouTube player-request outcomes on inspection failures without logging URLs or responses.

- Distinguish specific YouTube playability challenges and rate limits in diagnostic logs, and publish installed media engine versions in health checks.

- Document verified hosted media results, platform limitations and official export options. Remove obsolete proxy troubleshooting guidance.

- Distinguish unverified YouTube license metadata from a reported license that does not permit download under the app policy.
- Prefer explicit audio-only MP3 derivatives when a source omits their video codec metadata.

- Let Video Downloader users select 128, 192 or 256 kbps MP3 output and estimate its size when duration is known.
- Hide the MP4 choice when inspection finds no resolution within the server limits.

- Media inspection reports source access denials separately from DNS, TLS, network and extraction failures.
- Direct media inspection uses a one-byte range when a source requires GET for metadata.
- Recognize TikTok short links through the guarded extractor and include video-only formats.
- Update yt-dlp to 2026.12.06 for extractor fixes and stricter redirect header handling.
- Bundle yt-dlp EJS 0.9.0 and Deno 2.9.9 for YouTube playback metadata. Review pinned updates through Docker CI.

- Added a shared URL import workflow to all eight browser audio/video tools.
- Cleared stale downloader inspection results when the URL changes.
- Added direct-link MP3 extraction and stricter platform video quality and MP4 output handling.
- Pinned direct media fetches to validated addresses at every redirect.
- Restricted yt-dlp egress to validated HTTP(S) and FFmpeg to local inputs.
- Added retriable range transfers for large media and explicit job cleanup.
- Inspect direct links with a metadata-only request when the source supports it.
- Updated the vulnerable transitive image parser and matcher dependencies. The
  web package now declares Node 22 as its minimum.

## 2026-12-01
- Editorial redesign: Schibsted Grotesk and IBM Plex Mono, restrained palette, custom icons, numbered tool directory.
- Homepage file finder: drop any file to see the tools that accept it (type detected in the browser).
- Search returns tools only; single search control in the header.
- Ink cursor trail (desktop pointers only, off for reduced motion).
- Server tools follow the server's real upload limit.
- Scheduled maintenance: weekly production health check, fortnightly yt-dlp refresh, workflow keepalive.

## 2026-11-30
- First release: 48 tools (41 in the browser, 7 on the server), deployed on Vercel and Render free plans.
- Fixes found in production: PDF to Word thread limits on multi-core hosts, download jobs behind proxies, CI-gated API deploys.
