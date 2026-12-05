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

### Reach and body size

- Every soldier has a body radius (`rad`) and a weapon reach (`reach`) from `src/data/units.ts`. Bodies push each other apart until they are `rad + rad` apart.
- Reach counts from the striker's centre to the edge of the target's body. A soldier can strike when the centre-to-centre distance is at most `reach + (target rad - 0.4)`, where 0.4 m is a foot soldier's radius (`meleeReach` and `FOOT_RAD` in `src/sim/battle.ts`). Between two foot soldiers nothing changes (1.15 m). A foot soldier reaches a horse (radius 0.95) at 1.70 m, and two riders reach each other at 2.45 m.
- Why (issue #12): before this rule, bodies kept a foot soldier and a horse 1.35 m apart, but infantry could only strike at 1.15 m. Infantry almost never hit a rider, so 16 riders beat 80 heavy infantry 20 times out of 20 while losing almost nobody.

### Mounted combat

- A unit charges when it runs into contact under an attack order. Each man gets one charge strike (`chg` added to attack) within 2.5 s; the charge is spent on that strike. A unit that breaks contact for 3 s can charge again.
- A mounted charge knocks the target back harder (3 m/s against 1.6 for infantry) and adds flank pressure to the target's morale.
- Strikes from behind a unit's line (more than about 115 degrees off its facing) lower the target's defence by 70% of its defence skill and add heavy flank pressure; strikes from the side add lighter flank pressure.
- Intended results, checked in `tests/sim/mounted-combat.test.ts`: the Captain's guard loses a frontal fight with formed heavy infantry, wins when it charges the rear of a unit already locked in melee (and ends that fight much sooner), and beats archers.

### Captain AI

- Rallies routing units first, when the cooldown allows.
- Keeps the general alive to command: if the guard is below 7 men, or is caught in a melee it did not order, and an enemy melee unit is within 42 m, it falls back to a point 25 m behind the nearest friendly unit (infantry first), on that unit's far side from the threat. The chasers then run into our line. It does this only while other friendly units are still on the field; a general with no army left fights. (Riding straight away instead left generals and infantry chasing each other round the field: 13 of 100 battles ran out the 15 minutes.)
- Below 7 men and with no threat near, it rides back to its start point.
- If the guard is under missile fire (has 8 or more men) from a missile unit that no enemy melee unit is guarding (none within 40 m of it), it charges that unit instead of standing still.
- After the army engages, it looks for an enemy unit already in melee within 220 m. Unless it is already behind that unit's line, it first rides to a point 18 m beyond the end of the unit's line and 15 m behind its centre, then charges, so it hits the side or rear rather than the front rank. Otherwise it charges a missile or wavering unit, and failing that waits behind its infantry.
- Why (issue #12): once riders could be hit, the old AI threw the guard into the front rank of engaged units and left a weakened guard standing at its start point while enemy infantry walked up to it. The general died in 15 of 30 battles for the River Republic, against 3 before.

## Open questions for Eric

- Should a frontal cavalry charge on steady infantry do more on impact before the riders bog down? Today the guard kills about 3 men in the first 6 s of a frontal charge and loses about 3 riders.

- How long should a good unit hold under pressure before it breaks?
- When two lines meet, should the front stay mostly fixed (RTW style), or should a stronger unit visibly push the line back?
