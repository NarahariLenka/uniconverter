# Deployment

UniConvert has two independently deployable parts:

| Part | What it needs | Recommended free option |
| --- | --- | --- |
| **Website** (`web/`) | Static hosting with headers | **Vercel Hobby** (or Cloudflare Pages / Netlify) |
| **Processing API** (`api/`) | A Docker container (~1.5 GB image, 1–2 GB RAM recommended) | **Hugging Face Spaces (Docker, free CPU)** — or Render free, or self-host |

The website is fully useful **without** the API: 41 of 48 tools run in the browser.

> Free-tier details below are accurate to the best of our knowledge at the time of writing, but providers change them. **Check each provider's current pricing and terms before relying on them.** Nothing here requires a credit card or a paid plan.

## What works for free

| Feature | Cost | Notes |
| --- | --- | --- |
| All PDF, image, audio/video, OCR and in-browser conversion tools (41) | **Free, unlimited users** | Only static file bandwidth from your host. Engines load from public CDNs (jsDelivr/unpkg). |
| Office/HTML → PDF, PDF → Word/Excel (6 tools) | Free on a free container host | Cold starts (~30–60 s) after idle; a free CPU handles a few conversions at a time. |
| Video downloader | Free on a free container host | **Least reliable on free hosting:** platforms (especially YouTube, Instagram, TikTok) often rate-limit or block cloud-provider IPs; media transfer uses the host's bandwidth. |

Paid resources only become relevant with real traffic: more CPU for LibreOffice concurrency, more bandwidth for downloads, or a residential/egress proxy for media platforms. **Do not purchase anything until usage justifies it.**

## 1. Website on Vercel (free subdomain `*.vercel.app`)

1. Push the repository to GitHub.
2. Vercel → *Add New Project* → import the repo → **Root Directory: `web`** (framework auto-detected).
3. Environment variables (Production):
   * `NEXT_PUBLIC_SITE_URL` = `https://<project>.vercel.app`
   * `NEXT_PUBLIC_API_URL` = your API URL (leave empty for browser-only)
   * `NEXT_PUBLIC_SOURCE_URL` = your GitHub repo URL (AGPL source offer)
4. Deploy. `NEXT_PUBLIC_*` values are baked in at build time — **redeploy after changing them**.

CLI alternative: `cd web && npx vercel` (login once with `npx vercel login`), then `npx vercel --prod`.

**Important:** Vercel's Hobby plan is for **personal, non-commercial** use. If the site becomes commercial (ads, paid features), use Vercel Pro or move to Cloudflare Pages / Netlify, whose free tiers allow commercial use (verify current terms).

Bandwidth: every visitor downloads the site (~0.5 MB) and, for media/OCR tools, engines from jsDelivr (not your bandwidth).

## 2. API on Hugging Face Spaces (free, Docker)

1. Create a free account at huggingface.co → *New Space* → SDK **Docker** → hardware **CPU basic (free)**.
2. Push the contents of `api/` to the Space repository (the `Dockerfile` must be at the Space root). Add a `README.md` with Space metadata:
   ```yaml
   ---
   title: UniConvert API
   sdk: docker
   app_port: 7860
   ---
   ```
3. Space *Settings → Variables*:
   * `ALLOWED_ORIGINS` = `https://<project>.vercel.app`
   * `TRUST_PROXY_HEADERS` = `true`
4. Your API URL is `https://<user>-<space>.hf.space`. Check `…/api/health` shows the engines as `true`.
5. Set `NEXT_PUBLIC_API_URL` in Vercel and redeploy.

Notes: free Spaces sleep after a period of inactivity and wake on the next request; the UI shows a “waking up” state and a Retry button. Review Hugging Face's content policy regarding the downloader; you can disable it by not deploying it (remove the media router) if in doubt.

## 2b. API on Render (free web service, Docker)

New → Web Service → connect repo → Root Directory `api` → Runtime **Docker** → Instance **Free**. Env: `PORT=10000`, `ALLOWED_ORIGINS`, `TRUST_PROXY_HEADERS=true`. Free instances have **512 MB RAM**; LibreOffice can run out of memory on large documents — set `MAX_CONCURRENT_CONVERSIONS=1`, `MAX_UPLOAD_MB=20`. Instances spin down when idle (cold start ~1 minute).

## 3. Self-hosting (any VPS or home server)

```bash
git clone <repo> && cd <repo>
docker compose up --build -d      # website :3000, API :8000
```
Edit `docker-compose.yml` for your domain (`NEXT_PUBLIC_*` build args, `ALLOWED_ORIGINS`) and put a TLS reverse proxy (Caddy/Nginx) in front. The compose file already applies a read-only filesystem, dropped capabilities and memory/PID limits.

## Operations

* **Update yt-dlp regularly** — sites change constantly. Bump `yt-dlp` in `api/requirements.txt` and redeploy (monthly, or when extraction breaks).
* **Health:** `GET /api/health` (also used by the container `HEALTHCHECK`).
* **Tuning:** all limits are environment variables — see `.env.example`.
* **Media proxy:** if your host's IP is blocked by platforms, `MEDIA_PROXY` routes yt-dlp traffic through an HTTP proxy you control. Respect platform terms; never use it to evade access controls.
* **Custom domain later:** add it in Vercel, update `NEXT_PUBLIC_SITE_URL` and `ALLOWED_ORIGINS`, redeploy.

## Pre-launch checklist
- [ ] `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOURCE_URL` set; redeployed
- [ ] `ALLOWED_ORIGINS` contains only your site's origin(s)
- [ ] `/api/health` shows `libreoffice`, `pdf2docx`, `pdfplumber`, `ytdlp`, `ffmpeg` = true
- [ ] CI green (web tests + API tests inside the Docker image)
- [ ] Privacy policy and terms reviewed for your jurisdiction
