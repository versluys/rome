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

## Campaign map (issue #8)

Requirements and agent packages live on issue #8. Work starts with Phase 2 (data) and Phase 3 (campaign), after Phase 1 closes.

### v1 decisions

- Land: North America from the Arctic coast of Alaska and Canada south to Mexico's southern border. Everything south of it is ocean.
- Islands: Cuba, the Bahamas, Hispaniola, Jamaica and Puerto Rico. No Lesser Antilles. No Greenland.
- Southern strait: a hazardous sea channel along Mexico's former southern border joins the Gulf and Caribbean to the Pacific. Two hexes wide.
- North: no Arctic sea passage. Hudson Bay opens from the Atlantic in summer and freezes in winter.

### Future release

- Narrow the southern strait to a one-hex chokepoint that a single fleet can blockade.
