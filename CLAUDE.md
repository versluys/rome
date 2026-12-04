# Rome USA

A strategy game on a United States map with Roman-era economics and warfare, invented factions, and 3D real-time battles. Quality and gameplay baseline: Rome: Total War (2004). This is original IP: no RTW names, art, UI, or music.

v1 is solo vs AI. Target device: iPhone in landscape, Safari, WebGL2. WebGPU later.

## Stack

- TypeScript, Vite, Babylon.js (`@babylonjs/core`, tree-shaken imports only)
- Vitest for tests
- Cloudflare Worker serving `dist/` as static assets (`wrangler.toml`)
- GitHub Actions: CI on every PR, `wrangler deploy` on push to `main`

## Commands

```
npm run dev        # local dev server
npm run typecheck  # tsc --noEmit
npm test           # vitest, includes the determinism gate
npm run build      # production build into dist/
```

## Architecture rule

The battle simulation is headless and deterministic. Rendering only reads sim state.

- `src/shared/` holds the contracts (unit state, orders, battle events). Sim and Render both import from here.
- `src/sim/` never imports Babylon or anything from `src/render/` or `src/ui/`.
- `src/render/` never imports `src/sim/` internals. It may import `src/sim/index.ts` (the public API) and `src/shared/`.
- Sim runs on a fixed timestep with seeded RNG only. No `Math.random()`, no `Date.now()`, no wall-clock time inside `src/sim/`.

## Ownership (one writer per directory)

| Agent | Writes only here |
|---|---|
| Eric (human) | `playtest/`, `lore/` drafts, issues labeled `feel` |
| Lead / Integrator | `ROADMAP.md`, `CLAUDE.md`, `src/shared/`, `.github/`, `wrangler.toml`, root config |
| Sim | `src/sim/`, `tests/sim/`, `docs/sim-spec.md` |
| Render / UI | `src/render/`, `src/ui/`, `src/main.ts`, `index.html` |
| QA / Balance | `reports/` only, read-only on code |
| Art | `assets/`, `src/render/style/` |
| Data Pipeline (Phase 2) | `pipeline/`, `data/hex/` |
| Campaign (Phase 3) | `src/campaign/`, `tests/campaign/` |
| Lore Keeper | `lore/canon/` |

## Merge gates

- Typecheck and tests pass.
- Determinism: same seed and same orders produce the same final state hash (`tests/sim/determinism.test.ts`).
- Changes to `src/shared/` land in their own PR before Sim or Render build on them.
- Feel is Eric's call, on his iPhone.

## Writing style

No em-dashes in docs, comments, or UI copy.
