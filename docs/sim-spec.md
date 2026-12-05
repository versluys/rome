# Battle simulation spec

Owned by the Sim agent. Describes intended behavior; update it in the same PR as any rule change, so QA knows what to measure and Render knows what to show.

## Clock and randomness

- Fixed tick: `SIM.DT` = 1/30 s (`SIM_HZ` = 30 in `src/shared/battle.ts`). Render calls `SIM.step()` a whole number of times per frame.
- `SIM.init({ seed })` seeds the generator (`src/sim/rng.ts`). Every random roll goes through it.
- All trigonometry, `exp` and `log` come from `src/sim/dmath.ts`, so Safari and Chrome compute bit-identical battles.
- Every player order goes through a SIM order function, which logs `{ tick, kind, args }` in `S.orderLog`. `SIM.replay(config, log, ticks)` rebuilds the battle exactly; `SIM.hash()` fingerprints the state.
- Morale is re-evaluated every 0.5 s of game time. Battle AI thinks every 1 s. Victory is checked every 1 s and needs one side with no ready units for 3 checks in a row.

## Unit types (current values in `TYPES`, `src/sim/battle.ts`)

| Type | Men | Role | Notes |
|---|---|---|---|
| Captain and Guard | 16 | Mounted command unit | Inspires units within 70 m (+2 morale); can rally once per cooldown |
| Heavy Infantry | 80 | Line infantry | Can form testudo |
| Warband | 110 | Shock infantry | Big charge bonus; can form shield wall |
| Archers | 60 | Ranged | 150 m range, 30 arrows |
| Skirmishers | 40 | Javelins | 55 m range, 6 javelins, armour-piercing |

## Morale (current behavior)

A unit's morale starts at its base value plus rally and formation bonuses, then loses points for: casualties taken, recent losses, missile fire, flank attacks, nearby routing friends, being the last unit standing, and being badly outnumbered. It gains points for: killing faster than it dies, a captain nearby, steady friends nearby, outnumbering the enemy.

- At 0 or below a ready unit routs. Labels: Wavering under 2.5, Eager over 9, Steady in between.
- A routing unit may rally after 10 s if no enemy is within 60 m (12% chance per check, at most 2 rallies).
- Known gap: morale erodes steadily. RTW units held for a long time and then broke suddenly.

## Melee (current behavior)

- Soldiers hold formation slots until an enemy is within reach, then pick a target and fight.
- Known gap: after contact, soldiers chase their targets and the line turns into a blob instead of fighting along a front.

## Open questions for Eric

- How long should a good unit hold under pressure before it breaks?
- When two lines meet, should the front stay mostly fixed (RTW style), or should a stronger unit visibly push the line back?
