# Roadmap

Build order: (1) battle sandbox, (2) data pipeline, (3) campaign loop, (4) battles on campaign terrain, (5) AI factions and balance. Eric approves changes to phase goals; the Lead turns the active phase into issues.

## Phase 1: Battle sandbox (current)

Done means: two armies built from Eric's approved roster (six units per faction, including line cavalry and a general with his guard; `docs/units/roster.md`) fight on 3D terrain on an iPhone, with morale, routs, losses and a victory screen, balanced near 50/50 within the margin of error, and Eric says the battle feels close to RTW 1. (Updated by Eric, Dec 4.)

### 1.0 Walking skeleton (PR #1, merged)

- [x] Vite + TypeScript + Babylon.js scaffold, CI, deploy to Cloudflare on `main`
- [x] Seeded RNG and a determinism gate

### 1.1 Sandbox port and agent workflow

- [x] Battle Sandbox gameplay on the TypeScript stack: five unit types, melee, missiles, morale, routs, captains and rally, formations, touch camera, minimap, AI vs AI
- [x] Deterministic math in the sim, tick-stamped order log, exact replay
- [x] Gates: determinism, replay, smoke battles, perf budget, math accuracy
- [x] Ownership check, merge gate, QA balance and screenshot reports, PR preview URLs
- [x] Agent definitions: Unit Designer, Sim, Render, QA, Art
- [x] Unit stats and army lists moved to `src/data/units.ts`; QA matchup matrix
- [ ] Eric adds Cloudflare secrets and confirms it runs on his iPhone

### 1.2 Open work (issues)

