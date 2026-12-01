# Changelog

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
