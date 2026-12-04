# Rome USA

A Roman-era strategy game on a US map, with real-time 3D battles in the style of Rome: Total War 1. Phase 1 is the battle sandbox: two invented armies (River Republic and Highland Clans) fighting on 3D terrain, playable on a phone in landscape.

- **Production:** https://rome.versluys.us (deployed on every push to `main`)
- **Rules for agents and humans:** [CLAUDE.md](CLAUDE.md)
- **What's next:** [ROADMAP.md](ROADMAP.md)
- **How battles are meant to work:** [docs/sim-spec.md](docs/sim-spec.md)

## Run locally

```
npm ci
npm run build
npm test
npm run dev
```

## Layout

| Path | What | Owner |
|---|---|---|
| `src/sim/` | Battle simulation, no graphics | Sim agent |
| `src/shared/` | The contract between sim and view | Lead |
| `src/render/`, `src/ui/` | 3D view, camera, touch controls, HUD | Render agent |
| `src/render/style/`, `assets/` | Art style and assets | Art agent |
| `tests/gates/` | Merge gates: determinism, smoke battle, perf | Lead |
| `scripts/qa/`, `reports/` | Balance batches, screenshots | QA agent |
| `.claude/agents/` | Agent definitions | Lead |

## One-time setup (Eric)

1. In GitHub, add repository secrets `CLOUDFLARE_API_TOKEN` (Workers edit permission) and `CLOUDFLARE_ACCOUNT_ID`.
2. Make sure `versluys.us` is a zone in that Cloudflare account. The first deploy creates `rome.versluys.us`.