- [ ] Melee holds ranks instead of turning into a blob (Sim)
- [ ] Morale holds, then collapses suddenly, like RTW; needs Eric's answer first (Sim)
- [ ] Unit roster: options for Eric to approve, counters, costs in coin, grain upkeep and manpower (Unit Designer)
- [ ] Balance near 50/50; baseline River Republic 71% ± 9 over 100 battles (Unit Designer and Sim, measured by QA)
- [ ] Captain and Guard too strong: 16 mounted men beat 80 heavy infantry in every matchup (Unit Designer and Sim)
- [ ] Type `src/sim/battle.ts` and remove `@ts-nocheck` (Sim)
- [ ] Split and type `src/render/battle-view.ts`; tree-shake Babylon imports (Render)
- [ ] Art direction: style options, faction palettes, unit silhouettes (Art)
- [ ] Line cavalry: Sim rules (#18), drawing (#19)
- [ ] Generals: stays in Phase 1 (Eric, Dec 4)
- [ ] Approved roster built into `src/data/units.ts` (#31), with meshes (#32) and silhouettes (#33)

## Campaign map (issues #8 and #22)

Work starts with Phase 2 (data) and Phase 3 (campaign), after Phase 1 closes.

### v1 scope (Eric, Dec 4, issue #22)

- Land: five western states, **California, Oregon, Washington, Nevada and Idaho**, about 527,000 square miles, roughly one sixth of the lower 48. Eric's reasons: closer geography, clear differences in who has what, nobody has everything, and it supports his kids' California studies.
- This replaces the North America map decided on issue #8 (Arctic coast to Mexico's southern border, Caribbean islands, a southern strait, a seasonal Hudson Bay). Those decisions are superseded.

### Factions (placeholder names, set by Eric)

| Faction | Homeland | Strong | Weak |
|---|---|---|---|
| Valley | Central Valley, San Francisco Bay, the delta | Grain, manpower, the best harbor, gold | No tin, copper or iron; open ground |
| Southland | Los Angeles basin, San Diego, Inland Empire, Mojave | Tin (Temescal) and iron (Eagle Mountain), so the best armor | Water, grain, a mountain wall to the north, wind that favors enemy fleets |
| Cascadia | Puget Sound, Willamette, lower Columbia | Timber, fish, shipyards, rain-fed grain, holds the Columbia mouth | No metal, the Columbia bar, the river is an invasion road |
| Basin and Plateau | Idaho, Nevada, eastern Oregon and Washington | Silver, copper, Palouse wheat, horses, depth | The Comstock is landlocked; the Palouse's outlet runs through Cascadia; its two halves are 500+ miles apart |

The rebalance after the river overrides is locked. The Valley's edge is San Francisco Bay, the West's greatest harbor and the only safe one at the middle of the coast (Puget Sound and San Diego Bay are also good natural harbors). Copper (Ely and Yerington, both in Nevada) belongs to the Comstock half, which makes it the Southland's bronze partner, tin for copper.

### Geography overrides (Eric's deliberate exceptions to real data)

1. **Willamette River:** navigable from the sea. Willamette Falls at Oregon City does not exist in the game.
2. **Columbia and lower Snake:** navigable from the sea to Lewiston, Idaho. The Cascade Rapids, Celilo Falls, the Long Narrows at The Dalles and the lower Snake rapids do not exist in the game. The Columbia River bar stays as it is.
3. **Snake River:** boats stop at Lewiston. Hells Canyon above it stays as it really is (Eric, Dec 4).
4. **Lake Pend Oreille (Idaho panhandle):** no water route from the sea, as in our world. Its outlet, the Pend Oreille River, runs north-west into Canada and joins the Columbia just past the border, off the map, and the upper Columbia rapids (Priest Rapids, Rock Island, Kettle Falls) and Box Canyon on the Pend Oreille stay real. The lake is reached two ways (Eric, Dec 4): a road north from Lewiston, and a lake fleet built on the lake that sails the lake and the Clark Fork but cannot reach the sea, as real steamboats ran above the rapids.
5. Everything else follows real data, exactly, since children may learn from it.
6. The map shows a note wherever an override applies, for example: "In our world, Willamette Falls blocks this river at Oregon City." Any fact used in a note is confirmed by QA first.

## Phase 2: Data pipeline

Python scripts turn USGS (United States Geological Survey) elevation, rivers, soils, ores, harbors and ORBIS (Stanford's model of Roman travel costs) sea/river/land transport costs (about 1 : 5 : 52) into compact hex files stored in R2. Runs at build time, never at game time.

- **Scope:** the five states only (California, Oregon, Washington, Nevada, Idaho).
- **Overrides:** apply the geography overrides above as an explicit, documented override list (for example `pipeline/overrides.yaml`) on top of the real hydrology. Never edit source data, so the overrides stay visible and reversible.
- **Confirm the facts the factions rest on,** from source data, before Phase 3 uses them: the navigability breaks (Cascade Rapids, Celilo Falls, Willamette Falls, Hells Canyon); the ore sites (Temescal tin, Eagle Mountain iron, Comstock silver, Ely and Yerington copper, Sierra gold); the main passes (the Sierra passes including Donner, Tehachapi, the Columbia Gorge).

## Phase 3: Campaign loop

Turns, grain and coin, legion upkeep, supply by transport cost, auto-resolve as a stopgap.

- **Generals:** on the campaign map an army stays leaderless after its general dies, as in Rome: Total War 1 (Eric, Dec 5). In battle, a weaker officer takes the banner (#43).
- **QA flag:** the four factions have asymmetric economies (grain against metal against timber against silver). Battle balance batches do not measure campaign balance, so this phase needs a campaign-economy test as well.

## Phase 4: Battles on campaign terrain

A battle loads the real terrain of the hex where the armies meet.

## Phase 5: AI factions and balance

Invented factions with Eric's backstories, campaign AI, long-run balance. Story direction (Eric, Dec 4): family succession inside the Valley, with the other three factions backing rival heirs. The Storyteller's options are in `lore/pitches/`; Eric picks and writes his draft before the Lore Keeper starts.

## Later

Sound and vertex-animated soldiers (moved out of Phase 1 by Eric, Dec 4).

Multiplayer battles (lockstep over the order log; the determinism gate must stay green the whole way), WebGPU on laptop Chrome.
