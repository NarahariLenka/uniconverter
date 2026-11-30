# Contributing

Thanks for helping improve UniConvert!

## Ground rules
1. **Privacy first.** Prefer an in-browser implementation. A server dependency needs a clear justification in the PR.
2. **No fake functionality.** Never add a button, success message or tool that doesn't really work. If something is partial, say so in the tool's `limitations` in `web/src/lib/tools/registry.ts`.
3. **Security.** Never pass user input to a shell, never use user file names as paths, validate content not extensions, and add tests for every new input path. Read [SECURITY.md](SECURITY.md).
4. **Licences.** New dependencies must be compatible with AGPL-3.0. List them in the README licences section.
5. **Downloader policy.** Changes must not enable bypassing DRM, logins, paywalls or platform terms.

## Workflow
```bash
cd web && npm install && npm run dev
cd api && pip install -r requirements-dev.txt && uvicorn app.main:app --reload --port 8000
```
Before opening a PR, all of these must pass:
```bash
cd web && npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e
cd api && python -m pytest
```
Tests for a tool must verify the **output file** (page counts, signatures, dimensions, text), not just that a button was clicked.

## Adding a tool
See [ARCHITECTURE.md → Adding a tool](ARCHITECTURE.md#adding-a-tool).

## Style
* TypeScript strict; no `any` without a comment explaining why.
* UI: use the design tokens (`bg-surface`, `text-ink`, `text-muted`, `border-line`, `bg-brand` …); keep WCAG-AA contrast; every control needs an accessible name; respect `prefers-reduced-motion`.
* Python: type hints, small modules, user-facing errors in plain language.
* Commit messages: imperative mood (“Add WebP support to crop tool”).

## Reporting bugs
Open an issue with: tool, browser/OS, file type and size (never attach private files), what you expected, what happened, and any console errors.
