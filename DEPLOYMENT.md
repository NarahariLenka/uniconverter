# Deployment

UniConvert has two independently deployable parts:

| Part | What it needs | Recommended free option |
| --- | --- | --- |
| **Website** (`web/`) | Static hosting with headers | **Vercel Hobby** (or Cloudflare Pages / Netlify) |
| **Processing API** (`api/`) | A Docker container (~1.5 GB image) | **Render free web service** (`render.yaml` Blueprint) — or self-host |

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

## 2. API on Render (free web service, Docker) — recommended

The repository contains a `render.yaml` Blueprint that pins the **free plan** and Singapore region and sets every variable (no secrets needed).

1. Sign up at render.com with GitHub (no card needed) and allow access to the repository.
2. Open `https://dashboard.render.com/blueprint/new?repo=https://github.com/<you>/<repo>` → **Apply**.
3. Wait for the first build (~5–10 min: LibreOffice is large). Check `https://<service>.onrender.com/api/health`.
4. Set `NEXT_PUBLIC_API_URL` to that URL in Vercel and redeploy the website.

Free plan reality: **0.1 CPU, 512 MB RAM**, sleeps after 15 min idle and takes about a minute to wake (the website shows a “waking up” state). 750 instance-hours per month. The Blueprint lowers limits to fit (20 MB uploads, 30-page PDFs, one job at a time, 720p/200 MB downloads). Without a payment method on the account, going over free limits **suspends** the service until next month instead of billing — so it stays ₹0.

### Why not Hugging Face Spaces?
As of late 2026, Hugging Face requires a paid PRO subscription to host Docker (and Gradio) Spaces on free CPU; only static Spaces are free. The API still runs there unchanged if you have PRO (`app_port: 7860`).

### Automatic deploys from GitHub

* **API (Render):** CI deploys the API only after **all** tests pass, and only when `api/` or `render.yaml` changed (job `deploy-api` in `.github/workflows/ci.yml`). Setup once: Render dashboard → service → *Settings → Deploy Hook* → copy the URL → GitHub repo → *Settings → Secrets and variables → Actions → New repository secret* named `RENDER_DEPLOY_HOOK_URL`. The URL is a secret (anyone with it can trigger deploys); it is never printed in logs. If Render was connected through its GitHub app instead, its own auto-deploy also works.
* **Website (Vercel):** connected. Every push to `main` deploys production automatically. To reproduce on a fork: install the Vercel GitHub app on the repository owner (`https://github.com/apps/vercel/installations/new`), then `vercel git connect` (or Project → Settings → Git). The project's Root Directory is `web`. Every push to `main` deploys production; pull requests get preview URLs.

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
* **Platform access:** media requests connect directly to validated destinations. An upstream proxy would move DNS resolution outside that validation. If a platform refuses cloud-origin requests, use another authorized source.
* **Custom domain later:** add it in Vercel, update `NEXT_PUBLIC_SITE_URL` and `ALLOWED_ORIGINS`, redeploy.

## Pre-launch checklist
- [ ] `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOURCE_URL` set; redeployed
- [ ] `ALLOWED_ORIGINS` contains only your site's origin(s)
- [ ] `/api/health` shows `libreoffice`, `pdf2docx`, `pdfplumber`, `ytdlp`, `ffmpeg` = true
- [ ] CI green (web tests + API tests inside the Docker image)
- [ ] Privacy policy and terms reviewed for your jurisdiction

## Unattended operation
Scheduled health checks, fortnightly yt-dlp refreshes and workflow keepalive are described in [MAINTENANCE.md](MAINTENANCE.md).
