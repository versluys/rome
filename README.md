# rome

Rome USA: a Roman-era strategy game on a United States map, with 3D real-time battles that run in the browser.

Current state: Phase 1 walking skeleton. Two armies of about 1,200 soldiers each advance across a plain and halt at contact. See `ROADMAP.md`.

## Run locally

```
npm install
npm run dev
```

## Deploy

Push to `main` and GitHub Actions runs `wrangler deploy`. The repo needs two Actions secrets:

- `CLOUDFLARE_API_TOKEN`: an API token with the "Edit Cloudflare Workers" template
- `CLOUDFLARE_ACCOUNT_ID`: from the Cloudflare dashboard sidebar

Repo conventions and agent ownership rules live in `CLAUDE.md`.
