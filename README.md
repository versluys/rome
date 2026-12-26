# rome

Rome USA: a Roman-era strategy game on a map of five western states (California, Oregon, Washington, Nevada, Idaho), with 3D real-time battles that run in the browser.

Current state: the Phase 1 battle sandbox is done (Dec 22, 2026) and Phase 2, the campaign map's data, is in progress. In the sandbox, two invented armies (River Republic and Highland Clans) of infantry, archers, skirmishers and a mounted captain fight on 3D terrain with morale, routs and a victory screen. Playable on a phone in landscape. See `ROADMAP.md`.

- Production: https://rome.versluys.us (deployed on every push to `main`)
- Rules for agents and humans: `CLAUDE.md`
- How battles are meant to work: `docs/sim-spec.md`
- The root is the main menu. The sandbox battle is at `/battle`; replay a specific one with `/battle?seed=123`

## Run locally

```
npm ci
npm run dev
npm run typecheck && npm test
```

## Deploy

Push to `main` and GitHub Actions runs `wrangler deploy`. Every PR also gets a preview URL. The repo needs two Actions secrets:

- `CLOUDFLARE_API_TOKEN`: an API token with the "Edit Cloudflare Workers" template
- `CLOUDFLARE_ACCOUNT_ID`: from the Cloudflare dashboard sidebar

`versluys.us` must be a zone in the same Cloudflare account; the first deploy creates `rome.versluys.us`.

## Layout

| Path | What | Owner |
|---|---|---|
| `src/sim/` | Battle simulation, no graphics, deterministic | Sim agent |
| `src/shared/` | The contract between sim and view | Lead |
| `src/render/`, `src/ui/`, `index.html` | 3D view, camera, touch controls, HUD | Render agent |
| `src/render/style/`, `assets/` | Art style and assets | Art agent |
| `tests/gates/` | Merge gates: determinism, replay, smoke battles, perf, math | Lead |
| `scripts/qa/`, `reports/` | Balance batches, screenshots | QA agent |
| `.claude/agents/` | Agent definitions | Lead |
| `lore/pitches/` | Story options for Eric to pick from | Storyteller agent |
| `lore/` | Eric's story drafts | Eric |
