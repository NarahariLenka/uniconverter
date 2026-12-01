## What does this change?

## How was it tested?
- [ ] `npm run lint && npm run typecheck && npm test && npm run build` (web)
- [ ] `npm run test:e2e` (web), with output files checked, not just clicks
- [ ] `python -m pytest` (api), if the API changed

## Checklist
- [ ] No secrets, `.env` files or private test files committed
- [ ] Browser-only tools still never upload files
- [ ] Downloader restrictions, SSRF protection and rate limits unchanged (or explained)
