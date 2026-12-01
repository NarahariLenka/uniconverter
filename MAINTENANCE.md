# Running UniConvert unattended

UniConvert is set up to keep working for long periods without code changes. This page is honest about what is automated, what can still break, and what needs a person.

## What keeps working on its own
| Part | Why it is durable |
| --- | --- |
| Website (41 browser tools) | A fully static build on Vercel. Nothing runs on a server, so there is nothing to crash or patch. Engines are pinned to exact versions on two CDNs (jsDelivr, unpkg for FFmpeg), which keep published versions permanently. |
| Server tools | Docker image on Render's free plan. Temporary files are cleaned automatically; a restart wipes everything. |
| Video downloader | Rebuilt on the 1st and 15th of each month with the newest yt-dlp, **only if the full test suite passes inside the new image** (`.github/workflows/maintenance.yml`). |
| Monitoring | Every Monday a workflow loads the website and converts real files on the live server. On failure it opens a GitHub issue, and GitHub emails the repository owner. |
| Scheduled jobs | GitHub pauses schedules in public repos after 60 days without activity. The maintenance workflow re-enables itself through the GitHub API on every run. |
| Footer year | Computed in the visitor's browser, so it never goes out of date. |

## What can still break (and nobody can fully prevent)
- **Free plans can change.** Vercel, Render and GitHub can change or end their free tiers. If Render stops being free, the 41 browser tools keep working; only the 7 server tools stop, and they say so clearly.
- **Video sites change.** Some breakages need a yt-dlp release that does not exist yet; the fortnightly rebuild picks it up once it does. Platforms may also block cloud servers entirely.
- **Browsers evolve.** Web standards are very stable, but a major browser change could affect WebAssembly engines years from now.
- **Account security.** Keep two-factor authentication on the GitHub, Vercel and Render accounts.

## When you get a "health check failed" issue
1. Open the linked run and see which step failed.
2. Website step failed: check the Vercel dashboard.
3. Server step failed: open `https://uniconverter-api.onrender.com/api/health`. If it does not answer, check the Render dashboard (suspended for free-plan limits? restart it).
4. Re-run the Maintenance workflow from the Actions tab once fixed.

## Optional: reduce the remaining risk
- Merge Dependabot PRs occasionally (CI runs all tests on them first).
- Watch the repository so issues reach you by email.
