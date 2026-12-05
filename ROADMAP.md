# Roadmap

Build order: (1) battle sandbox, (2) data pipeline, (3) campaign loop, (4) battles on campaign terrain, (5) AI factions and balance. Eric approves changes to phase goals; the Lead turns the active phase into issues.

## Phase 1: Battle sandbox (current)

Done means: two armies of infantry, archers and skirmishers fight on 3D terrain on an iPhone, with morale, routs, losses and a victory screen, and Eric says the battle feels close to RTW 1.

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
- [ ] Later in phase 1: cavalry beyond the captain's guard, generals, sound, vertex-animated soldiers

## Campaign map (issue #8)

Requirements and agent packages live on issue #8. Work starts with Phase 2 (data) and Phase 3 (campaign), after Phase 1 closes.

### v1 decisions

- Land: North America from the Arctic coast of Alaska and Canada south to Mexico's southern border. Everything south of it is ocean.
- Islands: Cuba, the Bahamas, Hispaniola, Jamaica and Puerto Rico. No Lesser Antilles. No Greenland.
- Southern strait: a hazardous sea channel along Mexico's former southern border joins the Gulf and Caribbean to the Pacific. Two hexes wide.
- North: no Arctic sea passage. Hudson Bay opens from the Atlantic in summer and freezes in winter.

### Future release

- Narrow the southern strait to a one-hex chokepoint that a single fleet can blockade.

## Phase 2: Data pipeline

Python scripts turn USGS elevation, rivers, soils, ores, harbors and ORBIS sea/river/land transport costs (about 1 : 5 : 52) into compact hex files stored in R2. Runs at build time, never at game time.

## Phase 3: Campaign loop

Turns, grain and coin, legion upkeep, supply by transport cost, auto-resolve as a stopgap.

## Phase 4: Battles on campaign terrain

A battle loads the real terrain of the hex where the armies meet.

## Phase 5: AI factions and balance

Invented factions with Eric's backstories, campaign AI, long-run balance.

## Later

Multiplayer battles (lockstep over the order log; the determinism gate must stay green the whole way), WebGPU on laptop Chrome.
