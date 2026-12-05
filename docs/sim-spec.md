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

### Formed melee: lines fight along a front (issue #3)

When two formed units meet, they fight along a front, as in RTW. The contact line stays straight, the ranks behind it keep their places, and men step up as the front rank falls.

- **Slots.** Every man has a slot: files run across the unit's facing, ranks run back from the front (`formationSlot` in `src/sim/battle.ts`). With no enemy in reach he walks back to his slot.
- **Who fights.** A foot soldier fights only an enemy whose body is within his weapon reach plus a short step (`stepOut`): about half the gap to the next file, at least 0.7 m, so 0.7 m for heavy infantry and warbands, about 2 m for skirmishers in loose order, and 30% less for a unit on guard. He picks the enemy closest to the edge of his reach. In a head-on fight that means the front rank fights and the ranks behind wait in their slots, because the enemy front is about 2.3 m from the second rank.
- **How far he leaves his slot.** A fighting foot soldier stays within `stepOut` of his slot. He never chases a target out of the line.
- **Exceptions, where men do leave the line.**
  - Charge: when a unit charges, men of the front rank run up to 3 m out to deliver the charge strike (enemy within 4 m). The ranks behind keep their charge bonus for 2.5 s but stay in their slots.
  - Flank and rear: a man whose nearest enemy (within 6 m) shows him its side or rear (more than about 80 degrees off that enemy unit's facing) closes in on it, up to 5 m from his slot, if his unit is engaged or has been ordered to attack that unit. This is how the end files of an overlapping line fold round the enemy's flank, and how a unit that hits a flank swarms it. A formed enemy front is only ever fought from the line.
  - Pursuit: for 7 s after contact, men chase routing enemies within 12 m (25 m for riders).
  - Riders fight loose: mounted men keep the older rule (enemy within 3.3 m, up to 1.8 m from their slot).
- **The line holds at weapon reach.** In melee the whole formation moves along its facing so the front rank stands about 1 m (85% of weapon reach, never closer than the two bodies allow) from the enemy men it is fighting to its front (`holdLine`). It closes at up to 0.6 m/s (0.3 on guard) and eases back at 0.25 m/s if the enemy crowds in more than 0.3 m. Only fights to the front count: a fight on a flank or in the rear does not drag the formation round or sideways.
- **Filling gaps.** When a man falls, the men behind him in his file move up one rank, and files are kept even. In melee the anchor moves forward as the unit loses depth, so the front rank stays where it is and the rear thins.
- **Flank and rear hits stay local.** Only the men within reach of the attackers turn to fight; the rest of the unit keeps its slots and its facing. The damage comes from morale (flank pressure) and from the defence penalty for strikes from behind (see Mounted combat), not from the whole unit dissolving.
- **Room for give-ground (#4).** The line's position is set in one place, `holdLine`, by a standoff distance. A rule that makes the losing side step back can raise that standoff, and the whole formation moves back still in line and still facing the enemy.

Measured in `tests/sim/formed-melee.test.ts` (head-on, 5 seeds per pairing, sampled every 0.5 s for the first 30 s of melee):

| Measure | Before (#3) | After |
|---|---|---|
| Contact line spread (std dev of each file's front man along the facing, outer two files left out), heavy vs heavy | 0.50 m | 0.19 m |
| Same, heavy vs warband / warband vs warband | 0.54 / 0.48 m | 0.28 / 0.21 m |
| Rear-rank men more than 1 m out of their slot | 60 to 70% | 2 to 5% |
| Men fighting more than 1.2 m out of their slot with no enemy in reach | about 16% | 0% |
| Flank attack: men out of slot, attacked half against far half of the line | 12.0 against 13.7 | 1.5 against 0.4 |

Fewer men fight at once (about 20 per unit in a head-on fight, against about 36 before), so an even heavy infantry fight lasts longer. The pace of heavy infantry against warbands, the matchup in the default armies, is about the same.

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
- When two lines meet, should the front stay mostly fixed (RTW style), or should a stronger unit visibly push the line back? Eric answered on #4: the melee should visibly give ground to the stronger unit. #4 builds that on top of the formed line above.
