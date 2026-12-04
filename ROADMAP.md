# Roadmap

Eric approves changes to phase goals. The Lead turns the active phase into issues.

## Phase 1: Battle sandbox (active)

Done means: two armies of infantry, archers and skirmishers fight on 3D terrain on an iPhone, with morale, routs, losses and a victory screen, and Eric says the battle feels close to RTW 1.

Already built (imported from the Battle Sandbox artifact): two factions (River Republic, Highland Clans), five unit types, morale and routing, captains and rally, formations (loose, testudo, shield wall, presets, groups), touch camera, minimap, AI vs AI.

Open work:
- [ ] **Melee holds ranks.** After contact, soldiers swarm into a blob. Lines should meet, fight along a front, and push or give ground. (Sim)
- [ ] **Morale collapses like RTW.** Units should hold for a long time, then break suddenly, instead of eroding steadily. Needs Eric's view first. (Sim)
- [ ] **Balance near 50/50.** Baseline: River Republic wins 58%, Highland Clans 40% over 40 seeded battles (`reports/balance/baseline.md`). (Sim, measured by QA)
- [ ] **Split the battle view.** `src/render/battle-view.js` holds camera, input, scene and HUD in one file. Split into `camera/`, `input/`, `scene/`, `hud/` with no behavior change. (Render)
- [ ] **Art direction.** Choose a style that suits procedural animation; first pass on unit silhouettes and faction palettes. (Art)
- [ ] Cavalry beyond the captain's guard, generals, sound. (later in phase 1)

## Phase 2: Data pipeline

Python scripts turn USGS elevation, rivers, soils, ores, harbors and ORBIS sea/river/land transport costs (about 1 : 5 : 52) into compact hex files stored in R2. Runs at build time, never at game time.

## Phase 3: Campaign loop

Turns, grain and coin, legion upkeep, supply by transport cost, auto-resolve as a stopgap.

## Phase 4: Battles on campaign terrain

A battle loads the real terrain of the hex where the armies meet.

## Phase 5: AI factions and balance

Invented factions with Eric's backstories, campaign AI, long-run balance.

## Later

Multiplayer battles (needs the determinism gate to stay green the whole way), WebGPU on laptop Chrome.
