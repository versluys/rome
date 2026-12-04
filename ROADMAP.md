# Roadmap

Build order: (1) battle sandbox, (2) data pipeline, (3) campaign loop, (4) battles on campaign terrain, (5) AI factions and balance.

## Phase 1: Battle sandbox (current)

### 1.0 Walking skeleton (this PR)

- [x] Vite + TypeScript + Babylon.js scaffold
- [x] `src/shared/` contracts: unit state, orders, battle snapshot
- [x] Headless sim: fixed timestep, seeded RNG, two formations advance and halt at contact
- [x] Determinism test as a merge gate
- [x] Render: terrain plane, ~2,400 thin-instanced soldiers driven by sim state, touch camera, FPS readout
- [x] CI on PRs, deploy to Cloudflare on `main`
- [ ] Eric adds Cloudflare secrets and confirms it runs on his iPhone

### 1.1 Next candidates

- Melee contact, casualties, simple morale and rout
- Unit selection and move orders by touch
- Vertex animation textures (VAT) for animated soldiers
- Perf budget in CI (frame time on a mobile profile)
- PR preview URLs
- Ownership check in CI (fail PRs that write outside their owner's directories)
