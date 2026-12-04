# Battle sim spec

Owner: Sim agent. Update this file whenever a rule changes.

## Clock

- Fixed timestep: 20 ticks per second (`SIM_HZ` in `src/shared/battle.ts`).
- Orders take effect at the start of the tick after they are issued. Every order is logged with its tick, so seed + order log replays a battle exactly.

## Determinism rules

- Randomness comes only from the seeded `Rng` (Mulberry32) in `src/sim/rng.ts`.
- No `Math.random`, `Date.now`, `performance.now`, or transcendental functions (`sin`, `cos`, `atan2`, `exp`, `log`, `pow`). Their results can differ between browsers, which would desync multiplayer. `Math.sqrt` is allowed because IEEE 754 requires it to be exactly rounded.
- Facing is a normalized vector, never an angle. Render converts to angles if it needs them.
- A test scans `src/sim/` for banned calls and fails the build if it finds one.

## Formations (walking skeleton)

- Default army: 8 units per side, 30 files by 5 ranks (150 soldiers per unit, 2,400 total).
- File spacing 1.0 m, rank spacing 1.4 m, up to 0.18 m of seeded jitter per soldier so lines look human.
- Unit position is the center of its front rank.
- Each unit marches at a seeded speed between 1.1 and 1.4 m/s. Soldiers may move up to 1.6 times unit speed to reach their slot, with a seeded personal pace between 0.9 and 1.1.

## Unit states

- `advancing`: march straight ahead along facing.
- `moving`: turn toward a move order's target and march until arrival, then hold.
- `holding`: stand still.
- Any advancing or moving unit halts 1.5 m short of an enemy unit ahead whose frontage overlaps its own. Melee does not exist yet.
