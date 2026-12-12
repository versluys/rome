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

The table above is the sandbox set. The v1 roster in `src/data/units.ts` (#31, #76) adds River Marines, Torcbearers, the two generals' guards (Legate's Horse, Chief's Hearth Riders, class `cap`) and two line cavalry units (class `cav`): Citizen Horse and Clan Riders.

## Morale: hold, then collapse (issue #4)

As in RTW, a good unit holds for most of a fight and then breaks suddenly, and a rout spreads to friends who are already shaken. Eric's anchor (issue #4): a veteran infantry unit in an even melee holds for about a minute before it breaks.

**The situation.** Every 0.5 s a unit's situation is worked out from its base morale plus rally and formation bonuses, then:

| Term | Points | Notes |
|---|---|---|
| Casualties | minus 47 x (share lost)², at most 14 | `casualtyPenalty`. 10% lost costs 0.5, 30% costs 4.2, 45% costs 9.5. Before #4 it was 11 x share lost, a straight line, so units fought on to 70 to 95% losses |
| Recent losses | minus 0.15 per recent loss, at most 5 | Recent losses fade over about 7 s |
| Missile fire, flank and rear attacks | at most 3 and 4 | As before |
| Missile troops caught by melee troops | minus 2 | `MIS_MELEE`, new in #4. Archers and skirmishers fighting foot or riders that are not missile troops; they are not drilled to fight hand to hand. Without it, test cavalry won only 3 of 6 against archers once morale broke units at about half losses |
| Killing faster than dying | plus 1.5 | |
| Captain within 70 m | plus 2 | After his death, an officer holding the banner within 45 m: plus 1 (#43) |
| Steady friends within 60 m | plus 1 each, at most 2 | `STEADY_R`. It was 40 m, closer than units in the default line ever stand (52 m apart), so a line never counted its neighbours |
| Routing friends within 60 m | minus 1.5 each, at most 4.5 | |
| Last unit on the field | minus 6 | Off in QA matchup mode |
| Army strength ratio | minus 4 below 0.3, minus 2 below 0.55, plus 1.5 above 2 | |

**The collapse** (`collapseStep`). While the situation is below the Wavering line (2.5), the unit's shake grows every check by 0.2 to 0.5 (a seeded roll), times (1 + friends routing within 60 m, counted up to 2). Its morale is the situation minus the shake. So once a unit crosses the line it drops through Wavering to Routing in about 2 to 4 s, about twice as fast with a friend routing beside it. If the situation climbs back to 4 or more (a captain rides up, the enemy breaks), the shake fades by 0.5 a check; between 2.5 and 4 it holds.

**Chain rout.** When a unit routs, every friendly unit within 60 m whose morale is already below 5 takes 1.5 shake at once (`ROUT_JOLT`). A Steady neighbour shrugs the rout off; a shaken one is pushed into the collapse. With the 1.5 per routing friend above and the faster collapse, a shaken unit beside a rout breaks within a few seconds.

- At 0 or below a ready unit routs. Labels: Wavering under 2.5, Eager over 9, Steady in between.
- A routing unit may rally after 10 s if no enemy is within 60 m (12% chance per check, at most 2 rallies). Rallying clears the shake.

Measured in `tests/sim/morale.test.ts` and in the QA reports:

| Measure | Before #4 | After |
|---|---|---|
| Even heavy against heavy, contact to rout (median, 30 seeds) | 160 s | 73 s |
| Same, share of the losing unit killed at the rout | 95% | 48% |
| Same, first Wavering to Routing (mean) | 30 s | 2.7 s |
| Same, share of the fight both units are Steady or better (10 seeds) | | 97% |
| Full battles, infantry first melee to rout (median of two 12-seed runs) | 187 s | 70 and 83 s |
| Full battles, share of an infantry unit killed when it routs | 72% | 39% |
| Full battles, time an infantry unit is Wavering before it routs (mean) | 11 s | 2 s |
| AI battle length, median of 100 (QA balance report) | 7:34 | 4:04 |
| Shaken unit (morale about 4) beside a unit that routs: breaks within 6 s | | 5 of 5 (0 of 5 with no rout, 0 of 5 if it was Steady) |

In a full battle infantry holds a little longer than in a lone fight, because friends and the captain support it.

Why 47: at CAS_K 50 the lone hold was 66 s but the AI battle median fell to 3:58, under the 4 minute floor issue #4 sets. 47 gives 73 s and 4:04. Battle length follows the hold time closely: when an infantry unit routs in a full battle, casualties account for about 10 of its lost morale points and every other term for about 1 or less, so battles are now mostly one wave of melee about a minute long.

## Giving ground (issue #4)

Eric (issue #4): "The melee should visibly give ground to the stronger unit." The unit that is losing a frontal melee steps back as a whole, still facing the enemy, and the winner follows; the line stays a line.

- Every morale check a foot unit in melee works out a pressure against the enemy unit most of its men are fighting (`giveGroundSpeed`): (its recent losses minus the enemy's) / (both + 3), plus the morale gap / 8 (at most 0.6 either way), plus 0.3 if it is Wavering. Below 0.1 nothing happens, so an even fight mostly stands and surges a little as luck swings. Above that the unit gives ground at up to 0.4 m/s (`GIVE_MAX`), reached at pressure 0.5.
- Giving ground moves the formation's anchor back along its facing in `holdLine`, as long as the enemy front is still pressing (within 0.5 m of where the line would hold). Men fighting to the front keep within 0.3 m of their slots while the line steps back, so the whole front moves; men turned to face a flank or rear attack keep their usual step.
- The winner's line closes at 0.6 m/s (`holdLine`), faster than the loser can give, so it follows and the fight stays in contact. If the winner does not follow, the loser stops.
- Riders do not give ground.

Measured in `tests/sim/morale.test.ts` (even heavy against heavy, 10 seeds): in the last 20 s before the rout the contact line moves about 4 m towards the unit that breaks, in at least 7 of 10 fights. While a line gives ground its front stays straight (0.10 m spread, against the 0.4 m formed melee allows).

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
- **Flank and rear hits stay local.** Only the men within reach of the attackers turn to fight; the rest of the unit keeps its slots and its facing. The damage comes from morale (flank pressure) and from the defence penalty for strikes from behind (see Mounted combat), not from the whole unit dissolving. The one exception is a line cavalry charge, which drives into the formation and knocks men out of their places (the charge surge, under Line cavalry).
- **Giving ground (#4).** The line's position is set in one place, `holdLine`. A unit that is losing steps its whole formation back from there; see Giving ground below.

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
- For a mounted target, side and rear are judged unit to unit (#87): from where the striker's unit stands (its centre) against the riders' unit's centre and facing, not from where each man stands. Riders fight loose, and riders who surge into a foot unit end up with some of its men behind them; those men are still the unit in front of the riders. A second unit that comes at the riders from behind still counts as a rear attack. For foot targets nothing changes: it is still judged strike by strike.
- Intended results, checked in `tests/sim/mounted-combat.test.ts` with Legate's Horse (`rr_legate`; the tests used the retired sandbox `captain` type until #77): the general's guard loses a frontal fight with formed heavy infantry, wins when it charges the rear of a unit already locked in melee (and ends that fight much sooner), and beats archers.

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

**The charge window.** A line cavalry rider keeps his charge for 4 s (`CAV_CHARGE_WINDOW`) after his unit closes to 12 m; foot and the general's guard keep 2.5 s. Riders who wheel round the end of the line they hit (below) still arrive at the gallop.

**The charge surge (#87).** Eric, on PR #84: "When they hit a unit they stop right at the front rank. There needs to be a cavalry charge surge and impact." A line cavalry rider who lands his charge strike on foot keeps driving into the target instead of stopping at its front rank (`chargeSurge`):

| Hit | Surge depth | Chance to knock down each man in the path |
|---|---|---|
| Rear | 6 m | 90% |
| Side | 5 m | 80% |
| Front, missile troops, skirmishers or loose order | 5 m | 90% |
| Front, formed foot, not braced | 1.5 m | 40% |
| Front, unit on guard | 1.2 m | 25% |
| Front, shield wall or testudo | 0.8 m | 15% |
| Front, phalanx, or any rider | none | none |

Heavy cavalry drives 1.25 times as deep (`SURGE_HEAVY`).

- The rider drives on along his own run (or straight at the man he hit, if he had nearly stopped) at 2 m/s plus half his run speed, slowing as the surge runs out. Each foot soldier in his path (bodies touching, ahead of him) is rolled once: knocked down costs 0.5 m of the surge (`SURGE_KNOCK_COST`), a man who keeps his feet stops the horse 1.5 m sooner (`SURGE_BLOCK_COST`). The man he struck is rolled too if the strike did not kill him.
- While surging, the horse shoulders foot aside (they take 2.5 times the usual push, the horse 0.15) and rides over men on the ground.
- The formation follows its first rider in: the cavalry unit's anchor moves on along its facing by that rider's surge depth, so the rear ranks ride into the gap and the riders' slots end up inside the target. Afterwards line cavalry holds where the charge carried it; it does not ease back out when crowded.
- **Knocked down.** A man knocked down is thrown clear (pushed 3 m/s away from the horse, 3.6 for heavy cavalry, plus 1.5 m/s along the rider's run), lies on the ground for 1.2 to 2.5 s (`SURGE_DOWN`, `SURGE_DOWN_RND`), cannot fight, and defends with half his armour only, like a man running away. He may be trampled: killed with the rider's charge strike chance against his armour alone (about 1 in 7 against Heavy Infantry). Each knock-down adds 0.5 flank pressure to his unit.
- A new order (a move, a pull-out) or a rout ends a surge.

**Riders fold round a flank (#87).** A line cavalry rider with no enemy in reach, whose unit is engaged or attacking, rides at an enemy foot soldier within 12 m whose unit shows him its side or rear (`RIDER_FOLD_R`), up to 10 m from his slot (`RIDER_FOLD_LEASH`). Without this, a 40-rider unit 24 m wide that hit the 5 m deep side of a four-rank unit reached it with 2 or 3 files and the other riders sat idle. A formed front is not ridden at this way, so riders overlapping the front of the unit they charged stay out.

**Why flank charges lost before #87.** Measured with 8 seeds, Citizen Horse charging the side of a fresh Heavy Infantry unit: in the first 10 s the 40 riders landed only about 5 charge strikes per battle and about 7.6 riders fought at once, because only the files that lined up with the 5.4 m deep side could reach it. Over the same 10 s the foot made 279 strikes on riders (hit chance 0.069 each) against 159 rider strikes on foot (0.044), so 2.5 foot died for 3.4 riders. Taking shields away from men struck from the side, or switching off bogging down, changed that by less than one man; the frontage was the cause. Once the surge put more riders into the fight, riders deep in the formation were struck by foot they had ridden past, which counted as rear strikes on the riders and broke them on flank pressure (cavalry broke in 4 of 8 side charges on a locked unit, against 0 of 8 before); the unit-to-unit rule above is the fix for that.

Measured in `tests/sim/charge-surge.test.ts` and a scratch run of the same cases with 8 seeds (riders charge Heavy Infantry facing away from them or locked in melee to its front, AI off so nobody pulls out; first 10 s after contact, then who breaks first within 120 s):

| Case | Before #87: foot killed / riders lost | After | Breaks first, before / after |
|---|---|---|---|
| Citizen Horse, side of a fresh unit | 2.5 / 3.4 | 8.0 / 4.1 | riders 6 of 8 / riders 8 of 8 |
| Clan Riders, side of a fresh unit | 2.0 / 3.8 | 7.3 / 4.0 | riders 8 / riders 8 |
| Citizen Horse, side of a locked unit | 2.6 / 1.9 | 11.6 / 2.5 | foot 7 / foot 7 (riders 1) |
| Clan Riders, side of a locked unit | 2.1 / 1.9 | 12.9 / 2.4 | foot 8 / foot 8 |
| Citizen Horse, rear of a locked unit | 14.0 / 5.5 | 26.8 / 2.0 | foot 6 (riders 2) / foot 8 |
| Clan Riders, rear of a locked unit | 10.4 / 8.9 | 32.1 / 0.6 | foot 8 / foot 8 |
| Citizen Horse, front of a fresh unit | 4.4 / 9.6 | 6.9 / 7.3 | riders 8 / riders 8 |
| Clan Riders, front of a fresh unit | 2.4 / 11.0 | 6.1 / 11.0 | riders 8 / riders 8 |
| Citizen Horse, front of a unit on guard | 2.0 / 9.0 | 6.0 / 10.3 | riders 8 / riders 8 |
| Clan Riders, front of a unit on guard | 3.8 / 11.3 | 6.6 / 14.1 | riders 8 / riders 8 |

In the first 5 s of a rear charge on a locked unit about 11 riders are inside its formation and about 37 of its men are on the ground at once; into a braced front, 0 to 1 riders and 5 to 7 men.

Riders left in a static melee in the side of a fresh Heavy Infantry unit still lose it: from 10 to 30 s after contact Citizen Horse kills 2.4 and loses 9.8, and breaks 20 to 49 s in (67 to 108 s before #87, when fewer riders were in the fight). Switching off bogging down entirely still leaves it at 7 killed to 10.6 lost over those 20 s: Heavy Infantry (attack 10, defence 16 with its shield) outfights Citizen Horse (attack 9, defence 12) man for man, as the counter chart intends. The cavalry AI pulls out and charges again; with it on, Citizen Horse breaks a fresh unit that leaves its flank open in 8 of 8 runs (0 of 8 before).

In `tests/sim/cavalry.test.ts` (test cavalry modelled on Citizen Horse, 40 riders, 6 seeds), in the first 5 s after contact the riders kill 25 men charging the rear of a locked heavy infantry unit and lose 0.7 (7.5 killed before #87), kill 5 and lose 5 charging a fresh one from the front (2.5 and 4.5 before), and kill 2 and lose 6.8 charging the front of a phalanx (0.8 and 6.5 before).

**Bogging down.** Line cavalry tires in a static melee. After 4 s of melee (`CAV_BOG_GRACE`) it loses attack and defence, growing evenly to -4 attack and -3 defence 10 s later (`cavBogPenalty`). Out of melee the clock runs down twice as fast as it ran up. In the test, cavalry left 30 s in the side of a locked unit kills 18 and loses 25; the same cavalry kept fresh kills 32 and loses 29. (Numbers since #87.)

**Pursuit.** Line cavalry sent after a routing unit chases it for up to 15 s (infantry 6 s), its riders cut down any fleeing man within 25 m even if they have not fought for 7 s, ride at the fleeing man's pace instead of trailing out of reach, and strike fleeing men with 3 times the usual hit chance.

**Cavalry battle AI** (`cavThink`, every 1 s, AI sides only), in order:

1. In melee: after the charge window (6 s of melee), pull out 55 m straight away from the foe if it is foot that is not wavering, or riders that outweigh us by more than 5 to 4. Stay in against wavering foot. The pull-out is a committed move; the next decision comes when the riders arrive. If the pull-out point lies within 50 m of the field edge, it swings round the foe towards the middle of the field (see Never into the edge, below).
2. Already charging: keep going, unless the target is formed foot, not engaged, has turned its front to us and is within 70 m. Then ride round instead. Cavalry that is alone (below) does not ride round foot that is chasing it (whose attack order targets it); it charges home (#94).
3. Once the armies engage, the hammer: the nearest enemy unit locked in melee within 250 m. Ride first level with the end of its line (22 m beyond it), then to a point 25 m behind it, then charge into its side or rear.
4. Ride clear, 45 m away and back towards our side, of formed enemy foot that is not engaged, faces us and is within 40 m, swinging away from the field edge if that point lies within 50 m of it. Cavalry that is alone charges that foot instead, once it is fresh (#94, below).
5. Otherwise, in order: missile troops no enemy foot or cavalry is guarding (within 35 m), within 200 m once engaged (before that, within their range plus 30 m, or 200 m if they are shooting us); enemy riders within 70 m that are not heavy when we are light; routing units of 4 or more men within 150 m; wavering units within 160 m, from the side or rear.
6. Screen the flank: stand 18 m beyond the end of our line, on the side the unit started on, 8 m back.

If the cavalry is the only kind of unit we have left (alone: no foot or missile troops on our side), it tries the flank for 30 s and then charges whatever is nearest, cycling charge and pull-out. A unit that is chasing it is charged at once instead of ridden round, once the riders are fresh (#94).

The infantry AI scores an unengaged enemy cavalry unit as 2.5 times further away than it is, and drops a chase after riders who are not fighting and are more than 40 m off: foot cannot catch horse. An army counts as engaged (the AI's `engage` flag) when cavalry as well as infantry gets within 75 m of the enemy. The `applyPreset` formations put line cavalry on the wings of the infantry line, alternating right and left.

In the test battles (heavy infantry plus cavalry against heavy infantry, both sides AI, 6 seeds), the cavalry never launched a charge at the front of formed foot that was not engaged and launched every charge at a locked unit from its side or rear. Since #87 its first charge breaks the locked unit outright in 3 of 6 battles; in the other 3 it charged, pulled out and charged again. Its side won 6 of 6 against 2 of 6 without it.

**Chased cavalry (#94).** One on one against a single formed foot unit (the QA matchup arena), rule 4 used to fire every second while the foot chased the riders, so they rode straight away until they were pinned in a corner of the field, where the pull-out point was clamped onto their own position, and died there in a frontal melee at the halt. The "alone" fallback never started, because its 30 s wait only counted in step 5. River Marines beat both line cavalry units 20 of 20 in both directions. Now:

- **Never into the edge.** Every ride-clear and pull-out point of the cavalry AI stays at least 50 m inside the field edge (`CAV_EDGE`, `cavRideClear`). If the usual point is closer, the ride swings round its starting point (the foe for a pull-out, the riders for a ride-clear) towards the middle of the field, 45 degrees at a time, until the point is in open ground. Away from the edges the point is exactly the one used before, so full battles that never come near an edge play out bit for bit as before.
- **Alone and chased: turn and charge.** Riding clear only helps when there is a line to ride back to. Cavalry that is alone charges formed foot that closes within 40 m facing it (rule 4), charges a unit that is chasing it however far off (step 5) rather than riding round it, and does not break off that charge to ride round (rule 2). Riding round a chaser does not work: the foot turns with the riders (0.9 rad/s is enough at any radius they can ride), catches them side-on as they wheel and fights them at the halt.
- **But only when fresh.** A charge needs riders who have got over their last fight. The riders count as fresh when what their flank pressure and recent losses cost their morale (as `morale` counts them: flank pressure x 0.2 up to 4, recent losses x 0.15 up to 5) is under 1 point (`CAV_FRESH`). Riders who have just pulled out are not: turning their backs on the foot cost them about 16 flank pressure in 1.5 s in a traced fight. Until they are fresh they ride clear (away from the edge) whenever the chaser is within 70 m (`CAV_SHAKEN_GAP`), and wait for it further off. So a lone cavalry unit chased by foot circles the field and comes back at it, instead of backing into a corner.

What it does not change: rule 1's pull-out timing and the fight itself. Measured with 20 seeds before writing it: staying in melee instead of pulling out loses 20 of 20; pulling out after 3 or 4.5 s instead of 6, or swinging the pull-out 60 or 90 degrees to the side, or charging without waiting to be fresh, all land within a seed or two of the rule above.

Measured in the QA matchup matrix (20 seeds a cell, both directions) and in `tests/sim/cavalry-chase.test.ts` (4 seeds: Citizen Horse chased by River Marines never comes within 50 m of the edge and lands a charge no later than its first contact; Clan Riders started 90 m from a corner do not back into it; on main both fail with the riders about 29 m from the edge):

| Row beats column (20 seeds) | Before #94 | After |
|---|---|---|
| Citizen Horse vs River Marines | 0% | 40% |
| River Marines vs Citizen Horse | 100% | 60% |
| Clan Riders vs River Marines | 0% | 15% |
| River Marines vs Clan Riders | 100% | 90% |
| Heavy Infantry, Torcbearers, Warband vs either line cavalry unit, both directions | foot 100% | foot 100% |
| Archers and Skirmishers vs either line cavalry unit, both directions | cavalry 100% | cavalry 100% |
| Chief's Hearth Riders vs Citizen Horse / Clan Riders | 40% / 60% | 20% / 45% |
| Legate's Horse vs Citizen Horse / Clan Riders | 75% / 85% | 80% / 85% |
| Captain and Guard (retired sandbox type) vs Citizen Horse / Clan Riders | 100% / 100% | 90% / 90% |

Full battles: 99 of the 100 seeded AI battles of the QA balance report play out bit for bit as before (no cavalry unit there rides clear near an edge or is left alone and chased); in the other (seed 100) the same side wins, 6 s later. The faction split is unchanged at 49% River Republic, 51% Highland Clans (±10), median length 3:45.

The cavalry now wins about 40% (Citizen Horse) and 15% (Clan Riders) of its fights with River Marines, against none before. The rest of the gap to the counter chart's "cavalry wins" is in the fight itself, not the AI: a frontal charge into unbraced Marines trades about one rider for each Marine killed, and with half the men the riders reach the casualty penalty twice as fast. Closing it is a numbers question for the Unit Designer (#116) or a charge-rule question for Eric.

### Captain AI

- Rallies routing units first, when the cooldown allows.
- Keeps the general alive to command: if the guard is below 7 men, or is caught in a melee it did not order, and an enemy melee unit is within 42 m, it falls back to a point 25 m behind the nearest friendly unit (infantry first), on that unit's far side from the threat. The chasers then run into our line. It does this only while other friendly units are still on the field; a general with no army left fights. (Riding straight away instead left generals and infantry chasing each other round the field: 13 of 100 battles ran out the 15 minutes.)
- Below 7 men and with no threat near, it rides back to its start point.
- If the guard is under missile fire (has 8 or more men) from a missile unit that no enemy melee unit is guarding (none within 40 m of it), it charges that unit instead of standing still.
- After the army engages, it looks for an enemy unit already in melee within 220 m. Unless it is already behind that unit's line, it first rides to a point 18 m beyond the end of the unit's line and 15 m behind its centre, then charges, so it hits the side or rear rather than the front rank. Otherwise it charges a missile or wavering unit, and failing that waits behind its infantry.
- Why (issue #12): once riders could be hit, the old AI threw the guard into the front rank of engaged units and left a weakened guard standing at its start point while enemy infantry walked up to it. The general died in 15 of 30 battles for the River Republic, against 3 before.
- The same AI keeps running the guard after the general dies; the officer holding the banner rallies with the officer's numbers below.

### The general's death and the banner (issue #43)

Eric, on PR #39: "If the captain is killed the rest of the army loses morale. The banner switches to a lesser ranked officer." He confirmed the officer is weaker than the general. On PR #55 he asked for the messages "General Marin is dead", then "Captain Fremont takes command".

The general is one rider of his guard unit (class `cap`, `isCap`) with 4 hit points; each other rider has 1.

**When the general dies.**
- Every unit on his side takes a morale shock of 6 that fades over about 90 s, once (`capShock`, unchanged). `S.capDead[side]` becomes true and stays true.
- Event, kind `cap`: "<general> is dead", with the general's name from the army list (`ArmySpec.captain`, for example "Legate Cassian is dead"), or the guard unit's name if the list has none.
- If the guard unit is named after him (its name in the army list equals `ArmySpec.captain`, as in the v1 lists), the unit is renamed "<general>'s Guard" ("Legate Cassian's Guard") right after that event, in `u.name` and so in every later line and on the unit card (#97). The name does not change again when officers fall. A guard with a name of its own ("Legate's Horse") keeps it.
- The banner lies on the ground for 3 s (`BANNER_PICKUP`). Nobody holds it: no aura, no rally.

**The hand-off.** After those 3 s the surviving rider of the guard nearest to where the bearer fell takes up the banner as an officer. A routing guard can still pick it up; its aura and rally only work while the guard is not routing.
- The guard unit's `capSoldier` becomes that rider and `S.captain[side]` still points at the guard unit. He gets `officer` (his rank and name) and 2 hit points (`OFFICER_HP`). `isCap` stays false: it marks the general only.
- Event, kind `handoff`: "<rank> <name> takes command", for example "Captain Fremont takes command".
- Names are placeholders, in order per side, in `PLACEHOLDER_OFFICERS` in `src/sim/battle.ts`; real names will come from `src/data/` once Eric approves a list. If a side's list runs out, the text is "The standard-bearer takes command".

**The officer commands, less well than the general.**

| | General | Officer | Constants |
|---|---|---|---|
| Inspire aura | plus 2 within 70 m | plus 1 within 45 m | `CAP_INSPIRE`, `CAP_INSPIRE_R`, `OFFICER_INSPIRE`, `OFFICER_INSPIRE_R` |
| Rally reach | routing units within 90 m | within 60 m | `CAP_RALLY_R`, `OFFICER_RALLY_R` |
| Rally bonus | 6 (fades over about 20 s) | 4, the same as a unit that rallies on its own | `CAP_RALLY_BONUS`, `OFFICER_RALLY_BONUS` |
| Rally cooldown | 50 s | 80 s | `CAP_RALLY_CD`, `OFFICER_RALLY_CD` |
| Hit points | 4 | 2 | `OFFICER_HP` |

The 45 m aura covers the unit he rides behind and not much more; the general's 70 m covers about three units of a line. The side's rally cooldown carries over: an officer who takes the banner while the general's rally is cooling down waits for it.

**When an officer dies.** Event, kind `cap`: "<rank> <name> is dead". No morale shock. The banner lies on the ground for 3 s again, then the next nearest rider takes it up with the next name. This goes on while the guard has riders.

**Nobody takes over** if the guard has no living rider when the 3 s are up: the general was its last man, or the rest were cut down or fled meanwhile. Then no `handoff` event follows the `cap` one.

**How Render reads it.** An officer holds the banner when `S.capDead[side]` is true, the guard unit `S.captain[side]` has state `ready` and its `capSoldier` is alive. The general holds it when `S.capDead[side]` is false under the same conditions. Otherwise nobody does. No contract field was added.

Measured in `tests/sim/succession.test.ts` (scripted, AI off; the tests kill riders through the sim's own kill path): the death event, a 3 s gap with no holder, the hand-off to the nearest rider, the guard's name and verb before and after the death (#97), one shock only, no hand-off when the guard is gone, the officer's aura (a unit about 36 m from him is inspired and loses exactly 1 morale when he falls; one about 54 m away is not inspired, though the general, 52 m from it, inspired it), and his rally (a routing unit about 46 m away rallies with bonus 4, one about 69 m away stays routing, cooldown 80 s; the general rallies both with bonus 6, cooldown 50 s). In 12 default AI battles the general fell in 4, late in each (135 to 153 s), and the banner passed every time.

## What Render can draw

Soldier fields the sim exposes beyond the contract (Render lists them in `src/render/sim-view.ts`):

- `down`: seconds a foot soldier stays knocked down by a charging rider; above 0 means he is on the ground (#87). He also gets a velocity kick (`vx`, `vz`) away from the horse when he goes down.
- `surge`: metres of charge surge a rider has left; above 0 means he is driving into the enemy formation (#87). His position already moves through the ranks; nothing extra is needed to show that.
- `officer`: on a rider of the general's guard who has taken up the banner, his rank and name ("Captain Fremont"); empty for everyone else (#43). The banner holder is the guard unit's `capSoldier` (see The general's death and the banner).

Events (`S.events`, `{ side, text, t, kind }`) Render may style by kind:

- `cap`: the general or an officer is dead ("Legate Cassian is dead", "Captain Fremont is dead"). Rally calls also use `cap` ("Legate Cassian rallies 2 units!"), as before #43; a death message always ends in "is dead".
- `handoff`: an officer takes the banner ("Captain Fremont takes command"), 3 s after the death message.
- No kind: a unit routs ("<unit> is routing!"), rallies on its own ("<unit> has rallied") or is destroyed ("<unit> has been destroyed"). Side 0's unit names take the singular verb and side 1's the plural ("Bear Warband are routing!"), except the general's guard, which is named for one man and takes the singular on both sides ("Chief Brannoc is routing!", then "Chief Brannoc's Guard is routing!") (#97).

## Open questions for Eric

- Should the general's guard get the line cavalry charge rules (flank and rear multipliers, braced fronts, the charge surge)? Today they apply to `cav` only, so `cap` plays as before #18, except that strikes on any riders are judged unit to unit (#87).
- A frontal charge into formed, unbraced foot now does more on impact (Citizen Horse kills about 7 in the first 10 s and loses about 7, against 4 and 10 before) and still loses the fight. Is that the right size?
- Riders left in a static melee in the side of a fresh Heavy Infantry unit still lose it once the impact is spent; the intended play is to pull out and charge again. Is that right, or should riders who hold a flank do better?

- Answered on #4: a veteran infantry unit in an even melee holds about a minute, and the melee visibly gives ground to the stronger unit. Both are built above.
- With units breaking at about half losses instead of fighting on to 70 to 95%, AI battles are much shorter than before #4 (see the balance report on the #4 PR). Is the pace right, or should units hold longer in a supported line than alone?
