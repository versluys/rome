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

Line cavalry (class `cav`) has rules and AI (below) but no unit in `src/data/units.ts` yet; the approved roster adds Citizen Horse and Clan Riders in #31.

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

### Line cavalry (issue #18)

Units of class `cav` are line cavalry. They move as riders (the `mounted` flag) and fight loose like the general's guard. The rules below apply to `cav` only; the Captain and Guard (`cap`) keeps the mounted rules above, and the general is still the only unit that inspires and rallies.

**Where the charge lands.** Each rider's charge strike is scored by where it hits the target unit (`mountedChargeFactor` in `src/sim/battle.ts`), measured against the target unit's facing as for flank pressure:

| Hit | Charge bonus | Knock-back | Hit chance | Notes |
|---|---|---|---|---|
| Rear (more than about 115 degrees off the facing) | x1.5 | x1.3 | x3 | Rear strikes also lower defence by 70% of defence skill (existing rule) |
| Side | x1.25 | x1.15 | x2 | |
| Front, missile troops, skirmishers or loose order | x1 | x1.15 | x2 | Light troops are ridden over |
| Front, formed foot, not braced | x1 | x1 | x1 | The rule before #18 |
| Front, unit on guard | x0.7 | x0.6 | x1 | The man charged strikes back at once, hit chance x2 |
| Front, shield wall or testudo | x0.5 | x0.4 | x1 | Strikes back, x2 |
| Front, phalanx | none | none | x1 | Strikes back, x3. Only the charge part of R10; the rest of the phalanx rule is a later issue |
| Front, rider against rider | heavy on light x1.25, light on heavy x0.6 | heavy on light x1.3, light on heavy x0.6 | heavy on light x1.5 | Same weight: x1 (the R11 head-on part) |

Heavy cavalry (`weight: 'heavy'`) knocks men back 3.6 m/s instead of 3. A charge into a flank or rear adds 2 flank pressure to a foot unit's morale, a blunted charge 0.3, any other 1.

Measured in `tests/sim/cavalry.test.ts` (test cavalry modelled on Citizen Horse, 40 riders, 6 seeds): in the first 5 s after contact the riders kill 6.3 men charging the rear of a locked heavy infantry unit, 2.5 charging a fresh one from the front (losing 4.8 riders), and 0.8 charging the front of a phalanx (losing 6.7).

**Bogging down.** Line cavalry tires in a static melee. After 4 s of melee (`CAV_BOG_GRACE`) it loses attack and defence, growing evenly to -4 attack and -3 defence 10 s later (`cavBogPenalty`). Out of melee the clock runs down twice as fast as it ran up. In the test, cavalry left 30 s in the side of a locked unit kills 22 and loses 23; the same cavalry kept fresh kills 31 and loses 24.

**Pursuit.** Line cavalry sent after a routing unit chases it for up to 15 s (infantry 6 s), its riders cut down any fleeing man within 25 m even if they have not fought for 7 s, ride at the fleeing man's pace instead of trailing out of reach, and strike fleeing men with 3 times the usual hit chance.

**Cavalry battle AI** (`cavThink`, every 1 s, AI sides only), in order:

1. In melee: after the charge window (6 s of melee), pull out 55 m straight away from the foe if it is foot that is not wavering, or riders that outweigh us by more than 5 to 4. Stay in against wavering foot. The pull-out is a committed move; the next decision comes when the riders arrive.
2. Already charging: keep going, unless the target is formed foot, not engaged, has turned its front to us and is within 70 m. Then ride round instead.
3. Once the armies engage, the hammer: the nearest enemy unit locked in melee within 250 m. Ride first level with the end of its line (22 m beyond it), then to a point 25 m behind it, then charge into its side or rear.
4. Ride clear, 45 m away and back towards our side, of formed enemy foot that is not engaged, faces us and is within 40 m.
5. Otherwise, in order: missile troops no enemy foot or cavalry is guarding (within 35 m), within 200 m once engaged (before that, within their range plus 30 m, or 200 m if they are shooting us); enemy riders within 70 m that are not heavy when we are light; routing units of 4 or more men within 150 m; wavering units within 160 m, from the side or rear.
6. Screen the flank: stand 18 m beyond the end of our line, on the side the unit started on, 8 m back.

If the cavalry is the only kind of unit we have left, it tries the flank for 30 s and then charges whatever is nearest, cycling charge and pull-out.

The infantry AI scores an unengaged enemy cavalry unit as 2.5 times further away than it is, and drops a chase after riders who are not fighting and are more than 40 m off: foot cannot catch horse. An army counts as engaged (the AI's `engage` flag) when cavalry as well as infantry gets within 75 m of the enemy. The `applyPreset` formations put line cavalry on the wings of the infantry line, alternating right and left.

In the test battles (heavy infantry plus cavalry against heavy infantry, both sides AI, 6 seeds), the cavalry never launched a charge at the front of formed foot that was not engaged, launched every charge at a locked unit from its side or rear, charged, pulled out and charged again in all 6 battles, and its side won 6 of 6 against 3 of 6 without it.

### Captain AI

- Rallies routing units first, when the cooldown allows.
- Keeps the general alive to command: if the guard is below 7 men, or is caught in a melee it did not order, and an enemy melee unit is within 42 m, it falls back to a point 25 m behind the nearest friendly unit (infantry first), on that unit's far side from the threat. The chasers then run into our line. It does this only while other friendly units are still on the field; a general with no army left fights. (Riding straight away instead left generals and infantry chasing each other round the field: 13 of 100 battles ran out the 15 minutes.)
- Below 7 men and with no threat near, it rides back to its start point.
- If the guard is under missile fire (has 8 or more men) from a missile unit that no enemy melee unit is guarding (none within 40 m of it), it charges that unit instead of standing still.
- After the army engages, it looks for an enemy unit already in melee within 220 m. Unless it is already behind that unit's line, it first rides to a point 18 m beyond the end of the unit's line and 15 m behind its centre, then charges, so it hits the side or rear rather than the front rank. Otherwise it charges a missile or wavering unit, and failing that waits behind its infantry.
- Why (issue #12): once riders could be hit, the old AI threw the guard into the front rank of engaged units and left a weakened guard standing at its start point while enemy infantry walked up to it. The general died in 15 of 30 battles for the River Republic, against 3 before.

## Open questions for Eric

- Should the general's guard get the line cavalry charge rules (flank and rear multipliers, braced fronts)? Today they apply to `cav` only, so `cap` plays exactly as before #18.
- Should a frontal cavalry charge on steady infantry do more on impact before the riders bog down? Today the guard kills about 3 men in the first 6 s of a frontal charge and loses about 3 riders.

- How long should a good unit hold under pressure before it breaks?
- When two lines meet, should the front stay mostly fixed (RTW style), or should a stronger unit visibly push the line back? Eric answered on #4: the melee should visibly give ground to the stronger unit. #4 builds that on top of the formed line above.
