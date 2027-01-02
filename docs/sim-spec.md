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

## Units below full strength (issue #254)

A campaign unit keeps its losses, so a unit can come to a battle with fewer men than its type has. `men` on its place in the army list (`ArmySlot.men`) says how many. Without `men`, or with the type's full number, the battle is bit for bit the one it was before #254.

**How many men** (`menBrought`). Missing, or not a number, means full strength. Anything else is made to fit instead of stopping the battle: part of a man is dropped, less than 1 becomes 1, more than the type's `men` becomes the type's `men`. `u.start` is the number that really stands on the field. A caller that settles a result by head count, as the campaign does, must hand in a whole number from 1 to the type's `men`.

**Ranks** (`startFiles`). A worn unit keeps the shape of its type on a smaller scale: the front rank is the type's `files` times the square root of the share of men it brings, rounded. From 5 men up it has at least two ranks (the front is at most half the men, rounded up), and it is never narrower than 4 men (`MIN_FILES`, the narrowest front a player can order), or all its men if it has 4 or fewer. A short last rank stands behind the centre, as always. The player can widen or narrow it as usual.

| Unit | Full | Half | Quarter |
|---|---|---|---|
| Heavy Infantry, River Marines | 80: 20 wide, 4 deep | 40: 14 wide, 3 deep | 20: 10 wide, 2 deep |
| Warband | 110: 26, 5 | 55: 18, 4 | 28: 13, 3 |
| Archers | 60: 20, 3 | 30: 14, 3 | 15: 8, 2 |
| Skirmishers | 40: 20, 2 | 20: 10, 2 | 10: 5, 2 |
| General's guard | 16: 8, 2 | 8: 4, 2 | 4: 4, 1 |

**What each rule reads.** After `init` no rule of the fight reads the type's `men`; two rules of the battle AI use it, only to put worn sides and guards on a full scale.

| Rule | Reads |
|---|---|
| Morale: casualties (`casualtyPenalty`), Shattered below 30%, rally only from 25% up | the share left of the men it brought (`n / start`). A worn unit starts with no casualty penalty, as steady as a full one, and breaks at the same share of losses, which is fewer men |
| Army strength (`S.str`), the morale terms that compare it, and who outweighs whom among riders | the men there now, times `val`. A worn army is weaker from the first second: its units lose 2 morale when it stands below 55% of the enemy's strength and 4 below 30%, which even at a quarter against a full army leaves none of them wavering at the start |
| Killed, fled, left | men it brought: `n + killed + fled = start`, always |
| The AI's early attack (`losingShoot`) | strength lost in this battle. The AI stops waiting and attacks when its strength falls below 80% of the enemy's, meant for an army losing the exchange of missiles. Each side is first scaled up by the share of its full strength it brought (`S.came`). Without that, an army at 75% charged in the first second, with no line and no missile phase. An army that is the smaller one from the start has not lost anything yet (#266): if it begins with less than 0.9 of the enemy's strength (`SMALL`), the 80% shrinks in proportion, so at half his strength it attacks early at 44%. Before, any army under 80% charged in the first second with no line and no javelins. Measured for all four rosters at 1 to 2 and at 2 to 3 against each full list, 12 battles a line: with the old rule 8 of the 8 lines have battles in which the small army charges in the first second, with nobody in line and not one javelin thrown (all 12 at 1 to 2, 3 to 12 at 2 to 3). Now it is in line in all 96 battles, shoots 11 to 18% of its missiles, and attacks after 33 to 51 s, when the lines are 75 m apart or the 50 s are over. It still loses all of them: this rule gives it a proper fight, not a win |
| The general's guard: when it charges and when it stays out | see Captain AI |
| Recent losses, flank pressure, missile fire | counts of men and hits, as before. The same blow is a larger share of a small unit, and the casualty penalty shows that |

**The general's guard with few riders** (`guardStrength`). The guard's AI has fixed counts out of 16 riders: below 7 it stays out of the fight, from 8 it rides down a missile unit or a last enemy, from 10 it looks for soft targets (`CAP_MIN`, `CAP_FIGHT`, `CAP_HUNT`).

- With an army left, those counts are men really there. A general who comes with 5 riders does not charge.
- He is not treated as mauled either. A guard that has lost its men in this battle (below 7/16 of what it brought) rides back to its start point, as before. One that simply came small follows 45 m behind the infantry as a full guard does, so he still inspires and rallies. Measured over seeds 1 to 8 between 60 s and 300 s, a guard of 5 has some infantry inspired 64 to 88% of the time, a full guard 48 to 94%.
- With no other unit left, the counts are taken on the scale of what he brought (6 of 6 counts as 16 of 16), so he fights. Without this, two armies reduced to a general with a few riders each stood at their start points for ever.
- A guard that starts with 16 has the same numbers on both scales, so nothing changes for it.
- A general with no riders at all still has his 4 hit points and commands. When he falls there is nobody to take up the banner.

An army with no general has no aura, no rally and no death shock. One man is a unit like any other: he takes every order, routs and is counted. Tests put one man of every type against one man of every type, and every battle ends.

**Measured** (one unit against the same type at full strength, AI on both sides, `matchup` on, 20 seeds, sides swapped every other seed; wins of the worn unit out of 20, and men the full unit loses):

| Type | At 25% | At 50% | At 75% |
|---|---|---|---|
| Heavy Infantry | 0, 8 lost | 0, 23 lost | 0, 32 lost |
| River Marines | 0, 9 | 0, 20 | 2, 33 |
| Torcbearers | 0, 8 | 0, 17 | 3, 24 |
| Warband | 0, 10 | 0, 27 | 0, 36 |
| Citizen Horse | 0, 3 | 0, 7 | 2, 15 |
| Clan Riders | 0, 4 | 0, 8 | 3, 17 |
| Archers | 0, 3 | 0, 9 | 4, 17 |
| Skirmishers | 0, 3 | 0, 7 | 5, 10 |

Whole default armies, 12 seeds: with either side at 50% or 75% the full side wins 12 of 12, in a median of about 230 s at 50% and 300 to 390 s at 75% (407 s when both are full). With both at 50% the Republic wins 8 of 12, with both at 25% 6 of 12, and with both full 4 of 12; 12 battles are too few to read a difference into that.

## Morale: hold, waver, then collapse (issues #4, #123)

As in RTW, a good unit holds for most of a fight, wavers where the player can see it, and then breaks all at once, and a rout spreads to friends who are already shaken. Eric's anchors: on #4 a veteran infantry unit in an even melee held for about a minute. On #123 (Dec 12), after playing: units broke too soon, battles ended too fast and the collapse came with too little warning. He asked for battles of 6 to 8 minutes, units that take more losses or more time before they break, and a visible wavering stage before a rout, long enough to react, with the sudden break itself kept.

**The situation.** Every 0.5 s a unit's situation is worked out from its base morale plus rally and formation bonuses, then:

| Term | Points | Notes |
|---|---|---|
| Casualties | minus 30 x (share lost)², at most 14 | `casualtyPenalty`, `CAS_K`. 10% lost costs 0.3, 30% costs 2.7, 55% costs 9.1. It was 47 from #4 to #123 (45% cost 9.5). Before #4 it was 11 x share lost, a straight line, so units fought on to 70 to 95% losses |
| Recent losses | minus 0.15 per recent loss, at most 5 | Recent losses fade over about 7 s |
| Missile fire | at most 3 | As before |
| Flank and rear attacks | minus 0.2 per point of flank pressure, at most 8 for foot and 4 for riders | `FLANK_CAP` (#123; it was 4 for everyone). Only pressure above 20 reaches the new part, which a charge into a side or rear produces (25 to 80) and a lapped line end (about 5 to 15) does not. Without it, a unit locked in melee and charged in the side sat at morale 3 to 4, just above the Wavering line, for minutes with the riders in its flank. Riders keep 4 so the cavalry rules of #87 and #94 are untouched |
| Missile troops caught by melee troops | minus 2 | `MIS_MELEE`, new in #4. Archers and skirmishers fighting foot or riders that are not missile troops; they are not drilled to fight hand to hand. Without it, test cavalry won only 3 of 6 against archers once morale broke units at about half losses |
| Killing faster than dying | plus 1.5 | |
| Captain within 70 m | plus 2 | After his death, an officer holding the banner within 45 m: plus 1 (#43) |
| Steady friends within 60 m | plus 1 each, at most 2 | `STEADY_R`. It was 40 m, closer than units in the default line ever stand (52 m apart), so a line never counted its neighbours |
| Routing friends within 60 m | minus 1.5 each, at most 4.5 | |
| Last unit on the field | minus 6 | Off in QA matchup mode. An army that makes a stand ignores its morale until half are dead (#301) |
| Army strength ratio | minus 4 below 0.3, minus 2 below 0.55, plus 1.5 above 2 | |

**The shake** (`collapseStep`). While the situation is below the Wavering line (2.5), the unit's shake grows every check by 0.06 to 0.14 (`SHAKE_BASE`, `SHAKE_RND`, a seeded roll), times (1 + 4 x friends routing within 60 m, counted up to 2, `SHAKE_ROUT`). Its morale is the situation minus the shake. Alone, the shake takes about 12 s to cost 2.5 points; beside a rout, 2 to 3 s. If the situation climbs back to 4 or more (a captain rides up, the enemy breaks), the shake fades by 0.5 a check; between 2.5 and 4 it holds. Before #123 it grew by 0.2 to 0.5 a check, times (1 + friends routing), so a unit went from Wavering to Routing in about 2.7 s.

**The wavering stage** (#123, `breaksNow`, `WAVER_MIN`, `WAVER_RND`). The stage is what the player sees between "holding" and "gone".

- A unit starts to waver when its morale falls below 2.5. It stays Wavering (its label, `mlabel`) until its morale climbs back to 3.5 (`WAVER_OUT`), so the label does not flicker.
- The stage is a countdown of 12 s plus up to 8 s more (a seeded roll when it starts). A unit still Wavering when its countdown runs out routs, whatever its morale.
- Until then it does not rout at 0: it fights on, gives ground (Giving ground, below) and its rear ranks edge back.
- Two things cut the stage short. A friend routing within 60 m breaks it as soon as its morale is at 0 or below (the chain rout, below). Morale at or below minus 6 (`WAVER_FLOOR`) breaks it at once, Wavering or not: heavy losses on top of a charge into its flank or rear, or the general's death (minus 6) on a unit already shaken.
- Before #123 every unit routed the moment its morale reached 0.
- Charged in the flank or rear, the countdown runs faster (`waverPace`, `WAVER_FLANK_FREE`, `WAVER_FLANK_K`): it advances by 1 + (flank pressure - 30) / 15 seconds per second, counting only pressure above 30. A line whose end files are lapped carries about 5 to 15 and keeps the full stage; a cavalry charge into the side of a locked unit (25 to 35) barely shortens it; a charge into its rear (40 to 80) runs it out 2 to 4 times as fast. Starting the speed-up at 20 instead (tried, 100 battles) cut the median stage before the first infantry rout of each side from 7.5 s to 4.3 s and the battle median from 6:59 to 6:35, because the unit that breaks first in a full battle is usually the one the enemy cavalry or general has hit (median flank pressure 41 when it breaks).
- The rear ranks of a wavering foot unit edge back: each rank behind the first stands 0.4 m further back per rank than its usual place (`waverDrift`, `WAVER_DRIFT`), growing over the first 4 s, so the formation visibly loosens from the back while its front rank holds. Riders do not.
- A unit lifted clear of the line during the stage (its morale back to 3.5: the general rides up, a reserve hits the enemy, it is pulled out) stops wavering; its countdown starts again from the beginning if it wavers later. In 100 AI battles about 1.7 units a battle waver and recover, and 15% of the infantry units that rout had wavered more than once.
- What the player sees during the stage: the unit card and the morale label read Wavering, the battle log says "<unit> is wavering", the unit gives ground at up to 0.4 m/s if it is losing its fight, and its rear ranks edge back. A stronger visual cue on the field is Render's (see What Render can draw).

**Chain rout.** When a unit routs, every friendly unit within 60 m whose morale is already below 5 takes 1.5 shake at once (`ROUT_JOLT`). A Steady neighbour shrugs the rout off; a shaken one is pushed into the collapse, and with the 1.5 per routing friend above and a lost steady neighbour that drop is usually a shock, so it breaks within a few seconds. The line holds, then goes.

- Labels: Wavering during the stage, Eager over 9, Steady otherwise.
- A routing unit may rally after 10 s if no enemy is within 60 m (12% chance per check, at most 2 rallies). Rallying clears the shake and the stage.

**The pace of melee** (#123, `MELEE_PACE`, `meleePace`). Every melee strike kills with 0.45 times the chance it had before, except riders' charge strikes, riders' strikes into the side or rear of a unit (more than about 80 degrees off its facing), riders fighting riders, the braced front's strike back at riders it meets, and trampling, which keep their old chance. So a fight between lines grinds for minutes, foot lapping a line end included, while the cavalry and the general hitting a flank or rear do as much damage as before #123, and a cavalry fight is as quick as before. Foot fighting riders head-on, either way round, is slowed.

Measured before choosing it:
- With no exception for riders, a side charge on a locked unit broke it within 30 s in 1 of 6 runs and the general's guard no longer won its rear charge.
- With every strike into a side or rear exempt (foot too), slowing the pace further stopped making battles longer (6:08 at 0.45, 6:01 at 0.4), because foot lapping the line ends then decided them.
- Without the rider against rider exception, heavy cavalry beat light cavalry head-on in 4 of 6 runs (one ended with both routed) and the fights took 85 to 150 s, against 5 of 6 in about 40 s before #123. With it: 5 of 6 in 43 to 70 s.

Measured in `tests/sim/morale.test.ts` and in the QA reports:

| Measure | Before #4 | #4 to #123 | After #123 |
|---|---|---|---|
| Even heavy against heavy, contact to rout (median, 30 seeds) | 160 s | 73 s | 206 s (174 to 248) |
| Same, share of the losing unit killed at the rout | 95% | 48% | 63% |
| Same, last Wavering to Routing (median) | 30 s (mean) | 2.7 s | 15.5 s (12.8 to 20.8) |
| Same, share of the fight both units are Steady or better (10 seeds) | | 97% | 93% |
| Full battles, infantry first melee to rout (median, 100 battles) | 187 s | 75 s | 172 s |
| Full battles, share of an infantry unit killed when it routs | 72% | 36 to 39% | 43% |
| Full battles, time an infantry unit is Wavering before it routs | 11 s (mean) | 1.1 s median, 1.8 s mean | 8.0 s median, 8.6 s mean |
| Same, the first infantry unit of each side to rout (median) | | | 7.5 s (a quarter under 3.2 s) |
| AI battle length, median of 100 (QA balance report) | 7:34 | 4:04, then 3:45 | 6:59 (3:12 to 11:40; 10% of battles under 4:49, 10% over 9:44) |
| Shaken unit (morale about 4) beside a unit that routs: breaks within 6 s | | 5 of 5 (0 of 5 with no rout, 0 of 5 if it was Steady) | the same |

In a full battle the 580 infantry routs of 100 battles break three ways: 322 when the stage runs out (median 12.8 s of wavering), 180 in a chain beside a friend that routs (median 0.5 s: the line holds, then goes) and 78 at the morale floor (median 9.1 s). In the lone even melee every losing unit wavered at least 12.8 s before it routed (10 seeds, `tests/sim/morale.test.ts`).

Why 30 and 0.45 (#123): the casualty curve sets how much of a unit is gone when it breaks, the pace sets how long that takes. Tried on the way (an earlier form of the stage, 100 battles unless noted): CAS_K 40 with the pace at 0.65 gave an even heavy melee of 128 s and battles of 5:09 (30 battles); CAS_K 27 to 30 with the pace between 0.55 and 0.7 gave 147 to 171 s and battles of 6:02 to 6:50, with the split between 38% and 49% for the River Republic. CAS_K 30 and the pace at 0.45, with the rider exceptions above, give an even heavy melee of a little over three minutes, a wavering stage of 12 to 20 s and a battle median of about 7 minutes. Before #123 (CAS_K 47): battle length followed the hold time closely, casualties accounted for about 10 of a routing unit's lost morale points and every other term for about 1 or less, so battles were mostly one wave of melee about a minute long.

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
- A charge on foot against foot hits hard once and is spent: see The shock of a charge on foot, below.
- Strikes from behind a unit's line (more than about 115 degrees off its facing) lower the target's defence by 70% of its defence skill and add heavy flank pressure; strikes from the side add lighter flank pressure.
- For a mounted target, side and rear are judged unit to unit (#87): from where the striker's unit stands (its centre) against the riders' unit's centre and facing, not from where each man stands. Riders fight loose, and riders who surge into a foot unit end up with some of its men behind them; those men are still the unit in front of the riders. A second unit that comes at the riders from behind still counts as a rear attack. For foot targets nothing changes: it is still judged strike by strike.
- Intended results, checked in `tests/sim/mounted-combat.test.ts` with Legate's Horse (`rr_legate`; the tests used the retired sandbox `captain` type until #77): the general's guard loses a frontal fight with formed heavy infantry, wins when it charges the rear of a unit already locked in melee (and ends that fight much sooner), and beats archers.

### The shock of a charge on foot (issue #326)

Eric, Dec 31: "Fix the foot charge". Before, the charge strike of a man on foot went at the slow pace of melee (0.45), so a Warband killed about 2 men in the first 5 s and lost to Heavy Infantry, which it should be even with. Tripling its charge in `src/data/units.ts` changed hardly anything.

Now the one charge strike of a man on foot against a foot soldier kills with a multiple of the chance of a blow at full pace (`footShock`), never with less than the pace of melee:

- **The charge.** (charge - 6) x 1.5, at most 6 (`SHOCK_FROM`, `SHOCK_K`, `SHOCK_MAX`). The charge is the unit's own, after its formation and the slope. That gives 6 for the Warband, Torcbearers and the Mourned and 3 for Quarry Swords. Everybody else has a charge of 5 or less and fights as before.
- **Armor** takes it away evenly: x (1 - armor / 10) (`SHOCK_ARMOR`). Heavy Infantry (6) feels 40% of it, a Warband (2) 80%, Sun Axes (9) 10% and Sealed Men nothing. Shields and skill count in the chance to hit, as for any strike.
- **A braced front** takes 30% away when on guard and half in a shield wall or testudo (`SHOCK_GUARD`, `SHOCK_WALL`). The points of a phalanx stop it altogether. From the side or rear none of this helps.
- **A slope.** 10 degrees uphill leaves a charge of 10 with 5.6, so there is no shock. Downhill a charge of 8 or 9 gains. One of 10 is at the limit already.
- **Once.** It is spent with that strike, within 2.5 s of closing to 12 m (6 s in the storm of a gate). Nothing stays behind: the unit then fights at the pace of melee with the skill, armor and morale it has. So a Warband has to win early or wear down.
- **Not for riders.** Charges on horseback, and charges on foot against riders, work exactly as before.

Computer against computer, one unit each, 80 battles a pair on both sides of the field (QA's matchup setup). The rule was chosen on seeds 1001 to 1040 and, for its last step, with a look at other seeds. Seeds 4001 to 4040 were used for nothing but this check:

| First unit wins of 80 | Wanted | Before, seeds 1 to 40 | After | Before, seeds 4001 to 4040 | After |
|---|---|---|---|---|---|
| Warband, Heavy Infantry | even | 15 | 37 | 19 | 38 |
| Warband, Sun Axes | even | 43 | 50 | 30 | 41 |
| Warband, Torcbearers | even | 54 | 33 | 45 | 30 |
| Torcbearers, Heavy Infantry | even | 27 | 41 | 27 | 47 |

In the first 5 s the Warband now kills 7.7 Heavy Infantry and loses 2.4 (2.4 and 2.9 before). After 30 s it is 14.7 to 11.9 (9.6 and 13.3 before). The cost is the third row: Torcbearers hit the lightly armored Warband hard, so that pair went from the Warband's side of even to the other side.

Tried first: the same multiple without armor (0.3 for each point of charge). It made the Warband even with Heavy Infantry but let it win 31 of 40 against Sun Axes. Counting the charge from 4 instead of 6 let Quarry Swords win 11 of 20 against Hinge Guards, which should beat them.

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
| Front, phalanx | none | none | x1 | Strikes back, x3. No flank pressure either. See The phalanx |
| Front, rider against rider | heavy on light x1.25, light on heavy x0.6 | heavy on light x1.3, light on heavy x0.6 | heavy on light x1.5 | Same weight: x1 (the R11 head-on part) |

Heavy cavalry (`weight: 'heavy'`) knocks men back 3.6 m/s instead of 3. A charge into a flank or rear adds 2 flank pressure to a foot unit's morale, 4 if the horse is heavy (`chargeShock`, #278), a blunted charge 0.3, any other 1. So a light charge shocks half as much as a heavy one, and light horse plays as before.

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
- **Knocked down.** A man knocked down is thrown clear (pushed 3 m/s away from the horse, 3.6 for heavy cavalry, plus 1.5 m/s along the rider's run), lies on the ground for 1.2 to 2.5 s (`SURGE_DOWN`, `SURGE_DOWN_RND`; Sealed Men three times as long under heavy horse, see The elites), cannot fight, and defends with half his armour only, like a man running away. He may be trampled: killed with the rider's charge strike chance against his armour alone (about 1 in 7 against Heavy Infantry). Each knock-down adds 0.5 flank pressure to his unit.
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

In `tests/sim/cavalry.test.ts` (test cavalry modelled on Citizen Horse, 40 riders, 6 seeds), in the first 5 s after contact the riders kill 25 men charging the rear of a locked heavy infantry unit and lose 0.7 (7.5 killed before #87), kill 5 and lose 5 charging a fresh one from the front (2.5 and 4.5 before), and kill 2 and lose 6.8 charging the front of a phalanx (0.8 and 6.5 before). Since #123 (foot strikes back at the slower pace, the charge strikes do not): 23.3 killed and 1.5 lost in the rear charge, 4.8 and 1.7 into a fresh front, 2.2 and 3.8 into a phalanx.

**Bogging down.** Line cavalry tires in a static melee. After 4 s of melee (`CAV_BOG_GRACE`) it loses attack and defence, growing evenly to -4 attack and -3 defence 10 s later (`cavBogPenalty`). Out of melee the clock runs down twice as fast as it ran up. In the test, cavalry left 30 s in the side of a locked unit kills 18 and loses 25; the same cavalry kept fresh kills 32 and loses 29. (Numbers since #87.) Since #123 the test holds both units' morale up and counts the 30 s from the moment the riders reach the full penalty (14 s after contact), because with the slower melee who broke first decided it: bogged kills 22 and loses 35, fresh kills 38 and loses 27.

**Pursuit.** Line cavalry sent after a routing unit chases it for up to 15 s (infantry 6 s), its riders cut down any fleeing man within 25 m even if they have not fought for 7 s, ride at the fleeing man's pace instead of trailing out of reach, and strike fleeing men with 3 times the usual hit chance.

**Cavalry battle AI** (`cavThink`, every 1 s, AI sides only), in order:

1. In melee: after the charge window (6 s of melee), pull out 55 m straight away from the foe if it is foot that is not wavering, or riders that outweigh us by more than 5 to 4. Stay in against wavering foot. The pull-out is a committed move; the next decision comes when the riders arrive. If the pull-out point lies within 50 m of the field edge, it swings round the foe towards the middle of the field (see Never into the edge, below).
2. Already charging: keep going, unless the target is formed foot, not engaged, has turned its front to us and is within 70 m. Then ride round instead. Cavalry that is alone (below) does not ride round foot that is chasing it (whose attack order targets it); it charges home (#94).
3. Once the armies engage, the hammer: the nearest enemy unit locked in melee within 250 m. Ride first level with the end of its line (22 m beyond it), then to a point 25 m behind it, then charge into its side or rear.
4. Ride clear, 45 m away and back towards our side, of formed enemy foot that is not engaged, faces us and is within 40 m, swinging away from the field edge if that point lies within 50 m of it. Cavalry that is alone charges that foot instead, once it is fresh (#94, below).
5. Otherwise, in order: missile troops no enemy foot or cavalry is guarding (within 35 m), within 200 m once engaged (before that, within their range plus 30 m, or 200 m if they are shooting us); enemy riders within 70 m that are not heavy when we are light; routing units of 4 or more men within 150 m; wavering units within 160 m, from the side or rear.
6. Screen the flank: stand 18 m beyond the end of our line, on the side the unit started on, 8 m back. Before a wall they wait further back, see "Riders out of bowshot" in "Walls and gates".

If the cavalry is the only kind of unit we have left (alone: no foot or missile troops on our side), it tries the flank for 30 s and then charges whatever is nearest, cycling charge and pull-out. A unit that is chasing it is charged at once instead of ridden round, once the riders are fresh (#94).

The infantry AI scores an unengaged enemy cavalry unit as 2.5 times further away than it is, and drops a chase after riders who are not fighting and are more than 40 m off: foot cannot catch horse. An army counts as engaged (the AI's `engage` flag) when cavalry as well as infantry gets within 75 m of the enemy. The `applyPreset` formations put line cavalry on the wings of the infantry line, alternating right and left.

In the test battles (heavy infantry plus cavalry against heavy infantry, both sides AI, 6 seeds), the cavalry never launched a charge at the front of formed foot that was not engaged and launched every charge at a locked unit from its side or rear. Since #87 its first charge breaks the locked unit outright in 3 of 6 battles; in the other 3 it charged, pulled out and charged again. Its side won 6 of 6 against 2 of 6 without it. Since #123: the first charge breaks the locked unit in 5 of 6 (the foot unit fights longer, so the cavalry arrives while it is still locked), the cycle shows in the sixth, and against the same unit with its morale held up so it cannot break the riders charge, pull out and charge again in 6 of 6. Its side wins 6 of 6 against 4 of 6 without it.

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
- Below 7 men and with no threat near, it rides back to its start point. A guard that came to the battle with fewer than 16 riders is judged a little differently (`guardStrength`, #254): see Units below full strength.
- If the guard is under missile fire (has 8 or more men) from a missile unit that no enemy melee unit is guarding (none within 40 m of it), it charges that unit instead of standing still.
- After the army engages, it looks for an enemy unit already in melee within 220 m. Unless it is already behind that unit's line, it first rides to a point 18 m beyond the end of the unit's line and 15 m behind its centre, then charges, so it hits the side or rear rather than the front rank. Otherwise it charges a missile or wavering unit, and failing that waits behind its infantry.
- Why (issue #12): once riders could be hit, the old AI threw the guard into the front rank of engaged units and left a weakened guard standing at its start point while enemy infantry walked up to it. The general died in 15 of 30 battles for the River Republic, against 3 before.
- The same AI keeps running the guard after the general dies; the officer holding the banner rallies with the officer's numbers below.

**Hit and pull out (#144).** The guard charges, then rides clear and charges again, as line cavalry does (`capPullOut`, `CAP_MELEE_MAX`). After 6 s in a melee it charged into, it pulls out 55 m straight away from the foe (swinging off the field edge, as `cavRideClear` does for line cavalry) if the foe is foot that is still holding (ready and not Wavering), or riders who outweigh the guard (men x `val`) by more than 5 to 4. Against a wavering or routing foe it stays in, and against missile troops (archers, skirmishers), which riders are there to ride down: pulling out of archers let them shoot the guard as it rode away and back, and archers then beat Legate's Horse 16 of 20 in the matchup arena (3 of 20 before). The pull-out is a committed move; when it arrives the AI picks its next target as before, which is usually the same locked unit, so it rides round and charges again.

Why: before #144 the guard stayed in any melee it had charged into until it was down to 6 of its 16 riders. A guard that charged the side of a 110-man warband, or ran into the Clan Riders, ground there for 30 to 60 s while the general's hit points ticked down. In AI battles on seeds 1 to 40, with the default lists and with a third Bowmen added to the River Republic, a general fell in 20 of 80 battles, and the side that lost its general first lost 19 of those 20. How often the general found such a fight depended on the deployment, so small army-list changes moved the faction split through this one event (a third Bowmen: the Legate fell in 8 of 40 battles against 2 of 40 with the default lists). With the rule a general falls in 8 of the same 80 battles (the side that lost him still lost 7 of those 8: losing the general should hurt). Measured in `tests/sim/general-pullout.test.ts`: the Legate's guard against Torcbearers locked with a Legion, 6 seeds, never stays more than about 8 s in a fight with a foe that holds (110 s before), charges 2 to 6 times and survives.

Measured (seeds 1 to 100, AI against AI; the two army-list variants were run locally and are not in `src/data/`):

| Army lists | River Republic wins before #144 | After |
|---|---|---|
| Default (QA balance report) | 43% | 49% (median battle 6:48) |
| Republic adds a third Javelins unit at the centre (x 0, z -80) | 46% | 56% |
| Republic adds a third Bowmen unit (x 0, z -150) | 71% | 68% |

The matchup matrix for both generals' guards against Heavy Infantry, Torcbearers, Warband, Archers, Skirmishers and each other (20 seeds a cell) matches main in every cell within 3 of 20 seeds (the largest move: Chief's Hearth Riders beat Legate's Horse 8 of 20, against 11 of 20, inside the margin of error); no cell is newly flagged.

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
- Event, kind `handoff`: "<rank> <name> takes command", for example "Captain Valerio takes command".
- Names come from the army list (`ArmySpec.officers`), in order. A campaign army brings its faction's, from `src/data/officers.ts` (Eric, Dec 23: a captain needs a name that fits his faction). A list without them takes Aquilar's for side 0 and Morivik's for side 1. If a side's list runs out, the text is "The standard-bearer takes command".

**The officer commands, less well than the general.**

| | General | Officer | Constants |
|---|---|---|---|
| Inspire aura | plus 2 within 70 m | plus 1 within 45 m | `CAP_INSPIRE`, `CAP_INSPIRE_R`, `OFFICER_INSPIRE`, `OFFICER_INSPIRE_R` |
| Rally reach | routing units within 90 m | within 60 m | `CAP_RALLY_R`, `OFFICER_RALLY_R` |
| Rally bonus | 6 (fades over about 20 s) | 4, the same as a unit that rallies on its own | `CAP_RALLY_BONUS`, `OFFICER_RALLY_BONUS` |
| Rally cooldown | 50 s | 80 s | `CAP_RALLY_CD`, `OFFICER_RALLY_CD` |
| Hit points | 4 | 2 | `OFFICER_HP` |

The 45 m aura covers the unit he rides behind and not much more; the general's 70 m covers about three units of a line. The side's rally cooldown carries over: an officer who takes the banner while the general's rally is cooling down waits for it.

**An army that never had a general** (`ArmySpec.led` is `captain`; Eric, Dec 24). The first officer of its list leads from the start, with the officer's numbers in the table above. He stands in the strongest unit of foot, or in the strongest unit when there is no foot. His death shocks nobody, and the next officer takes over after 3 s. Without `led`, an army with no general has nobody in command, as before.

**When an officer dies.** Event, kind `cap`: "<rank> <name> is dead". No morale shock. The banner lies on the ground for 3 s again, then the next nearest rider takes it up with the next name. This goes on while the guard has riders.

**Nobody takes over** if the guard has no living rider when the 3 s are up: the general was its last man, or the rest were cut down or fled meanwhile. Then no `handoff` event follows the `cap` one.

**How Render reads it.** An officer holds the banner when `S.capDead[side]` is true, the guard unit `S.captain[side]` has state `ready` and its `capSoldier` is alive. The general holds it when `S.capDead[side]` is false under the same conditions. Otherwise nobody does. No contract field was added.

Measured in `tests/sim/succession.test.ts` (scripted, AI off; the tests kill riders through the sim's own kill path): the death event, a 3 s gap with no holder, the hand-off to the nearest rider, the guard's name and verb before and after the death (#97), one shock only, no hand-off when the guard is gone, the officer's aura (a unit about 36 m from him is inspired and loses exactly 1 morale when he falls; one about 54 m away is not inspired, though the general, 52 m from it, inspired it), and his rally (a routing unit about 46 m away rallies with bonus 4, one about 69 m away stays routing, cooldown 80 s; the general rallies both with bonus 6, cooldown 50 s). In 12 default AI battles the general fell in 4, late in each (135 to 153 s), and the banner passed every time. Since #123 battles last longer and generals fall less often early on: in the first 5 minutes of 20 default AI battles a general fell in 1 (seed 4, hand-off at about 121 s), so the replay test uses seed 4 and the #97 naming test seed 15.

## Discipline and cohesion (issue #70)

Discipline (`disc` in `src/data/units.ts`, 0 to 1) says how long a unit keeps its ranks. It is separate from morale, which says when the unit runs. From Eric on #55: a veteran unit should hold formation longer, and a lower-experience one should turn into a blob sooner, like the peasants or barbarians of Rome: Total War.

**Cohesion** (`cohesionStep`) runs from 1, drilled ranks, down to a loose mass. Foot in melee lose 0.015 x (1 - discipline) a second, to a floor of half their discipline. Out of melee it returns at 0.02 + 0.06 x discipline a second. Below discipline 0.5 a unit never forms up perfectly (`cohesionCap`). Riders, loose order, testudo and shield wall do not use it.

| Seconds in melee | Heavy Infantry (0.85) | Torcbearers (0.70) | Warband (0.35) |
|---|---|---|---|
| 40 | 0.91 | 0.82 | 0.52 |
| 80 | 0.82 | 0.64 | 0.17 |
| 140 | 0.68 | 0.37 | 0.17 |

**What the player sees** (`formationSlot`, `disorder`): files spread up to 15%, rear ranks up to 35%, each man strays his own way (the front rank only sideways, so the line of contact stays straight), and men not fighting face different ways. It is in the soldiers' positions, so Render has nothing to add.

**What it does.** Attacks on the flank and rear cost a disordered unit up to 1.5 times the morale (`COH_FLANK`). A frontal fight is not affected. A flat defence penalty was tried first (1, then 0.5) and dropped: it only taxed the warband, which then lost to Heavy Infantry and Torcbearers more often than the design allows.

**Closing up.** When a man falls, the ranks close over him after 2 x (1 - discipline) seconds: 0.3 s for Legions, 1.3 s for a warband. Drilled men also step up faster. Men leave the files at the ends first and fill the centre, and a short last rank stands behind the centre, so the front rank is always filled first. Riders close up at once, as before: a delay made Clan Riders lose to Citizen Horse 1 to 19.
## The phalanx (issue #276, rule R10)

A block of spearmen with overlapping shields: a strong front that turns slowly and folds when something hits its side. It is a toggle, like the shield wall (Eric, Dec 4). The numbers are in `src/sim/battle.ts` (`PHX_...`).

| | In phalanx |
|---|---|
| Front | Strikes from the front meet 4 points more defence (`PHX_FRONT`). "Front" means ahead of the unit and of the man who is struck (`phalanxFront`), so a man who has turned to face an attack from the side does not have it |
| Charged from the front | On foot or on horseback: no charge bonus, no knock-back, no flank pressure. Line cavalry is also struck back at once, x3 |
| Moving | Walks at 0.7 of its pace (`PHX_SPEED`), turns at 0.4 (`PHX_TURN`), does not run and has no charge of its own |
| Side and rear | Every bit of flank pressure counts twice (`PHX_FLANK`). The most morale that it can cost stays at 8, but pressure above 30 also runs out the wavering stage faster, and that is what makes it fold |
| Order | Files and ranks stand 10% closer. The men do not leave their places to chase or to fold round an enemy's end. It gives no ground until it wavers |

Four points of defence are a lot, because a strike hits less than half of the time to begin with: the same men lose about half as many to a Legion.

**How it folds.** Test spearmen with the approved numbers but attack 7 and armour 5, 10 battles a line, player's orders. The second unit hits the side 20 s after the lines have met:

| Front, then side | Raised: runs after the side was hit | Not raised (12 battles, attack 6) |
|---|---|---|
| Warband, Warband | 22 s (14 to 26), 0 of 10 hold, 19 men lost | 76 s |
| Legion, Citizen Horse | 13 s (8 to 59), 0 of 10 hold, 19 men lost | 33 s |
| Warband alone | holds | holds 6 of 12 |

**At gates, in passes and on slopes** nothing special applies. It marches through a gate of 12 m and a pass of 23 m while raised and comes out in its old shape. In a gate it holds about twice as long as a Legion (568 s against 277 s, 2 units against 4, 6 battles), and in a pass 23 m wide it won 5 of 6 at 4 against 2, where a Legion won 3 of 6. A pass covers its flanks, so there it has no weak side. Rough or steep ground does not trouble a phalanx more than any other unit.

## How the computer uses its formations (issue #277)

**Phalanx** (`formUp`, `keepsFormation`). It goes up when an enemy who fights hand to hand is within 45 m of the middle of the unit (`FORM_NEAR`, his nearest man) and comes down when none is within 60 m (`FORM_FAR`) and the unit is not in a fight. The gap between the two keeps it from flickering. Enemies behind a wall do not count. Under arrows alone it stays down: it gives no cover from them.

Raised and not yet in a fight, it goes for the enemy melee unit that is nearest to it, whatever it was sent at before. Without that rule it turned after one enemy while another walked up to its side, and it was routed in the first seconds with 2 to 8% of its men lost: Tallas then won 6 of 20 against Aquilar, and 12 of 20 with it.

**Shield wall** (`formUp`, `chargesAt`). The computer raises it for a unit that is not in a fight, in two cases:

- Horse rides at its front, from 45 m. It comes down when no horse is within 60 m. This holds before the attack too, for a line that waits on high ground.
- Foot that lives from its charge (charge of 8 or more: Warband, Quarry Swords, Torcbearers, the Mourned) runs at its front and is within 25 m (`WALL_FOOT`). It comes down when the shock is over, 8 s after the last second in which somebody ran at it (`WALL_SHOCK`).

A unit that lives from its charge itself (the Warband) does the first and not the second: it answers a charge with its own. With enemy foot to run at within 60 m it keeps running, and it lowers the wall for him as soon as the horse no longer comes at its front. The wall is slow, so it is never up for a march without an enemy near. As before, it also goes up under arrows before the attack, where it does little.

In an army that makes a stand, in the open or behind a gate, a unit raises it for any enemy within 45 m and lowers it when he is more than 60 m away. Without that gap it went up and down while he walked to and fro at 45 m. In the open a Warband that is sent at an enemy on foot lowers it and charges. In a gate it keeps it: there the wall is what holds him.

**Tried and dropped,** because each moved Almadena up and one pair stands near the edge already:

- The wall stays up for as long as the unit is in a fight. Palm Shields then stood behind it for about 80 s of their fights instead of 44, and in the same 49 battles a pair Almadena went from 51 to 59% against Tallas, from 51 to 56% against Aquilar and from 61 to 63% against Morivik.
- 15 s after a charge on foot instead of 8. In the same 101 battles against Morivik Almadena won 60% with it, 53% with 8 s and 53% without the rule.

**What the last step (Dec 27) did to the balance.** Computer against computer, starting lists, places swapped every other battle, on seeds that were not used to choose the 8 s:

| Pair | Battles | First one wins, before | After | Battles that end the same (`SIM.hash`) |
|---|---|---|---|---|
| Tallas, Aquilar | 120 | 53% ±9 | the same | 30 of 30 |
| Tallas, Morivik | 120 | 48% ±9 | 47% ±9 | 102 of 120 |
| Tallas, Almadena | 120 | 46% ±9 | the same | 30 of 30 |
| Almadena, Aquilar | 120 | 51% ±9 | the same | 30 of 30 |
| Almadena, Morivik | 120 | 54% ±9 | 58% ±9 | 65 of 120 |
| Aquilar, Morivik | 120 | 49% ±9 | the same | 30 of 30 |

The pairs with Morivik used seeds 201 to 320. The others used 1 to 60 and 201 to 260, and 30 of them were played again with the new rule. Of the 55 battles of Almadena and Morivik that changed, 9 became wins for Almadena and 5 became losses, which is not more than chance. Its Palm Shields meet foot that lives from its charge only there: Aquilar and Tallas have none in their lists. The battles of Tallas and Morivik change because a Warband lowers its wall sooner. At a gate and in a siege the holder fights as before: he had the wall up each time a storm reached him, before and after.

**One on one**, computer on both sides, 20 battles: Palm Shields now beat Kiln Riders and Cornel Lances 20 of 20 (5 and 9 before), and Hide Shields beat Citizen Horse and Kiln Riders 20 of 20 (8 before), because they raise the wall. The chart says even for most of these.

## How the four armies fight (Dec 24)

Whole armies, computer against computer, 40 battles a pair (seeds 1 to 40), places swapped every other battle. The margin is about 15 points. These runs came before Ward Shields were in `src/data/`, so Tallas ran with test numbers (the later ones, with the real units, are in `docs/units/roster.md`, "Tuned in #326"): "9 and 6" is attack 9 and armour 6, the Designer's provisional unit, and "7 and 5" the one that fits the approved chart one on one (10 of 20 against a Legion, 16 against Torcbearers, 6 against Sun Axes, 17 or more against the 15 other units tried). List 1 has White Manes, 2 Ward Shields, Hinge Guards, Hide Shields, Cornel Lances, Dust Riders, Archers and 2 Skirmishers. List 2 has a second Hinge Guards and a second Cornel Lances in place of the Hide Shields and Dust Riders.

| Pair | First one wins | Men lost, first and second | Length |
|---|---|---|---|
| Aquilar, Morivik | 48% | 297 of 576, 339 of 647 | 425 s |
| Almadena, Aquilar | 53% (68% before) | 242 of 547, 284 of 576 | 425 s |
| Almadena, Morivik | 63% (45% before) | 234 of 547, 293 of 647 | 355 s |

| Tallas, wins against | Aquilar | Morivik | Almadena |
|---|---|---|---|
| List 1, Ward Shields 9 and 6 (too strong one on one) | 63% | 43% | 55% |
| List 1, Ward Shields 7 and 5 | 50% | 25% | 28% |
| List 2, Ward Shields 7 and 5, Lances of 36 | 58% | 55% | 65% |
| List 2, Ward Shields 7 and 5, Lances of 33 | 40% | 45% | 43% |

Who does the killing, as a share of the army's kills, over its three enemies:

| Army | Foot | Horse | Missiles | In a word |
|---|---|---|---|---|
| Aquilar | 47 to 58% | 21 to 24% | 18 to 29% | Three Legions grind: 99 to 174 of its kills |
| Morivik | 43 to 55% | 24 to 32% | 20 to 25% | Three Warbands hit at once, about 100 kills, and the riders follow |
| Almadena | 45 to 51% | 20 to 31% | 24 to 29% | Arrows and armour: it loses fewer men than each of its enemies |
| Tallas, list 2 | 41 to 46% | 37 to 44% | 13 to 16% | Two Ward Shields stand raised for four to five minutes each, and two Lances kill about 100 |

(Tallas's enemies and Almadena's losses are from list 1 with "7 and 5".) Step time with 20 units a side: the same as before without formations (0.89 ms), 0.87 against 0.85 ms with two phalanxes and two Palm Shields a side.
## Skirmishers: one volley, then withdraw (issue #106)

Eric confirmed this on Dec 15 and shortened the run on Dec 21. Skirmishers in skirmish mode fight like Roman velites, light javelin men who threw, fell back, and came on again. The same rule runs for the player and the AI (`skirmStep`, `withdraw`, checked every 0.4 s). Archers have a rule of their own (`evade`, below). With skirmish mode off, skirmishers stand and throw until the javelins are gone.

1. **Volley.** With an enemy in range, each man throws one javelin. The volley ends when every man has thrown, or 4 s after the first javelin (`VOLLEY_MAX`), so men out of range do not hold it up.
2. **Withdraw.** The unit runs straight back until it is 4 m (`VOLLEY_CLEAR`) outside its own 55 m range of the unit it threw at. From a normal throwing distance that is a run of about 12 m. The men turn and run; the line keeps its facing. With an enemy on their heels they run 45 m at a time (`VOLLEY_BACK`).
3. **Reset.** It comes forward at once to 85% of its range from an enemy near its post (the ground it held when the cycle began), or back to its post, and throws again. A whole cycle takes about 10 s. It does not go forward to a place within 43 m of enemy melee troops. If it was ordered to attack, it takes up that attack again.

Enemy melee troops cut this short: riders within 38 m, or foot within 38 m once the volley has begun (`SKIRM_EVADE`) or within 24 m if it has not (`SKIRM_STAND`), so skirmishers chased by foot can turn, throw and run again. Backed against the field edge, they stand and throw. Any order from the player ends the cycle, and it begins again from the new position.

**Archers in skirmish mode** (`evade`, #199). It is off for archers unless a player switches it on, and the computer never does, so no battle of the computer against itself changes. With an enemy who fights hand to hand within 42 m they run 45 m straight back, facing him as they arrive, and look again. While they run they get a new order only if he stands within 24 m of where they are heading. Before, they got one every 0.4 s, and each put the ranks back to where the men stood: they made 5 m in the first 6 s and an enemy on foot was 6 m behind them after half a minute. Now they make 25 m and he stays about 40 m behind. Backed against the edge of the field they stand and shoot. Foot that runs as fast as they do leaves them hardly a moment to shoot, so against one unit that is after them alone this saves the archers and wins nothing. Riders still catch them, after 16 s instead of 10.

**The AI's infantry does not chase them** (`kiting`), nor archers in skirmish mode (#199). Foot cannot catch skirmishers who throw and run, just as it cannot catch riders (#18), so it picks a target in the line instead, and drops a chase that is more than 30 m behind. Without this, infantry spent about 350 unit-seconds a battle on hopeless chases (143 on main), and battles ran 8:35.

**Effect,** with the formations rule of #70 on main: over 84 AI battles the split was 43 to 41 and battles averaged 6:58. One on one, skirmishers still lose to all foot or draw.

## Arms and armor (issue #359)

Eric, Dec 25: "forges: both, arms first". A forge can give a unit better arms, better armor or both. A battle gets them as `kit` on the unit's slot (`ArmySlot.kit`), and `Unit.kit` shows them to Render.

**The rule.** A kit changes the chance that a blow or a missile kills, and nothing else: not the men, their pace, reach, drill or formation. `u.T` stays the plain type. All of it is in one place, `outfit` in `src/sim/battle.ts`, whose result is `u.K`.

| Kit | What it does | Number |
|---|---|---|
| Arms | Of the man's blows, 13 in a hundred more kill, and as many more of his arrows and javelins | `KIT_ARMS`, `KIT_SHOT` 0.13 |
| Armor | Stops a share of the blows and missiles that would have killed him: 17 in a hundred, less 1.2 for each point of armor his type wears anyway, never less than 4 | `KIT_ARMOR` 0.17, `KIT_WORN` 0.012, `KIT_LEAST` 0.04 |

So armor stops 15.8 in a hundred for Hide Shields, 14.6 for Warbands, 9.8 for Heavy Infantry, 6.2 for Sun Axes and 4 for Kiln Riders.

**Why a share and not points of attack and armor.** Points were tried first, 1 of attack and up to 1.8 of armor. A point is worth more to whoever is hard to hit already, so in a short first run armor was worth about 14% more men to Heavy Infantry and 8% to Hide Shields, although Hide Shields got twice as many points. A share does what it says for everybody.

**Who counts it.**

| Rule | Arms | Armor |
|---|---|---|
| Blows, charges, and the points of a braced front | yes | yes |
| Arrows | yes | yes |
| Javelins | yes | half: they go through armor, as they do through that of the type |
| A man on the ground under the hooves | no, the horse does it | yes |
| A man who runs or lies on the ground | yes | yes, in full |
| The computer: who is stronger, who leads, who stands in the gate, when riders pull out | yes | yes |
| The odds that morale goes by (`S.str`) | yes | yes |
| Morale, discipline, flank pressure, knock-back | no | no |

For the computer and the odds a man with arms counts for 12 in a hundred more (`KIT_VAL_ARMS`), and one with armor for as many in a hundred more as it stops (`KIT_VAL_ARMOR`).

**Arms help archers and skirmishers too.** Arrowheads and javelin heads came out of the same forges as swords, and a hard, narrow head went through armor better than a soft one. It also plays better: they hardly fight hand to hand, so arms for them would be money thrown away without telling the player. Without it (100 battles) archers with arms won 51, Shade Bows 55 and Skirmishers 54. With it they won 63, 68 and 69, like everybody else.

**A battle without a kit is bit for bit what it was before.** Compared by `SIM.hash` with the code before #359, all 112 the same: 48 battles of all four armies in the open, 22 on the eleven real battlefields, 12 at a gate, and 30 between single units, with phalanxes and shield walls.

### How much a kit is worth

**One type against itself**, computer on both sides, places swapped every other battle. Won: of 100 battles against the same unit without a kit, equal numbers. Worth: how many more men the plain unit needs to win every second battle, from 220 battles with one kit and 200 with both, some of them against 12% or 25% more men. Give or take 2 to 4.

| Type | Arms: won, worth | Armor: won, worth | Both: won, worth |
|---|---|---|---|
| Heavy Infantry | 80, 10% | 70, 8% | 85, 24% |
| River Marines | 71, 14% | 76, 13% | 89, 30% |
| Citizen Horse | 66, 12% | 77, 12% | 87, 26% |
| Legate's Horse | 68, 13% | 67, 12% | 72, 25% |
| Torcbearers | 69, 11% | 69, 12% | 84, 19% |
| Warband | 79, 12% | 85, 14% | 96, 25% |
| Clan Riders | 67, 8% | 72, 12% | 89, 25% |
| Chief's Hearth Riders | 72, 11% | 70, 9% | 78, 23% |
| Ward Shields | 75, 31% | 77, 24% | 89, 28% |
| Cornel Lances | 72, 9% | 67, 8% | 76, 17% |
| Hinge Guards | 75, 12% | 74, 11% | 90, 29% |
| Hide Shields | 71, 9% | 78, 10% | 93, 28% |
| Dust Riders | 72, 11% | 77, 14% | 90, 32% |
| White Manes | 73, 15% | 62, 7% | 76, 22% |
| Sun Axes | 73, 9% | 59, 5% | 83, 14% |
| Palm Shields | 74, 13% | 63, 9% | 80, 25% |
| Quarry Swords | 73, 11% | 72, 12% | 90, 28% |
| Shade Bows | 68, 8% | 61, 10% | 75, 17% |
| Kiln Riders | 73, 10% | 57, 3% | 78, 16% |
| Noon Guard | 67, 11% | 62, 4% | 78, 22% |
| Archers | 63, 11% | 73, 14% | 80, 23% |
| Skirmishers | 69, 11% | 62, 11% | 73, 19% |
| **All, on average** | **71, 12%** | **70, 11%** | **83, 23%** |

- Ward Shields against each other are the odd one out: men at the back of a phalanx are worth little, so it takes many more of them. They win no more battles than others.
- Sun Axes, Kiln Riders and Noon Guard gain least from armor, as they should. Hide Shields gain less than the rule alone would suggest, 10%: a fight ends when morale breaks and not when the men are dead.

**The counters in `docs/units/counters.json`**, 20 battles a pair and 80 for the close ones. The unit that should lose gets the kit. Wins in a hundred, without and with it:

| Who gets it, against whom | Pairs | Arms | Armor | Both |
|---|---|---|---|---|
| Horse on heavy foot | 17 | 15 to 21 | 15 to 22 | 13 to 30 |
| Horse on Ward Shields and Palm Shields | 7 | 0 to 0 | 0 to 0 | 0 to 0 |
| Horse on light foot | 7 | 17 to 20 | 17 to 29 | 22 to 46 |
| Archers and skirmishers on horse | 15 | 0 to 0 | 0 to 0 | 0 to 0 |
| Archers and skirmishers on Ward Shields and Palm Shields | 6 | 0 to 0 | 0 to 0 | 0 to 0 |
| Archers and skirmishers on other foot | 24 | 3 to 3 | 3 to 3 | 3 to 5 |
| Light foot on heavy foot | 16 | 2 to 5 | 2 to 4 | 2 to 14 |
| Light foot on Ward Shields and Palm Shields | 8 | 3 to 5 | 3 to 11 | 3 to 13 |
| Light foot on horse | 10 | 31 to 53 | 31 to 50 | 29 to 70 |
| Generals' guards on foot and horse | 60 | 15 to 19 | 15 to 18 | 15 to 22 |

- **A clear counter holds.** One kit turned none of the pairs that the loser wins at most 1 time in 10, 146 of them.
- **A close one can turn.** Thirteen pairs go over half with one kit. The loser won 22 to 43 in a hundred of all of them before, so they were never safe: River Marines on Quarry Swords, Citizen Horse and Cornel Lances; Hide Shields on Quarry Swords; Quarry Swords on Hinge Guards and Cornel Lances; Hinge Guards on Cornel Lances and Kiln Riders; Clan Riders on Kiln Riders, Hinge Guards and Hide Shields; Citizen Horse on Cornel Lances; Noon Guard on Kiln Riders. This comes with the size: between single units a tenth more strength turns 30 wins in a hundred into about 50.
- **Both together** turn more of these, also Kiln Riders and Hinge Guards (22 to 75). A Warband with both still loses to Ward Shields (30).
- Given to the unit that should win, a kit only makes it surer. In the 51 pairs that should be even, the one with arms wins 64 in a hundred, with armor 60, with both 76.
- About 17 pairs do not match the chart without any kit. That was so before and has nothing to do with #359.

**Whole armies**, the four starting lists, all six pairs of factions, one side with kits, from either faction and from either end of the field, computer against computer:

| Which units have a kit | Battles | Side with kits wins | Its men killed | The other side's | Length, middle (middle 80%) |
|---|---|---|---|---|---|
| None | 240 | 48% | 47% | 47% | 347 s (254 to 504) |
| A third, arms | 240 | 58% | 46% | 49% | 361 s (255 to 489) |
| A third, armor | 240 | 63% | 45% | 48% | 358 s (257 to 522) |
| A third, both | 240 | 71% | 44% | 50% | 349 s (258 to 514) |
| All, arms | 240 | 80% | 44% | 51% | 339 s (254 to 501) |
| All, armor | 240 | 81% | 41% | 51% | 361 s (246 to 487) |
| All, both | 240 | 93% | 37% | 51% | 313 s (239 to 438) |

The margin is about 3 points a line. For the side of one faction against another there are only 20 battles, 11 points either way. The side with all arms won 60 to 100 in a hundred, with all armor 65 to 90, and with both 85 to 100. The battles are about as long and as bloody as before, and even the side with everything has 37 in a hundred of its men killed.

**So a whole army with both kits hardly loses to an equal one.** Each unit is worth what was aimed for, but ten units that are each a quarter stronger add up. If that is too much, the price in metal is the first place to look, then `KIT_ARMS` and `KIT_ARMOR`.

### For settling a battle without playing it

In the campaign's rule (`src/campaign/settle.ts`, strengths to the tenth power) a unit with arms counts for **115** in a hundred, one with armor for **115**, one with both for **132**. Types that wear 8 or more (Sun Axes, Kiln Riders, Noon Guard) count for **106** with armor and 122 with both. As a formula: armor is worth 119.5 less 1.4 for each point the type wears, at least 105.

| Which units have a kit | Real battles | The rule with 115 and 115 |
|---|---|---|
| A third: arms, armor, both | 58, 63, 71 | 62, 62, 73 |
| All: arms, armor, both | 80, 81, 93 | 80, 80, 94 |

- That is off by 4 in a hundred at most, about what chance gives. The numbers come from the same battles, so this is a fit and no test on others.
- One number for armor and the number by type fit these battles equally well, because every starting list has all sorts in it. That plate gains less rests on the battles of one type against itself.
- The numbers are a little higher than the worth above (112 and 111), because a whole army in which every unit is a tenth stronger wins more often than one such unit does.
- Not measured: armies with losses, a stand, a gate. The general's guard is not counted in that rule, so his kit is not either.

## The elites (issue #359)

Eric, Dec 26: "All four picks: A, D, G and J, one per general. Horse archers come last, they need a new rule." Four types carry `elite` in `src/data/units.ts`. What the design wants of them is in `docs/units/elite-options.md`. A battle without an elite is bit for bit what it was before: 112 battles compared by `SIM.hash` with the code before, 48 of all four armies in the open, 22 on the eleven real battlefields, 12 at a gate and 30 between single units.

**No kit.** An elite wears the best there is, so better arms and armor on its slot change nothing, and `Unit.kit` stays empty.

### Sealed Men: a fight with men in iron ends

One against one with a Legion they fought for 9 to 12 minutes, and with each other as long. Left alone they won every one of these (24 of 24 against a Legion, Palm Shields and a Warband): the draws in the design are the ten-minute clock. The cause was the line that gives ground. The Legion stepped back all the time, the Sealed Men are too slow to press it, and only 5 of their 13 files were in contact. Two rules end it, and like the third below they are only about an elite of 14 points of armor or more (`inIron`, `IRON`):

- **Foot gives no ground to them** before it wavers. So the whole front fights.
- **Nobody moves in such a weight for ever.** After 60 s of fighting without a rest (`WEARY_FREE`) the Sealed Men lose defense, up to 6 points over the next 2 minutes (`WEARY_DEF`, `WEARY_GROW`). Rest brings it back twice as fast as it went (`WEARY_REST`). `weary` on a unit counts the seconds.

| Sealed Men against | Before these rules (38 men, 8 duels): won, length | Now (45 men, 20 duels): won, length |
|---|---|---|
| Heavy Infantry | 8, 623 s | 15, 323 s |
| Palm Shields | 8, 637 s | 20, 326 s |
| Sealed Men | 604 s | 337 s |

These lengths count the 50 s the computer waits before it attacks. They stay the hardest foot to kill. A Legion that holds them long enough wears them down in 5 duels of 20. With 39 men it was 11 of 20. An earlier version tired both sides. Then the Sealed Men's army won 76 battles in 100 with them, because every enemy near them tired too.

**Heavy horse keeps them on the ground.** Whom Cornel Lances or Kiln Riders ride down in his iron lies there three times as long as another man, 3.6 to 7.5 s (`IRON_UP`), and light horse does not do this. The rule came with the tuning of all four against each other. Almadena needed 45 Sealed Men to hold its own against three other elites, and with 45 the plain answer to them was gone: heavy horse won 6 duels of 40. Fewer blows or a deeper unit gave it back and cost the army what the men had gained. With the rule heavy horse wins 27 of 40.

**The computer.** Heavy horse rides at men in iron within 220 m before anybody else (`PREY`), and it charges them at once from whatever side. They carry no shield, so their front is no worse than their flank. Riding round, it was caught at the walk by men who only had to turn: Lances and Kiln Riders then won none of 20, and one rider and one Sealed Man circled each other for ever.

**Every small fight ends.** Each elite against every type, 1, 2 and 5 men each, both ways round, with and without the penalty for the last unit on the field, 120 m apart for one man and 220 m for more: 2592 fights, the longest 505 s.

### The Mourned: one charge

They have no rule in a fight. What was missing was judgement (`oneCharge`: an elite on foot with a charge of 8 or more). The computer sent them in with the first line, bare under the arrows, and its army won less often with them than without. Now it does what a player would:

- They stay 22 m behind the line (`RESERVE`) until it has met the enemy, for at most 60 s of the attack, or until an enemy who fights hand to hand is within 30 m.
- Then they pick: foot that is in a fight already counts as 0.6 times as far away, foot with 5 points of armor or more as 0.7 times, a unit that can form a phalanx as 2.5 times.

With the numbers of the design Morivik won 39 battles in 100 with them before this (51 battles) and 57 after (174 battles).

### Long Bolts: a flat shot, and a machine that rests

**How a bolt lands** (`boltHits`; kind 2 only). An arrow or a javelin is judged at the one place where it falls below 1.8 m. A fast, flat one is still up to 10 m short of its man there. A bolt is judged along its whole way instead: it strikes the first man it reaches below his height (1.8 m, a rider 2.4 m), friend or foe, but nobody of the unit that shot it, and is spent on him. It is aimed at the chest and not at the feet. A wall of 5 m stops one that flies lower.

Nearly every bolt now finds somebody in a deep unit, so it needs a much lower chance to kill than the numbers of the design, which were set for bolts that mostly fell short.

**Arrows and javelins have the same fault.** Archers who shoot at a unit 50 m away hit about 7 m short of the man they aimed at, which only counts because somebody of a deep unit stands there. Mending it would be right, and would change every battle of today, so it is left as it is. It would need all missile numbers set again.

**The machine rests on the ground** (`rested`, 0 to 1). It takes 5 s to set up once the unit stands (`BOLT_SET`), and 3 s to pack up before it walks or turns (`BOLT_PACK`). On its rest it turns 35 degrees to either side, so the men keep their places while the target moves. It is wound also when there is nobody to shoot at. In a melee the men let go of it.

**A clear line** (`lineClear`, `sees`). Nobody shoots through his friends. Where the bolt would fly lower than a rider no friend may stand within 0.9 m of its way, or 2.5 m on the second half, where it may stray. Neither may a rise in the ground or a wall. So from far off they shoot over the heads of their own line, and close by they cannot. By themselves they pick the nearest enemy unit that is in no fight and that most of them see clearly. `masked` is true while there are enemies in range and friends or the ground are in the way.

**The computer with them** (`boltThink`). It keeps them 14 m or more behind the middle of its foot. When friends have been in their way for 6 s it looks for another place 25 to 80 m aside. It does not run from whoever comes: packing up takes too long. Its riders, and its foot when it picks an enemy, turn on whoever comes within 65 m of them (`BOLT_GUARD`).

**The computer against them** (`underBolts`). Nobody stands still under bolts he cannot answer. 20 s after the first hit an army without machines of its own goes over to the attack (`BOLT_WAIT`), and an army that makes a stand in the open leaves its place after 40 s (`BOLT_STAND`). Behind a gate it stays. That is the guard against passive battles: to sit behind bolts is to be attacked at once.

### Whistling Bows: horse archers

`MissileStats.riding`. The rules are the same for the player and the computer, as long as skirmish mode is on, which it is from the start.

- **They shoot while they ride,** also backward. Every 0.4 s the unit picks its next 28 m (`ridePlace`): round its enemy at three quarters of its range, 38 m clear of foot that fights hand to hand and 65 m of horse, out of the reach of archers it does not hunt and outside the enemy army rather than through the middle of it. Steep ground, water, walls and gates are closed, and it turns away 60 m before the edge of the field. With horse after it, it draws back toward its own foot. No rule reads woods yet, so it does not avoid them.
- **Who shoots cannot gallop flat out:** 0.75 of the running speed (`RIDE_PACE`). Citizen Horse is faster than that and Kiln Riders are not.
- **The captain's arrow** (`whistle`). At a new enemy he shoots alone, and the others when his arrow has landed. All shoot at that one until he is beaten, in a fight or out of range.
- **The player points at one unit** with an attack order. They hunt it until it is beaten or their arrows are gone. Then they stop: nobody charges for a hunt. A second order sends them in hand to hand. On a march they shoot at whoever is in range. When they stand they draw away from whoever comes, and do not come back by themselves. With Guard on, or with Fire at will off, they keep their place like other troops, unless they are sent at an enemy.

**What answers them.**

| Counter | Why it works |
|---|---|
| Archers on foot | Shade Bows win 102 duels of 120. Plain Archers win 66 of 120, hardly more than half: before the riders got better armor and a better sword arm it was 89. They reach 150 m against 90, and aim ahead of a rider (`RIDE_LEAD`). They shoot at horse archers before others (`SHOOT_RIDERS`) |
| Shields | Foot that stands and is in no fight turns its shields to them wherever they ride. A testudo hardly loses anybody |
| Fast horse | It gains on them while they shoot. The computer's horse chases for 30 s at most and then leaves them alone for 20 s, unless nothing else is left. Horse that is too slow does not try |
| Waiting | They have few arrows. Foot of the computer does not chase them (`kiting`), and their riding up does not pull its line into an early attack |

**The computer with them** (`rideThink`). From the start it hunts one unit, slow foot with little shield at the end of the line if it can, never archers while there are others, and nobody who is in a fight. It looks again every 25 s, breaks off a melee after 2.5 s, and brings them home when nobody is worth an arrow.

### How much an elite helps, and what beats it

The numbers stand in `src/data/units.ts`. They were set in two steps on Dec 26: first with one elite on one side, then with one on both sides, because late in a campaign every faction has its own.

| Elite | Now | After the first step | In the design |
|---|---|---|---|
| Long Bolts | `mis`: atk 1, reload 20, ammo 10, hs 60 | atk 3, ammo 9 | atk 15, reload 7, ammo 22, hs 30 |
| Sealed Men | 45 men, 15 files | 39 men, 13 files | 38 men |
| The Mourned | 48 men, 16 files, atk 18 | 57 men, 19 files, atk 19 | 54 men, 18 files, atk 18 |
| Whistling Bows | atk 8, dsk 5, arm 4, chg 8; `mis`: atk 4, ammo 16 | atk 7, dsk 4, arm 3, chg 4; `mis`: atk 7, ammo 20 | the same in a melee; `mis`: atk 10, ammo 30 |

The goals of the second step, in this order: with an elite on both sides each faction wins within about 8 in 100 of what it wins without elites; no pairing moves by more than about 15; an elite lifts its own army by 8 to 12 against armies without one; each keeps its character and its plain counter.

**Wins in 100 against the three other factions**, computer on both sides, one elite in place of an ordinary unit (Archers, Sun Axes, Torcbearers, Dust Riders):

| | Without elites | With one, against armies without | Both sides with theirs |
|---|---|---|---|
| Aquilar | 48 | 50 | 51 |
| Tallas | 48 | 48 | 42 |
| Almadena | 50 | 70 | 47 |
| Morivik | 54 | 60 | 60 |
| Margin | 4 | 7 | 6 |

| First against second, won by the first | Without elites | Both with one | Change |
|---|---|---|---|
| Aquilar, Tallas | 51 | 72 | 21 |
| Aquilar, Almadena | 43 | 43 | 0 |
| Aquilar, Morivik | 49 | 38 | -11 |
| Tallas, Almadena | 53 | 56 | 3 |
| Tallas, Morivik | 42 | 42 | 0 |
| Almadena, Morivik | 46 | 40 | -6 |

The margin is 7 on a pairing without elites, 10 with, and 12 on the change.

- **The first goal holds.** The largest moves are 6, for Tallas and Morivik.
- **The second holds for five pairings of six.** Aquilar against Tallas moves by 21. Both elites push the same way there: Dust Riders are what Tallas has against Aquilar's archers and machines, and the Whistling Bows that take their place are shot by those archers. With them Tallas wins 28 of 100 against an Aquilar without any elite, and 49 without them.
- **The third gives way.** The Sealed Men add 20 (margin 8), the Mourned 6, Long Bolts 2 and the Whistling Bows nothing (margin 8 each). Almadena is the slow army, which the three other elites are best against. To hold its own against them all, its elite must be worth more than theirs.

| Elite | Against each of the others, without and with |
|---|---|
| Long Bolts (Aquilar) | Tallas 51, 47. Almadena 43, 52. Morivik 49, 52 |
| Whistling Bows (Tallas) | Aquilar 49, 28. Almadena 53, 58. Morivik 42, 58 |
| Sealed Men (Almadena) | Aquilar 57, 80. Tallas 47, 65. Morivik 46, 65 |
| The Mourned (Morivik) | Aquilar 51, 57. Tallas 58, 62. Almadena 54, 62 |

The battles: 100 for each pairing with both elites (seeds from 1300000, and from 1500000 for those with Aquilar), 60 with one (from 1400000), and 194 without (from 20000 and 700000). A dozen sets of numbers were tried on other seeds before. The last change, to the bolts, came after the three pairings without Aquilar had been fought. It does not touch them, but they are not quite blind. All battles ended, the longest after 1081 s. Half of those with an elite on both sides were over after 361 s.

**What a tuner should know.** To see 10 points on one pairing takes about 200 battles before and after. The Mourned hardly answer to small changes of their numbers. When the computer's Whistling Bows hunted Long Bolts, they died behind the enemy's line, and Tallas won less often still.

**One against one**, 20 battles each, places swapped every other battle: battles won by the elite.

| Against | Long Bolts | Sealed Men | The Mourned | Whistling Bows |
|---|---|---|---|---|
| Heavy Infantry | 0 | 15 | 6 | 0 |
| River Marines | 1 | 20 | 20 | 1 |
| Citizen Horse | 0 | 17 | 15 | 6 |
| Torcbearers | 0 | 14 | 15 | 0 |
| Warband | 0 | 15 | 3 | 0 |
| Clan Riders | 0 | 19 | 14 | 4 |
| Ward Shields | 0 | 10 | 1 | 0 |
| Cornel Lances | 0 | 6 | 11 | 5 |
| Hinge Guards | 0 | 20 | 19 | 0 |
| Hide Shields | 1 | 20 | 20 | 0 |
| Dust Riders | 1 | 20 | 20 | 17 |
| Sun Axes | 0 | 12 | 10 | 0 |
| Palm Shields | 0 | 20 | 19 | 0 |
| Quarry Swords | 4 | 20 | 19 | 0 |
| Kiln Riders | 0 | 7 | 16 | 15 |
| Archers | 20 | 20 | 20 | 8 |
| Shade Bows | 20 | 20 | 20 | 1 |
| Skirmishers | 20 | 20 | 20 | 20 |
| Long Bolts |  | 20 | 7 | 2 |
| Sealed Men | 0 |  | 10 | 0 |
| The Mourned | 13 | 12 |  | 0 |
| Whistling Bows | 17 | 20 | 20 |  |


Against two units that work together (Legion and Citizen Horse, Legion and Archers, Palm Shields and Shade Bows, Clan Riders and Archers) no elite won more than 1 of 20.

**The last men go straight at each other.** Once one side of a fight with an elite is down to 3 men, everybody on foot within 8 m leaves his rank (`lastFew`). The Mourned hardly ever run, and the last of them and a Legion walked round each other for ever. Every elite against all pairs of ordinary types, 684 fights without a clock: the longest took 1363 s, the Mourned against Shade Bows and Skirmishers.

## A last stand (issue #301)

Eric, Dec 23: "My men hold their ground and take out as many invaders as possible. Thermopolae." At Thermopylae, in 480 BC, a small Greek force held a narrow pass against a far larger army. He decided that they hold until half are dead and may break after that, that the survivors still get away, that cities get one narrow gate, and that it applies to garrisons and to any army he orders to hold.

Why the rule was needed: the last unit on the field loses 6 morale and an army under 30% of the enemy's strength loses 4 more, so a garrison of one unit with morale 12 started near 2 and ran before the first blow.

**The rule** (`ArmySpec.stand`, `STAND_SHARE`). While fewer than half of the men the army brought are dead, none of its units wavers or routs, whatever its morale. Dead means killed, by any weapon, and is counted over the whole army: a unit may fight to its last man while its army is still under half. While the stand lasts its units gain no shake, never show Wavering, and do not give ground (Giving ground, above). `morale` shows at least 3.5. This holds for a side led by the player and for one led by the computer.

**When half are dead** (`endStand`, `NERVE_RND`, `NERVE_FADE`). An event of kind `stand` says "Half of <army> are dead. The rest may break now". From then on the ordinary morale rules apply, odds and last-unit terms included. Most units would sit far below 0 at that moment and all run in the same tick. So each first gets enough nerve to stand just above the Wavering line, plus up to 3 points (a seeded roll), and the nerve fades with a time constant of 10 s (after 10 s about a third is left). A unit in a hopeless place then runs 6 to 27 s later, and pulls shaken friends along by the usual chain rout. A unit in a good place may fight on.

**How the computer defends** (`standing`). A computer-led army that makes a stand does not attack:

- In the open it takes the best ground within 40 m of where it started: the shift that leaves its foot highest above the ground 12 m in front of them (`goodGround`). It faces the nearest enemy and lets him come. Its foot is on guard and does not follow an enemy who steps back.
- Under arrows with no enemy foot or riders within 55 m (`STAND_READY`), units that know the testudo form it and the others open into loose order, which gives the arrows fewer men to hit. They close up as he comes near. A phalanx goes up at 45 m and comes down when he is more than 60 m away. Units with a shield wall do the same.
- A unit that is not fighting goes for an enemy who is fighting within 35 m of its place (`STAND_HELP`), and comes back once he is more than 55 m from it (`STAND_LEASH`).
- Missile troops shoot from their places. Riders strike at enemies within 140 m of their place (`STAND_RIDE`) and return. The general stays behind the foot.
- It goes over to the attack in three cases: 10 minutes have passed, both armies are the computer's and the standing one is by then the stronger (`LAST_LEG`), or 20 minutes have passed; the enemy is down to a quarter of its strength (`STAND_SALLY`), or the enemy is the computer's too and for 90 s nobody has fought or shot (`STAND_QUIET`). Without the last case two computer armies could wait for each other for ever. A player who attacks may take as long as he likes.
- If both armies make a stand, the computer fights the ordinary way, because somebody has to attack.

An army without `stand` in a battle without walls plays bit for bit as before #301.

## Setting up before the battle (issue #124)

Until `start`, a unit can be put anywhere inside its side's zone, and stands there at once. The geometry is in `src/sim/deploy.ts`, the orders are in `src/sim/battle.ts`.

**The zones** (`S.zones`, worked out in `init`). In the open and on real ground they are two equal rectangles, 600 m wide and 225 m deep: from 75 m in front of the middle of the field (`ZONE_FRONT`) back to 20 m inside its edge (`ZONE_EDGE`). All default starting places lie inside. An archer unit at the front edge stands about 157 m from the default front of the enemy, and its bows reach 150 m on level ground. From higher ground they reach up to 180 m, so there it can shoot from the first second. An army list that starts nearer to the middle, as in tests, moves both zones up as far.

With a wall between the armies, side 1 is the defender. Its zone is all the ground inside the wall (behind the wall of a campaign city 390 m wide and 230 m deep). The attacker keeps the rectangle of the open field. The line of a gate counts as closed, so nobody starts in the gateway or on the other side of it.

**Where a unit can stand** (`placeAt`, `spot`). The point that was asked for, or the nearest one where the whole unit, as wide, as deep and turned as it is, is inside the zone, clear of walls, off steep ground and out of deep water. A ford is allowed. If steep ground or deep water leaves no such place within 10 m more (`FIT_FAR`), the unit stands narrower in the middle of the room there is, by the same rule as in battle (`fitLand`), so it can be set up in a pass. It takes its full width again when it is put on open ground. `placeAt` changes nothing and uses no dice. It takes about 0.01 ms.

**Placing** (`orderPlace`). The unit stands exactly where `placeAt` says, with all its men in their places, and its order is to hold. That place becomes its starting place (`homeX`, `homeZ`), which the computer and the rules for gates use. A unit that is put on its default place gives exactly the battle it would have given untouched. After `start`, or with a point that is no number, the order does nothing.

**Other orders before the start.** Width, facing, loose order, the shield formations and the presets show at once. A unit that was inside its zone stays wholly inside it: if it no longer fits where it stands, it slides to the nearest place where it does, however far that is. Skirmishers 81 m wide at the front edge step back about 25 m for a turn of 45 degrees. A unit that started squeezed on bad ground (a default place can be that) does not leave it for a place more than 20 m away because it raised its shields. It stays, as long as all its men can stand inside the zone there (`stay`). A unit too wide for any place in its zone is made narrower until it fits, and keeps that width. No unit of the roster is too wide for the zones of the campaign, so this only happens inside a small ring of walls. A preset moves into the zone as a whole, so its rows keep their distances. A unit that an army list put outside its zone does not move until it is placed. An `orderMove` before the start is still a march that begins at the start, and placing the unit cancels it.

**Units on top of each other** are allowed. After the start their men push each other aside: two units are untangled within 5 s and then stand still, mixed together in one crowd, and each goes its own way when it gets an order. With all ten units of an army on one spot half of the men still overlap after 30 s, but they part as soon as they are sent apart. Nobody dies of it.

**The computer** keeps the layout of its army list. Placements are in the order log, and a replay of 0 ticks gives an army that is set up and has not started.

## Walls and gates (issue #301)

`BattleConfig.walls` is a list of straight pieces of wall. Nobody walks through one. Missiles fly over it. A gate is the gap between two pieces. The geometry is in `src/sim/walls.ts`.

**What counts as closed.** A man's centre stays 1.5 m from the line of a wall (`WALL_CLEAR`), so Render can draw a wall 2 m thick without men standing in it, and a gate has 3 m less room than its gap. Ends that come within 3.5 m of another piece or of the edge of the field (`WALL_JOIN`) are closed. Two free ends up to 90 m apart are a gate (`GATE_MAX`); further apart is open ground.

**Nobody crosses** (`slide`). After all moving, pushing and knocking back in a tick, every man whose step would cross a wall slides along it instead. Units deployed across a wall start on the side their centre is on. A place in the ranks that would lie behind a wall is moved to the near side of it (`clip`).

**Finding the way** (`route`). When a wall stands between a man or a unit and where it is going, it heads for the next stop on the shortest way: a gate, or a corner of the wall to go round. This holds for orders from the player and the computer, for men who have been cut off from their unit, and for men in flight.

**A unit goes through a gate as a unit** (`wayPoint`). It forms up in front of the gate, facing through it. If it is wider than the gap it narrows to as many files as fit, goes through, and takes its old width again on the other side. A group ordered through ends on the side of the wall that was pointed at.

**A gate the enemy holds is stormed** (Eric, Dec 24: "I do not like having the whole army queue up at a gate and let each unit die off in turn. I need to be able to order charges and surges into the gate. And the soldiers dont use the full width of the gate."). A gate is held when enemy melee troops stand within 45 m of its middle (`GATE_STORM`, `contested`). Then melee units that are sent through it, or at an enemy behind it, do not wait for each other (`storms`):

- **Together.** They go in side by side and through each other, as units do that attack one enemy in the open. There is room for 12 men for each metre of the gap (`GATE_CROWD`, `crowded`): 360 at a gate of 30 m, about four or five units. A unit that fights 18 m inside or more no longer counts, because there is room behind it (`GATE_DEEP`). Without this limit eight units stood in one heap: one man in seven was pushed deep into his neighbour, against one in 40 in the open.
- **Waiting for room.** The units nearest to the gate are called in first (`called`). Every other one has a place of its own (`stormPlace`): in rows of 10 m (`STORM_ROW`) behind the last man of those who are in, and in files 32 m to the left and right of that. When a better place falls free the unit nearest to it moves up. Missile troops keep the places they shoot from.
- **Pressing on.** A unit in the mouth of the gate goes on until a quarter of its front rank is in contact (`surging`, `THIN`). Before, one enemy in reach at a corner of the gate stopped the whole unit there, and it blocked the way for the others.
- **Getting out.** A unit that is sent back through the gate, with no enemy in its way (`bars`), is on its way out of the fight (`gateMode`). It waits for nobody and does not count against the room in the gate, so a fresh unit can take its place. One order is enough: it does not stop to fight until 4 s after it is through (`BREAK_OFF`). Its men turn and run, but the line keeps its facing until it is out, because a line that wheels about in the gate blocks it. Enemies strike the men in reach from behind. With an enemy in its way it fights its way through.
- **The whole gap.** A unit spreads out until it is as wide as the gate, as long as it keeps three ranks (`fitGate`, `GATE_RANKS`). It takes its old width again when it is through and out of the fight.
- **Charges.** An attack order charges from 12 m, as in the open. So does a running move to a place behind the gate (`stormCharge`). The men keep the charge for 6 s and not 2.5 (`STORM_CHARGE`), so that those who come in behind friends still hit with it. A walking move goes in without a charge.
- **No turning away.** A unit that stormed the gate and is sent further in, once or again and again, fights on against the enemy in its way up to 45 m inside, and goes on when he is beaten. This ends once it has been out of the fight for 15 s (`STORM_PRESS`).
- Missile units with ammunition do not storm. They wait beside the way in, not on it, and shoot.

**The next wave** (#319, `orderNextWave`, `nextWave`, `wavePlan`). One press calls the player's tired units out of a gate fight and sends in as many fresh ones as there is room for, at the same enemy. It is one order in the log, and a replay works out the same units again.

- **Tired** (`WAVE_TIRED`): Wavering, or morale under 5 (the line under which a unit is shaken), or a fifth of its men gone. There is no separate tiredness in the battle. In a gate fight Heavy Infantry in front reach a fifth after 75 to 180 s, a Warband after 60 to 90 s, and those behind them much later. The general is never called out.
- **Who counts as a reserve** (`WAVE_NEAR`). Foot that is out of the fight and not shaken. Within a walk of 130 m of the gate whatever its order is. Further off only if it stands idle: no order under way, not on Guard, and not told to halt. So reserves that stand where they deployed count, and one press never pulls away a unit that was sent somewhere else. A unit that has arrived where it was sent, and stands there, is idle.
- **Fresh ones first.** Units that are not tired, the nearest first. When there are none left, a rested unit goes in for one that has lost at least a tenth more of its men (`WAVE_FRESHER`), so waves can go on.
- **How many.** One goes out for each that takes a place, the most worn first. As many go in as the gate has room for (12 men for each metre of the gap, `GATE_CROWD`), also when nobody is tired yet. They run, attack the enemy that the unit they relieve was fighting, and charge.
- **No hole in the gate** (`WAVE_CLOSE`, `waveStep`). A tired unit fights on until its relief is within 40 m of the gate, or waits there for room. If the relief breaks, or gets another order on the way, the tired unit stays. If the enemy the relief was sent at falls meanwhile, it goes for the next one at the gate. Any order that the player gives the tired unit wins over the wave.
- **Where they rest** (`WAVE_BACK`). Those called out leave by the rule "Getting out" and stand 60 m or more in front of the gate, left and right of the way in, facing it.
- `nextWave` says who would go, and is null when nobody fights within 45 m of a gate or nobody can take a place. It changes nothing, uses no dice, and does nothing for the same units while an earlier wave is still on its way.

Waves have no price, because they do not beat a push. The attacker starts where he deployed and presses as soon as he can, against a garrison that stands in the gate, 10 battles a line:

| Units, attacker against garrison | All attack at once: wins, men lost | Waves: wins, men lost |
|---|---|---|
| 3 against 3 | 3 of 10, 139 | 6 of 10, 129 |
| 4 against 3 | 10 of 10, 88 | 10 of 10, 105 |
| 4 against 4 | 9 of 10, 125 | 7 of 10, 144 |
| 5 against 5 | 9 of 10, 163 | 7 of 10, 206 |
| 8 against 4 | 10 of 10, 126 | 10 of 10, 139 |
| 6 against 6, mixed foot | 5 of 10, 268 | 3 of 10, 308 |

**A free gate is passed in a column.** With no enemy at it, the units that want through form a queue in front of it (Eric, Dec 24: units "churn in circles right outside"). The nearest has its turn and keeps it until it is through (`hasTurn`); if it does not get in within 40 s (`QUEUE_PATIENCE`) the next one tries. The others stand in up to three files, 32 m apart and in rows of 20 m, and a file closes up when the place ahead is free (`waitSlot`). Near the gate a unit faces it and steps sideways into its place, because turning a whole unit makes its men run circles. The next unit follows 4 m behind the last rank of the one before (`gatePass`, `QUEUE_GAP`), so eight units pass in about two and a half minutes. For missile units a friend who fights within 22 m of the gate closes it (`gateFight`), until he is down to 60% of his men (`GATE_WORN`) or wavers.

**A new order to the same side of the gate** keeps the queue as it is, so tapping twice costs nothing. A unit that fights in the very gate it is sent through does not turn its back on that enemy (`pressing`); it goes on when the fight is over. In a group no unit is given a place behind a wall or a gate from the point that was tapped, or in the way of those still to come (`groupPlace`, `GATE_EXIT`).

**Nothing reaches through a wall.** Men do not strike, charge, chase or ride down an enemy behind a wall. Skirmishers and the general do not run from an enemy who cannot get at them, and nobody falls back into a wall. Riders do not try to ride round a unit if a wall or a gate is in the way.

**How the computer attacks.** Its foot picks the enemy it has the shortest walk to, which is the one at the gate. Missile troops come up to the wall and shoot over it; they do not go through the gate ahead of the foot while they have arrows. Riders wait outside, out of bowshot, until the gate is free, they are the last of their army or the fight comes out to them.

**Riders out of bowshot** (#397, `outOfShot`, `heldWay`). When the line fights in a gate, the place beside it is just outside the wall, and the archers behind the wall reach it. Riders of the computer who have nothing to do do not stand there. This holds for either side, at an open gate, a shut one and a hole, and only in battles with walls.

- **Where they wait.** Beside the line as ever, but so far back towards their own edge of the field that they are 20 m (`BOW_CLEAR`) out of range of every enemy who has arrows or javelins left and stands beyond a wall or a gate. Against bows of 150 m that is about 75 m before the wall. An enemy in the open does not count.
- **When they leave.** At a run, once such an enemy has them within 3 m of his range (`BOW_NEAR`).
- **When they go in.** When the line has moved inside, and no enemy foot or horse holds the gate or the hole on their way (`contested`).
- **They still come when there is work,** by rules 1 to 5 of the cavalry AI: a fight outside the wall, shooters who come out, the broken, a sally. Enemy horse outside the wall within 70 m of our line counts as near, also when the riders themselves stand further off.
- Until a shut gate falls they wait 85 m before it as before, and further back if somebody reaches that far.

Measured on Dec 27, the same battles with the same seeds before and after, the computer on both sides, the campaign's city wall. The ranges are 95%. "Turned" is how many battles were won that were lost before, and lost that were won, with the chance (p) of a split that uneven if the rule did nothing. The riders' dead include those who died in a fight.

| Attack | Battles | Attacker wins before | Wins now | Turned | Riders brought | Riders dead before, now | Of them shot before, now | Longest before, now |
|---|---|---|---|---|---|---|---|---|
| Tallas's starting army, Almadena's second army and garrison, open gate | 48 | 33 (55 to 80%) | 40 (70 to 91%) | 9 and 2, p = 0.07 | 69 | 33, 15 | 32, 1 | 1129 s, 1344 s |
| the same army, Morivik's starting army at 70%, open gate | 48 | 24 (36 to 64%) | 38 (66 to 88%) | 18 and 4, p = 0.004 | 69 | 29, 20 | 22, 3 | 1075 s, 874 s |
| all four starting armies, each other's second army and garrison, open gate | 96 | 84 (79 to 93%) | 87 (83 to 95%) | 5 and 2, p = 0.45 | 46 | 8, 5 | 6, 0 | 1016 s, 1088 s |
| the same, shut gate, ram | 48 | 38 (66 to 88%) | 36 (61 to 85%) | 1 and 3, p = 0.63 | 46 | 13, 14 | 1, 1 | 953 s, 935 s |
| the same, shut gate, axes | 48 | 39 (68 to 90%) | 39 (68 to 90%) | none | 46 | 13, 13 | 1, 1 | 1175 s, 1175 s |
| the same, shut gate, roof (a hole) and axes | 48 | 36 (61 to 85%) | 34 (57 to 82%) | 0 and 2, p = 0.5 | 46 | 16, 17 | 2, 3 | 1504 s, 1504 s |
| random armies, open gate | 88 | 61 (59 to 78%) | 59 (57 to 76%) | 0 and 2, p = 0.5 | 45 | 11, 7 | 8, 2 | 1097 s, 1097 s |

- **Only Tallas's battles are won more often,** and only those against Morivik by clearly more than chance. Of the four factions Tallas alone lost many riders this way: 24 of 69 were shot in the third line, and now 1. The others lost 1 at most, because their fight in the gate is short.
- **At a shut gate little changes.** Riders were hardly shot there before: they wait 85 m out, and the line that waits is so wide that the place beside it is out of bowshot too. 47 of 48 battles with axes and 45 of 48 with the roof are the same to the last bit.
- **No battle stalls.** All of these ended, and so did 26 more of lopsided armies with riders.
- **The arrows go to others now.** At Almadena's city 20 skirmishers are shot in a battle, and 13 before.
- **Skirmishers do not do the same.** In a trial those with nobody to throw at also fell back out of bowshot. Tallas then won 25 of 43 at Almadena's city, and 37 without it (12 lost that were won, none the other way). The arrows they had drawn hit the foot: 184 were shot in a battle, and 126 without it.
- **Foot that waits for room in the gate** is shot as well, about 30 men in a battle. It has to stand close to take the next place, so it stays. The general is not touched either: 1 or 2 of his guard are shot in a battle.
- The open field is the same: 27 battles (21 in the open or against a stand, 4 on real ground, 2 grand ones) have the hashes of before.

**How the computer holds a gate** (`setPosts`), when it makes a stand and a wall is between the armies:

- Until enemy foot or riders are within 55 m of the gate its foot, skirmishers and general wait 60 m further in (`GATE_WAIT`), so archers have to walk up to the wall to reach them. Then they run to their places.
- One unit of foot, or any number at a gate under 20 m (`GATE_POCKET`): the strongest unit fills the gateway, as wide as the gap allows and at least three deep, its front rank 2.5 m inside. Others stand 38 m in as a reserve.
- Two or three units of foot at a wider gate stand in a half circle round its inner end, facing it. Whoever comes through, or fills the gateway, is met in front and on his side. Further units are a reserve.
- Skirmishers stand 24 m in and throw over the heads of the foot. Archers stand 95 m in, where they still reach the men waiting outside. The general is 52 m in, riders 115 m.

**Battles end.** A general with no foot or horse left stops keeping out of the fight 10 minutes in, if the battle has walls or a stand (`LAST_LEG`). Walls with no gap at all are a mistake in the config: the armies cannot meet.

**Measured** (12 seeds each, both sides led by the computer; wall straight across the field 20 m in front of the defenders' first row; "got away" counts men in flight at the end):

| Battle | How | Attackers killed | Defenders killed, got away | Length, longest | Defender wins |
|---|---|---|---|---|---|
| 260 attack 80 Palm Shields | today, open field | 0 | 0, 80 | 20 s, 24 | 0 of 12 |
| | stand, open field | 28 | 43, 37 | 287 s, 313 | 0 of 12 |
| | stand, 30 m gate | 41 | 43, 37 | 376 s, 491 | 0 of 12 |
| 547 attack 160 | today, open field | 12 | 57, 103 | 83 s, 85 | 0 of 12 |
| | stand, open field | 60 | 90, 70 | 209 s, 224 | 0 of 12 |
| | stand, 30 m gate | 70 | 86, 74 | 416 s, 503 | 0 of 12 |
| 547 attack 260 | today, open field | 33 | 117, 143 | 158 s, 219 | 0 of 12 |
| | stand, open field | 84 | 141, 119 | 261 s, 301 | 0 of 12 |
| | stand, 30 m gate | 135 | 135, 125 | 493 s, 667 | 0 of 12 |
| 547 attack one Warband of 110 | stand, open field | 9 | 63, 47 | 122 s, 133 | 0 of 12 |
| | stand, 30 m gate | 38 | 60, 50 | 209 s, 244 | 0 of 12 |
| 547 attack 376 | today, open field | 74 | 186, 190 | 186 s, 254 | 0 of 12 |
| | stand, open field | 124 | 228, 148 | 329 s, 376 | 0 of 12 |
| | stand, 30 m gate | 137 | 196, 180 | 450 s, 568 | 0 of 12 |
| 547 attack an army of 576 and a garrison of 160 | stand, 30 m gate | 294 | 263, 0 | 736 s, 1095 | 12 of 12 |
| 547 attack 547 (the same army) | today, open field, 8 seeds | 278 | 283, 159 | 493 s, 687 | 4 of 8 |
| | stand, open field, 8 seeds | 281 | 296, 12 | 833 s, 1169 | 8 of 8 |
| | stand, 30 m gate, 6 seeds | 320 | 345, 112 | 1407 s, 2125 | 3 of 6 |

The table is from before gates were stormed (#315). **Storming, measured** against the queue it replaced. City ring with a 30 m gate; the garrison makes a stand and is led by the computer. "In the fight" is the average number of attacking units in contact while there is a fight; "gap" is the share of the gap with men in it.

| Attackers | Rule | Attackers killed | Defenders killed | In the fight | Gap | Length |
|---|---|---|---|---|---|---|
| Computer, 4 units of 260 or so against 80 (8 seeds) | queue | 28 | 44 | 1.1 | 75% | 268 s |
| | storm | 24 | 43 | 2.0 | 88% | 240 s |
| Computer, 10 units of 530 or so against 160 (8 seeds) | queue | 55 | 84 | 1.5 | 82% | 403 s |
| | storm | 35 | 86 | 3.9 | 95% | 237 s |
| Computer, the same against 270 (8 seeds) | queue | 93 | 146 | 1.7 | 74% | 530 s |
| | storm | 104 | 141 | 3.9 | 87% | 333 s |
| Player, 8 units of foot (700 men) attack 160 (queue 2 seeds, storm 3) | queue | 125 | 83 | 1.4 | 73% | 382 s |
| | storm | 90 | 90 | 4.7 | 99% | 167 s |
| Player, 12 units of foot (1,040 men) attack 160 (same seeds) | queue | 139 | 87 | 1.9 | 76% | 342 s |
| | storm | 84 | 94 | 4.6 | 98% | 149 s |

**Waiting and getting out, measured** (Dec 24, against the first version of storming). City ring, heavy infantry sent to a place behind the gate, garrison led by the computer, both armies as attacker. "Deep" is the share of the men outside the gate who stand nearer than 0.7 of both bodies to a neighbour.

| Attackers against defenders | Version | Waiting units on one spot, average and most | Deep | In the fight | Length | Attackers killed |
|---|---|---|---|---|---|---|
| 4 against 1 (8 battles) | first | 0.1, 2 | 1% | 3.9 | 118 s | 36 |
| | now | 0.1, 2 | 0% | 3.9 | 110 s | 32 |
| 8 against 2 (8 battles) | first | 2.2, 4 | 1% | 4.8 | 178 s | 76 |
| | now | 0.5, 2 | 0% | 5.2 | 164 s | 75 |
| 12 against 2 (8 battles) | first | 5.0, 8 | 60% | 5.5 | 170 s | 80 |
| | now | 0.7, 3 | 0% | 6.5 | 145 s | 77 |
| 12 mixed foot against 4 (6 battles) | first | 5.0, 10 | 49% | 5.8 | 418 s | 218 |
| | now | 1.0, 2 | 0% | 4.7 | 278 s | 162 |
| 20 against 4 (6 battles) | first | 12.0, 17 | 87% | 7.0 | 368 s | 138 |
| | now | 0.9, 2 | 0% | 10.8 | 316 s | 175 |

Units in the fight that are sent back once after a minute, garrison of 3 (20 attackers: 5): how many are out within 30 s. "Half" means that the others in the fight go on.

| Attackers | Sent back | First version | Now |
|---|---|---|---|
| 8 | all that fight | 7 of 48 | 66 of 66 |
| 8 | half | 13 of 24 | 39 of 39 |
| 12 | half | 8 of 16 | 28 of 28 |
| 20 | half | 12 of 32 | 18 of 18 |

The attackers won all but one of the battles in the first table under both rules (one queue battle was not over after 420 s). A garrison still takes a price, but a big army now pays about a third less for a small one.

Other layouts, 547 attack 260, 8 seeds, attackers killed: a 25 m gate 126, 30 m 135, 40 m 132; a half ring of six pieces with a 30 m gate 136 and with 36 m 135; the wall 8 m in front of the defenders' first row 160, and 40 m in front 133. (Taken just before the last small changes to the attackers' and defenders' places.) So the shape and the width hardly matter in that range. A 12 m gate works, but a battle of 14 units there takes up to 27 minutes.

The gate and the stand help a small garrison take more with it, but it never won at 1.5 to 1 or worse. An army about as strong as its attackers gains much more from the stand, since it cannot break before half are dead and its enemy can: in the open it went from 4 of 8 to 8 of 8. With equal armies the fight at a gate is long.

## Sieges (issue #373)

Eric, Dec 26: "Gate, test hole. Shut gates and the ram, plus a sandbox button that drops a wall. Machines later. Sappers too." The design is `docs/units/siege-options.md`. The rules are in `src/sim/siege.ts` and what the computer does in `src/sim/siege-ai.ts`. The numbers are constants at the top of those files. All are guesses from the design or were tuned from there by measuring.

`BattleConfig.siege` turns the rules on: side 0 attacks, side 1 holds the walls, and gate 0 of the wall is shut. Without it none of this runs, no random number is drawn, and a battle is the same to the last bit as before.

**The shut gate.** Nobody goes through it and no way leads through it (`Gate.shut`), and missiles fly over it as over a wall. It has a strength (`SiegeSpec.gate`). When that is gone it falls and is a gate as in "Walls and gates". It keeps its number in the list of gates, and holes come after it.

- **Waiting.** A unit sent beyond a shut gate keeps its order. It waits in rows of three from 80 m before the gate (`WAIT_FAR`), where few arrows from inside reach it. 22 s before the gate falls (`WAIT_SOON`), or when the unit with the axes is down to 65% of its men (`WAIT_WORN`), it comes up at a run to 28 m (`WAIT_BACK`), out of reach of the stones, and it runs in when the gate falls. Who is sent right to the shut gate, under the stones, waits in the same way and goes in too. The garrison's own units wait 28 m behind the gate. Until Dec 26 everybody waited at 28 m, and riders there lost up to four men in five before the gate fell. Archers who wait shoot.
- **Axes** (`cut`). 40 men at the gate take 2.5 of its strength a second (`CUT_RATE`, `CUT_MEN`), so 600 takes four minutes. One unit cuts at a time. When it is under half its men, or wavers, the next unit that was sent takes over. Riders cut only when their side has no foot left.
- **Stones** fall by themselves on enemies within 9 m, one every 2.4 s on average, and half of them kill. A testudo halves that.
- **Shooting at the watch** (`shoot`). Archers or skirmishers sent at the gate shoot at the men above it. About 15 arrows in the last seconds (`PIN_DOWN`, `PIN_FADE`) keep the heads down, and no stone falls. They stand at 72% of their range (`SHOOT_FROM`). They shoot at the watch only while friends work at the gate, and only until it is pinned one and a half times over (`PIN_ENOUGH`). Otherwise they shoot at enemies they can reach until half their arrows are gone (`SHOOT_KEEP`). Before, two units of bowmen shot at an empty gate from the first minute and had one arrow a man left when it fell. Now they have 13 to 21.
- **The lee of the wall.** Arrows from inside hit half as often within 12 m outside a shut gate (`LEE`), because they have to clear the wall. Those from outside hit half as often within 16 m inside it (`LEE_IN`): an arrow from 110 m comes down so flat that a wall of 6 m covers that much.
- **Fire** (`orderFire`). The holder's jars fall on an engine at the gate, or else where the enemy stands thickest. The ground burns 8 s in a circle of 3.5 m.

- **When it falls** (`goIn`). The player's units that worked at it with axes or the ram go in, to 25 m behind it (`GO_IN`), if another unit goes with them: one that worked there too, or was sent beyond the gate or at an enemy inside and waits. A single unit stops where it stands, because one that went in alone lost 80 men in 50 s. Units sent beyond the gate go on by themselves, as before. Whoever holds, has no order or shoots at the watch stays. The unit that dug stays too: its order ended when it lit the props. The computer sends its men in by itself within a second. Units ordered to the gate together with the ram's unit are not its crew: each has its own order.

**What a player's units do by themselves once there is a way in** (`answer`). The computer does this and more for its own units.

- Foot sent at an enemy inside runs from 110 m before the gate (`RUSH`). At a walk the units arrived 10, 20 and 40 s after each other.
- A unit that stands inside the walls with nothing to do goes at an enemy who is in there too: from 45 m (`ANSWER`), or from 140 m if it attacks and the player's last order did not set it in its place (`ANSWER_FAR`). Not the general, and nobody who was told to halt or to guard.

Tried and dropped, because the garrison did worse: its riders answering from 140 m, and its skirmishers coming to the gate by themselves. Both died in the crush and took the others with them when they fled. Raising the shield wall by itself was dropped for the opposite reason: with it the plainest holder won 21 of 24 against the ram, so that button stays a choice of the player.

**The door** opens for the holder's own units and shuts 10 s after the last one is through (`DOOR_WAIT`), but never while anybody stands in the doorway, 1.6 m to each side of its line (`DOOR_CLEAR`). While an enemy stands there he can get in, but no attacker goes through it alone (`pressing`): at least two units have to stand within 45 m of it, worth 1.3 times the enemies there. Otherwise a place inside counts as shut off, and they wait. With a ram at work before the gate it opens only for men within 10 m of it and shuts after 2 s (`DOOR_NEAR_RAM`, `DOOR_WAIT_RAM`). A unit on a sally (`sally`) goes out through it, forms up outside, attacks the men at the engine or at the gate within 35 m, and comes home by itself. If the engine is more than 60 m out (`SALLY_FAR`), it waits behind the shut door until it is nearer. It turns back when it is down to half its men and the enemies within 40 m are stronger, or to 65% and they are worth two and a half times as much (`losing`), but not when the engine has less than 60% of its strength left: then it finishes it. On the way home it does not stop for an enemy at its heels (`homeward`), only for one who fights it in the door. Five men with torches set an engine on fire in 3 s, unless twice as many of its own men are there.

**The ram** belongs to a unit of foot and rolls at 1.1 m/s in front of it. Its crew is 24 men of that unit. The engines go to the fittest foot (`fitFirst`): at the start, when the computer looks for a new crew, and when a player sends several units to take one up. Shooters get one only when there is no other foot, and the general's guard comes last. Of the others the nearest with 40 men (`CREW_FIT`) gets it, or the biggest when nobody has 40. With fewer it is slower, and under 8 it stands still. At the gate it takes 10 a second, so 600 takes one minute. Men of the crew who have to fight do not work, and the others go on. So a sally stops the ram only while it is really among the crew. The unit leaves it when it routs, gets an order to attack or to do something else in the siege, or by `orderDrop`. Any foot unit can take it up (`take`). Under the roof arrows and fire kill a fifth as often (`ROOF_COVER`). A ram on fire loses 8 of its 500 a second. Twelve men put the fire out in 10 s and do not work meanwhile. Each fire is told once, also when it is out (event kind `doused`), and a second one as "on fire again".

**Nobody walks through the ram** but its crew (`block`): it is a body 8.4 m long and 4.2 m wide with round ends, also when it stands idle or is done. Men are pushed out of it and go round the nearer end. The sappers' roof stops only the enemy. While it stopped its own side too, the attacker won 1 battle more and lost 6 more of 39 (p = 0.13), probably because it stands on the way of units that come up from the side and men who hang behind slow them. A burned engine is a heap that one walks over.

**Sappers.** Their roof stops 40 m before the piece of wall they are sent to, at most 30 m to the side of its middle, so the garrison sees roughly where they dig but not exactly. A full crew digs 0.15 m a second, 24 men, and the tunnel takes about four and a half to five and a half minutes. If the crew leaves, the tunnel waits. If the unit has to fight, those of the crew who are free dig on, as at the ram. If the roof burns before the props are lit, it is lost.

- From half way on, a unit of the holder's foot that stands within 15 m of the end for 20 s **hears** them. While it stays they dig half as fast, and the attacker is told "They dig against the sappers" (kind `heard`, side 0), again only after a break of 30 s. The time promised before the order is right to a second or two when nobody disturbs them, and the listeners can double what is left of it.
- When the tunnel is ready the attacker lights the props (`orderLight`). Everybody sees the smoke. 60 s later the wall falls, and nothing stops it.

**A hole** is 14 m wide and becomes a gate of its own. Men climb the rubble at half pace, and nobody charges on it. One man in three within 5 m of the wall dies when it falls. The sandbox button (`orderBreach`) works only with `SiegeSpec.trial`.

**A siege does not stand still** (`watchCalm`). If next to nothing happens for 4 minutes (`CALM_TIME`), the computer's garrison marches out by the door or a hole and attacks. If it is the weaker army it waits 6 minutes (`CALM_WEAK`). "Next to nothing" is less than 4% in that time (`CALM_LEAST`), added up over the men killed, the gate's strength, the tunnel and 200 m that an engine rolls. An order from a player who attacks starts the time anew, and nothing counts as still while the props burn. If nothing happens for 4 minutes after that, every unit of the side that attacks goes for the nearest enemy (`lastPush`), and archers and skirmishers who stand and reach nobody draw their swords. Nobody wins or loses by the clock: one side comes out and fights.

**How the computer attacks.** Its strongest foot goes to the gate with axes, or its nearest fit unit rolls the ram, with a second beside it as a guard. One unit of archers saves its arrows for the watch. The rest wait 80 m out (`HOLD_OFF`) and come up 22 s before the gate falls. It gives a fight in the open door 12 s, presses if it is stronger there, and otherwise steps back so that the door shuts. It digs 55 m beside the gate, on the side with fewer defenders. With sappers and axes it starts at the gate only when the gate would fall together with the wall, and counts on 70 s of delay by listeners (`HEARD_MARGIN`, never later than 500 s, `TOGETHER`). A ram goes at once, and the hole opens in the middle of the fight for the gate. Its general stays 40 m behind the foot (`GENERAL_BACK`), because a few riders in a gate are soon dead and an army without its general breaks. With two ways open each unit goes where it finds the best odds, as long as there is room. If all its foot already fights at one way and the other is empty, the unit with the fewest men in contact goes out, round, and in by the other. Riders alone take the axes, also when a ram stands there, since they cannot roll it.

**How the computer holds.** Its foot stands ready behind the gate 22 s before it falls. It throws the first jar at a working ram and the second when the crew is thin or the gate nearly gone, and keeps one while a ram is still coming. Its riders sally at an engine when they are worth at least half of the enemies near it (`SALLY_ODDS`), and at the men with axes only when those are worn. When a roof stops before the wall and its heap has grown, one unit walks along the wall opposite and listens. It knows only what a player in its place could see: the roof, the heap, and the place once it is heard or smoke rises. With smoke a third of its foot goes there. **With two ways in** it splits its foot by the enemy strength before each way, with a plan of its own for each, and changes the split only after it has been wrong for 3 s.

### What was measured

All four factions attack each other's garrison, computer against computer, in the campaign's city. The armies are the factions' own lists (591 men on average) against about 474. Each line has every pairing twice, 24 battles, so a share of wins is good to about 20 points either way. "Dead before it falls" counts all the attacker's dead until the gate is down. A gate of 600, two jars.

| | attacker wins | dead, attacker and holder | dead before the gate falls | gate falls | battle lasts, median | longest |
|---|---|---|---|---|---|---|
| open gate, as today | 67% | 253, 259 | | | 417 s | 797 s |
| shut, axes only | 50% | 318, 239 | 59 | 345 s | 712 s | 994 s |
| ram | 63% | 285, 242 | 27 | 225 s | 654 s | 966 s |
| ram, and a hole at 260 s | 75% | 287, 259 | 27 | 225 s | 605 s | 1308 s |
| sappers and axes | 46% | 323, 233 | 62 | 547 s | 857 s | 1109 s |
| sappers and ram | 67% | 301, 260 | 29 | 225 s | 745 s | 973 s |

The two lines with a ram and no sappers use seeds 27 to 32, the others 21 to 26. The walk to the gate takes 90 to 160 s of these times. Axes then need about 4 minutes and the ram about 1. Without a sally 24 die before the ram is through.

These lines were measured before the rules for waiting, saved arrows and the lee inside the wall came in on Dec 26. With them, on the same battles as without: ram 17 of 24 won by the attacker (15 before), axes on seeds 27 to 32 7 of 24 (10 before), sappers and axes 5 of 12 (4), sappers and ram 10 of 12 (9). None of it is more than chance.

**A plain player** in the battle page's siege, as QA played him: he gives the obvious orders and then sends everybody at the nearest enemy. Before the new rules on seeds 101 to 112, with them on seeds 201 to 224. Those seeds are fresh except for one choice: that the shield wall is not raised by itself was decided on the line "holds against the ram".

| | wins before | wins now |
|---|---|---|
| storms with the ram | 1 of 12 | 9 of 24 (21 to 57%) |
| storms with axes | 0 of 12 | 1 of 24 (1 to 20%) |
| holds against the ram | 0 of 12 | 4 of 24 (7 to 36%) |
| holds against axes | 1 of 12 | 11 of 24 (28 to 65%) |

The ram's line is less sure than its margin says: over seeds 101 to 124 the same rules gave 2 of 24. Both together are 11 of 48. What a careful player gains is much more than any of these rules. Holding against the ram he won 11 of 12 when he raised the shield wall as the gate fell. The siege panel offers that from 45 s before the fall, for the units within 90 m of the gate. Pressed then, on fresh seeds 301 to 324, he won 16 of 24 (47 to 82%) against 2 of 24 without it, and 19 of 24 against 0 of 24 when his warbands stayed where they start. Storming with the ram he won 23 of 48 when his general stayed back and he called the rally. The attacker of a garrison starts at a disadvantage in morale: it ignores morale until half of it is dead, and he often breaks after an even fight.

**Is a hole worth having?** Probably, and not much. On 48 pairs of the same battle with and without it, before the computer sallied, the attacker won 69% with it and 56% without: 8 losses became wins and 2 wins became losses (sign test, p = 0.11). 24 pairs played again on the final code gave 75% and 63%, 4 against 1. It was worth nothing as long as all the foot was already fighting in the gate and nobody went through. What helps is a unit that goes round and comes in at the defenders' side. A hole of 22 m with rubble at 0.8 of the pace won 69% too, so width and rubble are not what matters, and the design's 14 m and half pace stay. A shock to morale was not tried: a garrison that makes a stand ignores morale until half are dead, and Eric decided that.

**The holder's answers**, 48 battles a line:

| | attacker's dead before the gate falls | gate falls |
|---|---|---|
| axes: all answers | 57 | 343 s |
| axes, no fire | 46 | 334 s |
| axes, no stones | 38 | 330 s |
| ram: stones and fire, no sally | 24 | 219 s |
| ram, no fire | 20 | 208 s |
| ram, no stones | 23 | 219 s |
| ram, a sally in every battle | 60 | 266 s |

Over the whole battle a sally in every siege cost the attacker 30 more dead and the holder 9, and changed no share of wins (54% against 56%). With `SALLY_ODDS` 0.5 he sallies in about half of the sieges with a ram.

**The ram does not wait for the sappers.** Until Dec 26 it stood where it started until gate and wall would fall together, for up to 500 s. Over the same 24 battles the attacker won 17 with those rules and 16 with these, and the median battle is four minutes shorter. The other changes of Dec 26 are in that comparison too. It looked like sleeping and showed no gain.

**Every battle ends.** None of the sieges above was open after 30 minutes. In the battle page's siege on seeds 5, 6, 8 and 11 a player who gives no order at all, or who only sends one unit with the ram, the axes or the roof and then waits, is attacked by the garrison in the end: those 20 battles lasted 767 to 1597 s. He won 4 of 8 without any order and 4 of 12 with the one unit. Nobody dies for up to 531 s in them, longest while only the sappers dig. A player who holds the walls and gives no order lost 11 of 12, after 574 to 1504 s. 70 more with odd armies (only riders, only archers, one unit, a general alone, against five garrisons) all ended within 40 minutes. Two of them did not at first: riders waited for ever for a ram they cannot roll. With the newest rules 35 of the 70 were played again, and all ended within 745 s.

**Old battles** are the same: 20 battles without a siege on seeds 1 to 4 (open field, a stand, an open gate, real ground, a player at the gate) have the hashes of `main` at 3389e66, before the elites came in. **Cost:** the siege code takes 2.3% of a step with all it calls. A siege's step costs more than that in its long fights at the gate, as any crowded fight does.

**Weak or untested:** the computer has only been measured against itself, on the city wall on flat ground, with one size of garrison. The sappers' gain over the ram alone (4 points, on different seeds) is within chance. They make the battle a minute and a half longer. A player who only waits before the walls won 4 of 8, because the garrison comes out to him: whether that is right is for Eric to say.

## Real ground (issue #229, Phase 4, first slice)

`BattleConfig.ground` gives a battle real ground: a square grid of heights in whole centimetres, with cover classes that no rule reads yet and water (rule 3). Everything in this section applies only when it is given. Without it the battle uses the made-up rolling field and plays bit for bit as before: 28 seeded battles (open field, Almadena, walls, stands, walls with stands) end with the same `SIM.hash` as commit 65843a6. The geometry is in `src/sim/ground.ts`.

Every number here is a guess for Eric to judge. Each is a named constant in `src/sim/battle.ts` or `src/sim/ground.ts`.

**Same on every browser.** The heights come as whole numbers and are blended between points with plain arithmetic. `SIM.H(x, z)` gives the height in the battle that `init` set up last. A replay needs the same ground.

**Fit.** The battlefield files propose a battle square of 1,500 m. The battle's own field is 640 m (`HALF` = 320), and armies start about 220 m apart. A battle without real ground or walls may ask for another width with `BattleConfig.half` (#369): the grand battle of 10,000 men takes 1,080 m. `cutGround(field, box, SIM.HALF)` turns the square so that side 0 faces north and shrinks it to 640 m, heights and lengths by the same factor (2.34). So every slope is as steep as in reality and the whole square that was reviewed in Phase 2 is on the field, but its hills are 2.34 times smaller. A box of 640 m gives the ground true to scale instead. That was not chosen because the middle 640 m of five of the nine fields are nearly level. A field of 1,500 m was not chosen because the armies would walk for five minutes or more before they meet.

### Rule 1: slope

**Speed** (`slopePace`, `SLOPE_UP` 3.5, `SLOPE_DOWN` 0.6, `SLOPE_FAST` 1.12). Uphill a unit and each of its men walk at 1 / (1 + 3.5 x rise per metre) of their speed. Downhill they are a little faster, at most 12%. Along a slope nothing changes. Men in flight and in a chase follow the same rule; a rider in a charge surge does not.

| 120 m | Flat | 3 degrees up | 5 up | 10 up | 15 up | 19 up | 10 down |
|---|---|---|---|---|---|---|---|
| Heavy Infantry walking | 60 s | 71 | 78 | 96 | 114 | 130 | 55 |
| Heavy Infantry running | 29 s | 34 | 38 | 46 | 55 | 63 | 26 |
| Citizen Horse running | 16 s | 19 | 21 | 26 | 31 | 35 | 15 |

**Steep ground blocks formations** (`STEEP_DEG` 20, as the battlefield viewer has it). It is worked out on points 5 m apart. A patch under 200 square metres does not count (`STEEP_PATCH`).

- A unit's middle never goes there. If steep ground is on the straight way, the unit goes round it (`landWay`, `findWay`): the shortest way that keeps clear of the slope and avoids long climbs. An order to a point on steep ground leads to the nearest place where it can stand.
- No place in the ranks is on steep ground, and no man near his place steps or is pushed onto it.
- Between two steep slopes a unit makes itself as narrow as the room there is, at least 5 files (`PASS_FILES`), stands in the middle of it, and takes its old width again afterwards (`fitLand`). If it is sent to a spot beside steep ground where its front has no room, the end of its march moves aside, so it arrives as near as it can stand. It does not change width during a fight.
- Men in flight, and men more than 15 m from their place (`LOST`), climb over steep ground at 0.4 of their speed (`SCRAMBLE`). So nobody is cut off for good.
- With walls: ground within 45 m of the middle of a gate never counts as too steep (`GATE_LEVEL`), and nobody looks for a way round through a wall.
- If steep ground keeps the armies apart, the limit rises by 2.5 degrees at a time until they can reach each other. Pockets nobody can walk to are closed. A unit placed on steep ground starts on the nearest ground where it can stand.

### Rule 2: high ground counts by unit

It compares two units: the average height of the men of each, for every metre between their middles (`above`). This replaces the bonus from man to man in `strike`.

- **Melee** (`HIGH_MELEE` 10, at most `HIGH_MELEE_MAX` 2.5). On a slope of 10 degrees the upper unit has 1.8 points more attack and the lower one 1.8 less.
- **Charges** (`HIGH_CHARGE` 2.5, between 0.5 and 1.5). The charge bonus and the depth of a charge surge are 1.44 times as large 10 degrees downhill and 0.56 times 10 degrees uphill.
- **Missiles** (`HIGH_RANGE` 1, at most `HIGH_RANGE_CAP` 20%). Each metre the shooters stand higher adds a metre of range, and each metre lower takes one away. Damage does not change. Archers reach 150 m on the flat, 170 m from 20 m above, 130 m from 20 m below.

Measured, one unit against one, both sent to attack, 20 seeds, wins of the first unit and men killed on each side:

| Slope | Heavy Infantry above Heavy Infantry | Warband above Warband | Heavy Infantry above Warband |
|---|---|---|---|
| Flat | 10 of 20, lost 45, killed 46 | 9, 62, 61 | 12, 45, 63 |
| 3 degrees | 11, 43, 47 | 10, 61, 62 | 14, 43, 66 |
| 5 | 16, 41, 48 | 12, 62, 66 | 18, 37, 67 |
| 10 | 18, 33, 50 | 17, 52, 69 | 18, 35, 67 |
| 15 | 20, 28, 51 | 20, 48, 70 | 20, 27, 68 |

A better unit still beats a worse one from below: Quarry Swords 10 degrees above Heavy Infantry win 1 of 20 (none on the flat).

Charges, men killed and lost in the first 8 s of contact (30 seeds):

| Charge | Flat | 10 degrees downhill | 10 degrees uphill |
|---|---|---|---|
| Citizen Horse into Archers | 29.7, 0.2 | 33.6, 0.1 | 12.2, 1.0 |
| Citizen Horse into the front of Heavy Infantry | 4.4, 3.2 | 7.0, 3.7 | 3.2, 3.3 |
| Cornel Lances into the front of Heavy Infantry | 5.4, 3.8 | 9.4, 4.7 | 3.7, 3.6 |
| Warband into Heavy Infantry | 2.5, 3.6 | 3.5, 3.2 | 2.6, 3.7 |

### Rule 3: water and fords

Eric's rule: "Deep water blocks. Fords slow men and break up their formation, so a crossing under attack is dangerous." It reads `Ground.water`: dry, ford or deep.

**Where water is deep.** `cutGround` makes cover `water` deep, except inside a ford of the field (`FieldGrid.fords`: middle in metres east and north of the field's middle, and radius), where men can wade. Fords shrink with everything else. A field with water but no list of fords can be waded everywhere, because nobody has looked where it is deep. An empty list means that all of it is deep. A pool of less than 200 square metres can be waded.

**Deep water blocks** as steep ground does: the middle of a unit, places in the ranks, men near their place, and the way round. A ford between deep water works as a pass: units narrow, they crowd each other, and their flanks are covered. An order into deep water ends at the nearest bank.

- **It never keeps the armies apart.** If it would, it becomes a ford 20 m to each side of the shortest way through it (`FORD_OPEN`), and nowhere else.
- **Men in flight, and men more than 15 m from their place, swim** at 0.35 of their speed (`SWIM`). Nobody drowns and nobody is stuck, but whoever runs with a river behind him is slow.
- `SIM.tooSteep` is false in water, so it is not drawn as a cliff.

**In a ford:**

- Men and units move at half speed (`FORD_PACE`), and a unit waits for its last man to come out. On the way a metre of ford counts double.
- The ranks loosen: cohesion falls by 0.12 a second to 0.2 (`FORD_LOOSE`, `FORD_COH`) and comes back on dry land. A phalanx, shield wall or testudo falls apart when 30% of the men wade (`FORD_BREAK`) and cannot be formed there. This also happens to the player's units, and he has to form it again.
- A unit whose men all wade has 4 points less defense (`FORD_DEF`), and for part of them that part of it.
- Nobody charges out of the water: no charge starts there and no strike from there has the charge bonus.
- Men who wade cannot shove those who stand on the bank. A unit without an order to attack does not follow an enemy into the water.

One unit attacks another, 24 seeds. "At the edge" the second stands right behind the water.

| First against second | Ground | First wins | Lost, killed |
|---|---|---|---|
| Heavy Infantry, Heavy Infantry | flat | 13 of 24 | 43, 48 |
| | out of a ford, second at the edge | 0 | 52, 32 |
| | out of a ford, second 7 m back | 9 | 49, 45 |
| Warband, Heavy Infantry | flat | 5 | 66, 42 |
| | out of a ford, second at the edge | 0 | 70, 38 |
| Citizen Horse, Heavy Infantry | flat | 0 | 24, 9 |
| | out of a ford, second at the edge | 0 | 23, 4 |

So the place to stand is the very edge. A few steps back the enemy forms up on dry land and the ford costs him little.

**How the computer uses it.**

- *It takes another ford if it can.* A metre of ford within 45 m of enemy melee troops counts as 15 m more (`FORD_RISK`, `FORD_WATCH`). It looks three times, 40 s apart (`FORD_LOOK`, `FORD_LOOKS`), and then takes the shortest way, so that two armies do not follow each other along a river for ever.
- *It holds the bank* (`bankToHold`) when the enemy's way crosses a ford within 130 m of its place (`BANK_NEAR`). A standing army does. So does the weaker of two computer armies, and any computer army against a player, for a while. Its foot stands right behind the water, does not go in, and the units beside the ford wheel to face whoever comes out.
- *It does not freeze.* An army without a stand goes over to the attack after 150 s if nobody has fought for 45 s (`BANK_QUIET`), or earlier if the enemy shoots it down.
- Its missile troops do not wade ahead of its foot in the first minute of an attack (`FORD_SHOTS`). Skirmishers do not run from an enemy on the other side of deep water.

Whole battles, computer on both sides, river 30 m wide, 12 seeds:

| Battle | Attackers or side 0 killed | Side 1 killed | Side 1 wins |
|---|---|---|---|
| 4 Heavy Infantry against 2 that stand, level ground | 78 | 92 | 0 |
| the same, one ford of 40 m | 117 | 93 | 0 |
| the same, a second ford 200 m away | 87 | 93 | 0 |
| 3 against 3, one ford, side 1 holds | 125 | 92 | 12 |
| Default armies, level ground | 294 | 304 | 7 |
| the same, one ford, side 0 holds as the weaker one | 187 | 255 | 2 |
| the same, two fords 240 m apart | 287 | 340 | 4 |

Real rivers, default armies, computer on both sides, made-up fords, no fords and no list of fords, 20 battles each: all 180 battles at Redding Ford, Kern Bend and Iron Canyon end, 178 of them within 12 minutes, the longest after 807 s. Nobody fights or shoots for 44 s at most.

**Not done.** A computer army that holds a bank does not move to another ford when the enemy goes there. A player can wait on his own bank until the computer comes. Missiles are not affected by water.

### Rule 4: how the computer uses it (slope and high ground)

- **Takes high ground.** Before the attack its line stands where the enemy has the steepest climb in front of it, among places up to 80 m to the side and 60 m forward (`groundPlan`).
- **Lets him come.** If the last 40 m in front of its foot climb more than 3 degrees (`HOLD_GRADE`) it does not attack after 50 s, but waits up to 100 s longer (`HOLD_WAIT`). The whole line charges down together when an enemy is within 25 m (`HOLD_NEAR`; it is 75 m on level ground). It stops waiting early if it loses the exchange of missiles, runs out of arrows, or the enemy goes round to where he need not climb.
- **Charging troops use a hill their own way** (#319). An army whose foot has on average a charge of 8 or more (`HOLD_CHARGERS`; warbands have 10, legions 5) changes four things while it waits on high ground:
  - Its riders do not wait. They ride at archers and skirmishers whom nobody guards, up to 260 m away (`HOLD_SORTIE`). His foot turns after them and comes up in pieces.
  - Its archers stand 16 m behind the line (`HOLD_ARCHERS`), where they reach furthest down the slope. Before, they stopped where the first skirmisher came in range, 60 m back, and hardly shot.
  - Its foot opens its ranks under arrows and closes them again when he is within 40 m.
  - It charges when an enemy who fights hand to hand is within 45 m of its foot (`HOLD_RUN`). He is on the slope then, and there is room to run. Skirmishers do not set it off.
- **Avoids attacking uphill.** An enemy uphill counts as further away when a unit picks whom to attack (`UPHILL_AWAY`). If the last 80 m to the enemy's foot climb more than about 3.4 degrees (`ROUND_GRADE`), the whole line first marches round to the side where the climb is easiest, if the longer way is worth it (`ROUND_WALK`), for at most 100 s (`ROUND_TIME`). A unit that an enemy comes for on the way turns and fights.
- **Does not freeze.** Against a player who sits on a hill and does nothing it shoots after about 50 s, and its foot is in the fight before 150 s.
- Riders and the general do not try to ride round a unit when steep ground is in the way.

Whole default armies, both led by the computer, 16 seeds (24 on the flat and at 10 degrees), wins of the River Republic. A small number of battles: a difference of 3 wins in 16 can be chance.

| Ground | Republic wins |
|---|---|
| Made-up field; level ground | 4 of 12; 12 of 24 |
| The Republic stands on a round hill 18 m high | 18 of 24 |
| The Clans stand on that hill | 14 of 48 (18 of 24 before #319) |
| Level ground, the same 48 battles | 27 of 48 |
| The whole field slopes 10 degrees, Republic above | 16 of 24 |
| The same, Clans above | 13 of 24 |

So a hill now helps both. The Clans win 34 of 48 from it and 21 of 48 on level ground. Before #319 they won 6 of 24 from it. They stood under arrows for 90 s, lost 50 men for 15, and met the legions at the foot of the hill. Leaving out one rule at a time, the Clans win 11 of 24 without the riders' ride, 10 of 24 with the archers in their old place, and 25 of 48 without open ranks. Two things did not work: sending all their foot at his foot (2 of 16; probably because his archers then shoot in peace), and the same early ride on level ground (5 of 24). The Republic does not use these rules: with them it won only 10 of 24 from its hill. On an even slope over the whole field the gain is small, because the lower army marches round until it no longer has to climb.

### Holding a pass

A pass falls out of rule 1: ground steeper than 20 degrees on both sides, from one edge of the field to the other or as far as nobody walks round, and a gap. No walls are needed.

**Good foot can hold a gap about as wide as one unit** (#319). Before, a pass never saved the smaller side (0 of 44 battles at 3 to 2 and 2 to 1). The battles showed four reasons, and each has its rule. All of them read the ground and the units, hold for both sides and for player and computer, and none gives anything for the place itself.

1. *The press shoved the defenders out of the pass*, up to 20 m a minute, although a stand gives no ground. Now a unit of a standing army whose flanks are covered is not shoved back while the stand lasts.
2. *Men slipped past the ends of the line and struck at its sides and backs.* A unit counted as surrounded (flank pressure of 40 and more) with every enemy unit in front of it. Now foot that stands in a pass spreads out until it fills it, as long as it keeps three ranks (`fitLand`; not after the player has set its width himself). And a unit in a pass is struck in flank or rear only by an enemy unit that stands there, the same test that riders have had since #87.
3. *The odds frightened them.* The last unit lost 10 morale to being the last and to the odds, and ran as soon as the first had fallen, with nine tenths of its men left. A unit in a pass (`pent`: steep ground within `PASS_COVER`, 6 m, of both its flanks, and no enemy unit behind it) now ignores the odds and being the last. This also takes the lift of 1.5 for great odds from attackers who fight in the pass.
4. *Four units fought on one spot as well as one.* Men packed into a gap too narrow for them cannot swing or step aside. A unit loses up to 5 points of attack (`CROWD_ATK`) when the units of its side within 8 m in depth are together three times as wide as the gap, half of that at twice the width, and nothing when they fit side by side (`crowd`). It counts only between steep slopes less than 90 m apart.

Wins of the defenders in a gap 23 m wide with flanks on steep ground, heavy infantry on both sides unless it says otherwise, all told to stand. Measured before the changes against the standstill below; since then 4 against 2 was won by 5 of 8 computer defenders and 6 against 2 by 0 of 8, the same as before them, and the other lines were not measured again:

| Attackers against defenders | Computer defends | Player defends |
|---|---|---|
| 3 against 2 | 6 of 8 | 8 of 8 |
| 4 against 2 | 6 of 12 | 8 of 12 |
| 6 against 2 | 0 of 8 | 0 of 8 |
| 4 against 2, gap of 60 m, or level ground | 0 of 16 | 0 of 16 |
| 4 against 2 River Marines | 0 of 8 | 0 of 8 |
| 4 against 2, a second gap 40 m wide 220 m away | 0 of 8 | 0 of 8 |
| 4 Warbands against 2 Heavy Infantry and Archers | 3 of 8 | 0 of 8 |

With missile troops behind them the few do a little better: 2 Palm Shields, Archers and Skirmishers (260 men) in a gap of 30 m won 4 of 6 against 520, and 0 of 6 before. Such battles are long, 11 to 15 minutes against 6 to 7 before.

Each of the first three rules was left out in turn, 12 battles at 4 against 2 for the computer and 12 for the player: the defenders then won 0 to 1 of 12, or 0 and 5 of 12 without filling the gap. The result turns quickly with rule 4: with 4 points the defenders won 0 of 12 (6 battles each for computer and player), with 6 they won 9 of 12.

**Shooting down a slope** (`HIGH_SHOT`). A missile is looked at once for a hit, where it comes down to the height of a man. One shot steeply down starts below that height, so it was looked at beside the shooter and could hit nobody after that: archers on a ledge 14 m up killed about 40 men each, half of what they killed from behind the foot. Now a shot at a target more than 3 m below is looked at once it has been clear of the ground, or has arrived. Every other shot is as before, so battles on level ground do not change.

**Missile troops on a ledge** (`ledge`; Eric, Dec 28: "one ground unit pins them while missiles do the majority of the damage"). A unit is on a ledge above an enemy when it stands more than 3 m (`HIGH_SHOT`) higher and the straight way up is too steep to walk. Then two things change, for the player and the computer:

- He is no danger to it. Skirmishers do not fall back from him, also not after a volley, but stay and throw the next one. Archers in skirmish mode stay too. As soon as he has come round and has a way to them, the usual rules hold.
- It shoots by itself at enemies who are in a fight. Elsewhere missile troops leave these alone.

When the computer holds a pass, missile troops who stand on a ledge over it at the start, with the pass in their range, stay there (`holdPass`). All others go behind the foot as before.

A unit may bring more missiles than usual (`ArmySlot.supply`). Only the battle for the Narrow Pass uses it: four times the usual on the ledges. With the usual number, 30 arrows and 6 javelins a man, they ran out after 200 s, just when the attackers were stuck.

**No standstill in a pass** (#229, Phase 4). A pass held well could take 16 minutes, and in 90 s of it only 5 men fell. Three things caused it, and each has a rule for passes only:

1. *The losing line backed out of reach and stopped there.* A line that gives ground steps back until the enemy no longer comes after it. A standing army keeps its place and does not follow, so the attackers stood half a metre out of its reach for minutes. Now a line in a pass gives ground only as far as the enemy comes after it (`holdLine`).
2. *Attackers who had beaten the front unit had no order left.* The computer gives no orders to a unit in a fight. Its men stood before the second unit and did not close in. Now they go for the enemy they are fighting (`pressOn`). The player's units still wait for his order.
3. *Three units in a gap for one struck badly and died slowly.* Men who are crushed together cannot step aside or lift a shield either, so a crowded unit now also has up to 3 points less defense (`CROWD_DEF`), on top of the 5 points of attack.

Also, the computer's second unit of a standing army steps up once the one in front of it is down to 35% of its men (`PASS_WORN`). It used to watch the last man fall. The player's units never do this by themselves. Nothing here counts time, and nobody dies or wins by a clock.

Computer on both sides, gaps of 20 and 30 m, Heavy Infantry and Warbands, with and without a stand. Before: 10 seeds a line. Now: 20.

| Attackers against defenders | Median and longest before | Now | Attackers killed for each defender, before | Now |
|---|---|---|---|---|
| Heavy Infantry, 20 m, 3 against 2, stand | 920 s, 1064 | 596, 691 | 1.55 | 1.90 |
| the same without a stand | 760, 927 | 701, 882 | 1.13 | 1.67 |
| Heavy Infantry, 20 m, 2 against 3, stand | 740, 795 | 557, 643 | 1.05 | 1.26 |
| the same without a stand | 530, 627 | 519, 629 | 0.95 | 0.94 |
| Heavy Infantry, 30 m, 3 against 2, stand | 617, 719 | 432, 599 | 1.54 | 1.86 |
| the same without a stand | 596, 735 | 460, 589 | 1.32 | 1.52 |
| Heavy Infantry, 30 m, 2 against 3, stand | 612, 711 | 460, 677 | 1.04 | 1.12 |
| the same without a stand | 520, 578 | 396, 651 | 0.75 | 0.67 |
| Warbands, all eight lines | 287 to 591, longest 650 | 276 to 461, longest 506 | 0.97 to 1.56 | 0.92 to 1.85 |

Of 160 battles 136 ended within 12 minutes before, and 315 of 320 do now; the longest takes 14:42. In 90 s of a fight between Heavy Infantry at least 21 men fall (6 seeds). Without a stand the bigger army on the defending side pays a little more than before, because its own units crowd in the gap too. Shield units are still slow: 3 Palm Shields against 2 in a gap of 20 m have a median of 17 minutes and a longest of just over 20 (19 and 28 before), Ward Shields 15 and 17 (16 and 23 before), 5 seeds a line, without a stand. Whole armies in a gap of 20 or 30 m mostly end within 12 minutes; the longest of 36 took 776 s.

On the Grapevine nothing changed, battle for battle: the armies meet there where the ground is wider than 90 m, so these rules do not act. Three heavy units against two end after 163 to 560 s there, whole armies after 281 to 1008 s.

What was tried and not taken: the computer sending in only as many units as fit, the others waiting behind for their turn. It looks orderly, but the front is as narrow as before and nobody is crushed, so the same battle took 18 minutes instead of 10, and holding the pass paid less.

**Behind them an enemy undoes all this.** The unit is no longer `pent` then: flanks, odds and shoving count again.

**How the computer holds a pass** (`holdPass`). An army that makes a stand looks for the narrowest place on the enemy's way, up to 90 m from where it started. If that is 90 m wide or less (`PASS_WIDE`, `PASS_NEAR`), its strongest foot stands in the middle of the narrow stretch. The others stand in rows close behind, missile troops behind them. They wait there as long as a friend fills the pass in front of them, because they would only crowd him. An army without a stand does not look for a pass. A player holds one by placing his units.

**How the computer attacks a pass** (`byway`). It goes straight at the men who hold it. Once its units there are together 1.6 times as wide as the gap (`BYWAY_FRONT`), the others look for another way to a place 50 m behind the enemy, of 600 m at most (`BYWAY_FAR`), march there and fall on him from behind. Without such a way they press in behind the first.

**Real battlefields.** All nine fields, 4 seeds each, computer against computer, some armies told to stand (#319): all 36 battles end, the longest after 1025 s (814 s before #319). Some fields favour the side that the battle square puts on them: at Caliente Gate side 0 wins none of 5, on the Grapevine all 5. Before #319 also 60 seeded rough grounds made by formula, a quarter of them with walls: all ended. With #319, of 24 very steep ones without walls 23 ended within 1500 s; in the last a broken army is still being chased round the slopes.

**Missing.** Rule 5 (tiredness); rules for forest and marsh. Missile troops do not see that a ridge is in the way: arrows hit it. The computer's riders charge uphill without a second thought.

## The generals of a grand battle (issue #369)

Eric commands three armies of a side of about 5,000 men with broad orders: he points at an army, then at its target. The general of that army does the rest. The code is in `src/sim/generals.ts`. It only gives units the orders a player could give them. One rule for units is new, and it applies only in such a battle: what the place of its army does to a unit's nerve (Set, backed, struck, below).

**When it applies.** Only for a side whose army list has `commands`. A battle without them runs none of this and is the same to the last bit. An enemy without `commands` counts as one army, number 0. Each army has its own general, banner, rally, death shock and last stand: the death of a general shakes his own army only.

A general thinks once a second, each on another tick, and rolls no dice. Orders to armies are in the order log, so a replay gives the same battle. What a general tells his units is not in the log, because the replay works it out again.

All generals have the same steady character. Tempers are left out on purpose.

### The battle order

Foot stands in the lines and next to the neighbours it started with. Skirmishers stand 28 m ahead of the first line, archers 30 m behind the last, the general 45 m behind the first (`LINE_DEEP`, `SKIRM_AHEAD`, `GUARD_BACK`). The army walks at the pace of its slowest unit and keeps its lines on the way. When units are lost or taken in hand, the lines close up from behind, but not in the middle of a fight.

**When an army is in a fight.** It goes by the share of the army that fights, not by one unit. An army is in a fight when more than a quarter of its foot is (`TIED`), or when enemies are within 65 m of its foot (`MEET`) who are worth more than 15% of the army (`SMALL`). It is out of it when neither has been so, now within 95 m, for 4 s. Riders in a chase, men who run down others in flight, and what is left of a broken army do not hold an army. On the way to an enemy army that is still more than 130 m off (`PASS`), or round one, only those enemies count who fight nobody else: he passes the others. The enemy he goes for always counts once he is near. The units that are held fight on and catch up, the rest goes. Told to attack somebody further away, an army with a quarter of its foot or less in a fight leaves at once.

Before, one unit was enough. In QA's battle (seed 11) Marcelo was ordered against Segomar 420 m away and stood with 1,531 men for more than five minutes, because a few riders were chasing one warband.

### The six orders

| Order | What he does | It is over when |
|---|---|---|
| `advance` | Walks to the place in battle order and fights whoever gets in the way | 60% of the foot is within 15 m of its place and no enemy is within 75 m, for 5 s. Then he holds there |
| `hold` | Takes the best ground near the place and stands. A unit goes for an enemy within 35 m of its place and lets go at 55 m. What is left of a broken army within 150 m is run down (below) | Never |
| `attack` | Goes to 78 m from that army, lets javelins and bows work for 12 s at most, then the whole line goes | That army is broken. Then he holds where he is |
| `round` | Goes wide round the end of that army on the chosen hand and strikes from the side. After that it is an `attack` | See `attack` |
| `support` | Stands 95 m behind the friend. Goes in when the friend is losing, asks for help or has a fifth of its units wavering, and also once the friend has fought for 30 s without winning and no free enemy army is within 260 m (`SUPPORT_IN`). Until then he only relieves tired units | Never, or the friend is broken |
| `fallBack` | Turns and walks. With enemies within 130 m who are worth more than 15% of his army, one line walks 45 m back while the other faces him, then they change | He is there. Then he holds |

**An attack never stands still.** If the line comes to a stop up to 40 m short of the 78 m, it goes in from there after the same 12 s. If the enemy goes away while the javelins fly, it follows him. Before Dec 26 an army could stand there with the order to attack until the battle ended, in both cases.

**The fight.** Each unit of the first line takes the enemy that is nearest and that has the fewest friends on him already, counted over all armies of the side. An enemy who is busy and shows his side is worth a longer walk. The second line joins after 40 s (`COMMIT`). As long as another enemy army that nobody fights is within 260 m, half of it waits for him (`LOOM`).

**What is left of a broken army.** An army that holds goes for the rest of a broken enemy army within 150 m of its places (`CLEAR`), if no other enemy is within 200 m (`CLEAR_SAFE`) and they are worth less than half of his army (`CLEAR_IF`): up to three units for each of theirs and no more than half of the foot, and its riders for those the foot cannot catch. Then they return to their places. Before, one unit at a time went, and only within 35 m.

**Relief in the open field.** A unit in the fight that is shaken, wavers or has lost a quarter of its men makes room for one behind it with clearly more men left. The fresh one attacks first. The tired one leaves when he is there, and rests 45 m further back for at least 30 s.

**Going round.** The way is looked up on squares of 20 m. It stays 130 m from enemy units where it can, 170 m from his missile troops, and only 65 m from units that are in a fight already (`FEAR`, `FEAR_SHOT`, `FEAR_BUSY`). He strikes from a point 70 m beside the end of the enemy's line. The army goes in a narrow column and at a jog (nine tenths of the run of its slowest unit). If less than 35 m is left between that point and the edge of the field, or another enemy army stands there, the way is `closed`. The end he goes for is fixed when the order comes: an enemy who turns to face him meets him in front.

**Out of a fight he does not go round.** With more than a quarter of its foot in a fight or on the last 60 m to one (`TIED`, `TIED_IN`), or an enemy who fights nobody within 40 m (`TIED_NEAR`), an army cannot take the way round, and the preview and the order both say `busy`. An army that only stands beside a fight can. The few of its men who are in it break off, and for 15 s (`TIED_AWAY`) it turns on nobody who is further away than 40 m. If enemies come close on the way and after 12 s still do not hold it, it goes on. Until Dec 26 the preview promised a way in about 100 s to armies that then gave up after 1 to 15 s, because 12 s of fighting counted from the first contact and not from the order.

**The strike.** He turns in on the enemy once he is beside the end of his line (`BESIDE`) and within 100 m of a unit that is in a fight and shows its side. It is a strike when his foot meets a unit from the side, or a unit that fights somebody else from more than about 40 degrees off its front (`CORNER`). His foot has 20 s for that after it has met somebody (`TURN_IN`), and 60 s in all (`TURN_MOST`).

He can still fail on the way, and says `cannot`: when free enemies come to meet him, when he only finds a front, or when another army steps into the place he strikes from. None of these can be known before.

QA found that 3 of 6 failed when sent 45 s after the first contact, and there were three faults. He gave up 25 s after turning in although his foot was still running, because his riders had met somebody. He turned in from where he stood, in front of the enemy, when any unit there showed a side: that made the "strikes" after 11 and 13 s. And a man who hit the corner of a line that was busy with somebody else had met "a front". Now, in the same battles (5,000 a side, seeds 1301 to 1306, round either end, at the contact and 45 s later), he strikes in 12 of 12.

**Preview and time.** `previewArmy` gives the way he would take and the seconds until the order is carried out: for `attack` and `round` until his men strike, for the others until he stands there. It uses the same code as the order, changes nothing and takes about 0.1 ms. From the middle of a fight he cannot say when, so `eta` is null.

For `attack` and `round` the time counts that the enemy comes too (`encounter`): both walk their way second by second, each at the pace of his slowest unit, until they are close enough. Another enemy army who crosses the way of an attack is met just the same. For `round` against an enemy who is in a fight or on his way to one (`arrives`) the time runs until he is beside the end of the line and turns in, not to the end of the way, and it counts that the enemy still comes on until his middle is 75 m from the army he fights (`PRESS`). In those 12 battles he says 82 to 94 s and strikes after 66 to 96. Half of the times are within 6%, and 11 of 12 within 20%. Before, he said about 140 s and struck after 77 to 101. Of an enemy army with a general it takes the order he has, of an enemy without generals how he has walked in the last seconds. Checked for an attack straight ahead against the computer: at 840 a side it says 50 s and they strike after 58, at 5,000 a side 118 s and 108. Before, it said 94 s and about 4 minutes. An attack slantwise across the field, past another enemy army, is the least certain.

**What he is doing** (`state`) changes in the moment of the order, and in the moment the battle starts: to `marching`, or to `inPlace` if he is told to hold where he stands. `waiting` is only seen before the battle.

### Set, backed, struck

Without this rule it hardly mattered what the player ordered: an army that waited behind another was missing in the fight, and a fresh army that came into the side of an enemy did not win much faster than one that came on from the front. Three things now move the morale of units (`hearts`, the field `heart` on a unit). Strikes, armor and losses are untouched.

| | When | Morale |
|---|---|---|
| Set | An army has the order `hold` and has stood in its place for 10 s (`SET_TIME`). Counts for its foot within 55 m of its place | plus 3 (`SET`) |
| Backed | A friend with the order `support` for this army is within 160 m (`BACK_R`) | plus 3 (`BACKED`) |
| Struck | An army has been in a fight for 20 s (`STRUCK_AFTER`), and another with the order `round` comes into its side or rear with its foot | minus 10 (`STRUCK`) for its units within 100 m of the hit, back to 0 evenly over 60 s |

In the battles traced, a blow of 10 broke units that were already worn and the fresher ones held. Men who run from a blow run on: for up to 42 s nobody rallies them, not even their general (`NO_RALLY`). Before that rule he once brought four units back 16 s after they broke, and the blow was wasted.

What follows from it: an army that attacks an equal one that is set has the worse of it. Two against one, one from the front and one round the side, beats an army that is set. An army that goes round an enemy who has nobody else to fight is met on the way and has the worse of it. So the enemy is held first and struck then.

Only the order `round` strikes. An army that attacks, and laps round the end of an enemy's line on the way, does what it always did there. The one who strikes gets nothing himself, and he strikes once for each order. All three rules are the same for both sides and for an enemy without `commands`, who can be struck but is never set or backed.

**Do orders decide a battle?** Measured with equal armies of 840 men a side against the computer's commander, sides swapped, on seeds 2401 to 2430 (2401 to 2415 for "all three only hold"), played to their real end or 1,100 s. Margins are 95%, open battles are not counted in the share won.

| Orders | Won, lost, not over at 1,100 s | Won | Share of the strength left | A battle lasts |
|---|---|---|---|---|
| Two hold, the third stands behind one and goes round its enemy once they fight | 40, 20, 0 | 67% +-12 | 0.60 +-0.08 | 588 s |
| Two hold, the third stays in support of the one who needs it | 30, 30, 0 | 50% +-13 | 0.49 +-0.08 | 578 s |
| None | 25, 33, 2 | 43% +-13 | 0.46 +-0.09 | 532 s |
| All three only hold | 9, 21, 0 | 30% +-16 | 0.39 +-0.11 | 585 s |
| Bad: one attacks alone, the others go back and come one after another | 17, 42, 1 | 29% +-12 | 0.37 +-0.08 | 578 s |

So the reserve that strikes a flank beats no orders, and the bad plan is clearly behind both. The reserve that only stays in support is no longer measurably better than no orders. Before an army went by the share that fights, it won 43 of 59 (seeds 2101 to 2130), and 20 of 30 on seeds 2401 to 2415, where it wins 15 now. Most of that comes from the attack order: with the old rule for `attack` alone put back it won 36 of 60. The computer's armies do not get stuck on their way any more either, and a side that only stands gains nothing from that.

Not measured again since: at 5,000 a side, in the line-up of the test battle (both sides 140 m further back), seeds 701 to 705 and 709 to 712, equal armies, both sides, to the real end or 1,100 s:

| Orders | Won, lost, not over at 1,100 s | Won of the decided | Share of the strength left | A battle that ends lasts |
|---|---|---|---|---|
| Two hold, the third stays in support of the one who needs it | 12, 5, 1 | 71% +-22 | 0.62 +-0.12 | 741 s |
| None | 7, 8, 3 | 47% +-25 | 0.48 +-0.12 | 612 s |
| Bad: one attacks alone, the others go back and come one after another | 1, 11, 4 | 8% +-16 | 0.32 +-0.08 | 898 s |

A larger measurement on the rules before (40 battles each, seeds 701 to 720, stopped once one side was down to 30% of the other's strength, or at 1,100 s) gave support 23 won, 5 lost, 12 open, share 0.62 +-0.07, and no orders 8, 8 and 24, share 0.48 +-0.06. So good orders paid at 5,000 a side as they did at 840, and the new end of a battle has not changed that. The battles still open at 1,100 s that were looked at were fights still going on. In one of two played further the winner stood for minutes beside what was left of a broken army and sent one unit at a time. It was not over at 1,500 s.

**Are the two sides of the test battle even?** At 5,000 a side, the size the game offers, yes, within what was measured. At smaller sizes, which only a typed address asks for, no. `bigArmies` (`src/render/big.ts`) builds both sides from the sandbox's two lists: 560 men of the Republic for 3,640 coin against 559 of the clans for 3,475, generals not counted. Both sides get about the same coin (`EVEN` is 1.008 for the clans; before the charge on foot, #326, it was 1.03 for the clans), each kind of unit in the list's proportion, with the men of each side within 5% of what was asked for. Computer against computer, the Republic always on its own side of the field, at most 15 minutes a battle:

| Men a side | Republic, clans | Republic won | Clans won | Undecided | Republic's share of the decided, 95% range |
|---|---|---|---|---|---|
| 5,000 | 4,788 men in 78 units, 5,079 in 84 | 7 | 11 | 2 | 39%, 20 to 61% |
| 2,000 | 2,088 in 36, 2,064 in 36 | 6 | 16 | 0 | 27%, 13 to 48% |
| 840 | 1,008 in 18, 945 in 18 | 2 | 20 | 0 | 9%, 3 to 28% |

One unit more or less in each army decides a battle. At 2,000 a side the clans won 9 of 9 with 1.03, and the Republic 7 of 8 with 1.00 and 11 of 13 with 0.94. No number in between makes that size even, because an army is made of whole units. So the numbers have to be measured again when a price or a stat changes. At 840 an army is six units and cannot follow its list: there both sides get the same number of each kind, which now suits the clans.

### What he tells

`balance` compares his army, and friends in the same fight, with the enemy armies in it. A state must last 10 s before he believes it: losing under 0.8 times the enemy's strength, help under 0.65 or with a third of his units wavering, winning over 1.4. He says any of these, and `even`, only while he fights: when none of his foot has struck for 15 s (`FIGHT_QUIET`) his state is `inPlace` (order `hold` or `support`) or `marching`, however close the enemy stands.

When the enemy army he fought is broken and nobody else is near, an army with the order `hold` or `support` says `free` once, with that enemy in `other`. He does not go anywhere by himself: only the player gives orders. After an `attack` he says `done` instead.

A general speaks at most once in 15 s. Only `help`, `broken` and `fellBack` break in, and the same cry waits 60 s. What he could not say within 30 s he drops.

**Broken is the last word, and it is true.** An army is broken with less than a quarter of its men on their feet and fighting, once it will not come back. That is the case when even with all who run and may still rally it would stay under 40%, or when it has been under a quarter for 45 s (`BROKEN_TIME`). The general says it once, gets no more orders and never asks for help again. Those of his men who run do not rally any more, so an army that is called broken never has more men again than in that moment. Those who still stand go on fighting where they are.

Until Dec 26 he said it after 20 s. But men who run from a blow into the side run on for up to 42 s, and then they rallied: Hakon's army (seed 7, 5,000 a side) was called broken at 233 s and had 1,002 of 1,688 men again at 256 s. In 32 battles of 840 a side, 7 of 80 armies that had been under a quarter for 20 s came back above 40%, 3 of 74 after 30 s, and none of 66 after 45 s.

**The end** (`finish`). When every army of a side is broken and what still stands has less than half of the enemy's strength (`LAST_SHARE`), that side gives up the field. Its units turn and run one after another, first those near the army that broke last: the news runs along the line at 25 m a second (`NEWS`). The enemy's riders hunt them. An event of kind `flight` says "What is left of <army> leaves the field". The battle is over 3 s after the last unit has turned, at 5,000 a side about 20 to 30 s after the last army broke. Why so: such a side takes no orders any more, so what is left only stood there until somebody had run down every man. Before the rule a won battle (the same seed) went on for more than 18 minutes.

Nobody loses by this rule who is not beaten. A side with one army that is not broken keeps fighting. And a side whose armies are all broken but still have half of the enemy's strength, because he has bled as much, does not run at once: what is left goes for the nearest enemy army once more. If it is still the weaker side two minutes after its last army broke (`LAST_TIME`), it gives up the field too. As long as it is the stronger side it never does. The rule is the same for both sides, for the player and for the computer. It does not touch a side without `commands`.

**He saves what is left.** An army that asks for help with less than half of its men goes 140 m back by itself, once in a battle, and says `fellBack`. An army that makes a last stand does not.

**Units in hand.** The general never gives an order to a unit the player has taken in hand, and closes the gap it leaves. If it stands for 15 s without a new order with an enemy within 80 m, he asks for it back (`asksBack`). A unit that is given back returns to its place in the lines.

### The computer as commander

With `setAI` on, a side with `commands` has a commander who gives the same six orders (`chief`). He looks round every 3 s and leaves an army alone for 30 s after an order, unless its general is through with it or an enemy army comes at one of his that nobody looks after. In this order:

0. Before any of his is in a fight, and while every enemy army only stands in its place: the nearest army attacks one of them, and another goes round its open end meanwhile, if it can strike within 240 s (`CHIEF_WIDE`). He does not do this when the enemy has an army on the move or in reserve: he would be weaker everywhere while his own walks.
1. An enemy army nobody looks after, within 170 m of one of his (`CHIEF_NEAR`): the reserve meets it, or else an idle army, or one of two that go for the same enemy.
2. An army that is through with its order helps the friend who has it worst: round the enemy's flank if he can strike within 110 s, else straight on.
3. Once every enemy army is in a fight, the reserve strikes the flank of the one that presses a friend hardest.

An army of his that holds, with an enemy so close that it counts as fighting, counts as idle too once its foot has struck nobody for 15 s (`CHIEF_QUIET`), or no more than a fifth of it has for 90 s (`CHIEF_BUSY`, `CHIEF_SLOW`). Point 2 sends it then. With 15 s for both he ran into armies that were set, and a player with bad orders won 10 of 42 battles instead of 3. Before, two armies that both held could stand 70 to 150 m apart until the end of time, or wear each other down one unit at a time.

With `setAI` off, armies without an order from the player still do something sensible: an army behind a friend supports him, the others attack the enemy opposite.

## What Render can draw

Soldier fields the sim exposes beyond the contract (Render lists them in `src/render/sim-view.ts`):

- `down`: seconds a foot soldier stays knocked down by a charging rider; above 0 means he is on the ground (#87). He also gets a velocity kick (`vx`, `vz`) away from the horse when he goes down.
- `surge`: metres of charge surge a rider has left; above 0 means he is driving into the enemy formation (#87). His position already moves through the ranks; nothing extra is needed to show that.
- `officer`: on a rider of the general's guard who has taken up the banner, his rank and name ("Captain Valerio"); empty for everyone else (#43). The banner holder is the guard unit's `capSoldier` (see The general's death and the banner).

For the elites (#359), on a soldier: `mcd`, seconds until his next shot, with `T.mis.reload` for how far a machine is wound; `shotT` and `shotA`, when a horse archer last shot and in which direction (his own `a` stays the way he rides, so he turns in the saddle by the difference). On a missile in `S.proj`: `whistle` is true on the captain's arrow.

Unit fields beyond the contract:

- `rested` (#359): 1 while the machines of Long Bolts rest on the ground, 0 while they are carried, between the two while they are set up or packed. `masked`: true while friends or the ground keep them from shooting. The unit's card and the card under the mouse say it (`src/render/hud/elite-mark.ts`).
- `mark` (#359): on horse archers, null or `{ target, t, by }`: the unit the captain's arrow called, when it flew and who shot it.
- `weary` (#359): seconds the Sealed Men have fought without a rest, 0 to 180. Above 60 their guard sinks. 0 for everybody else.
- `waverT` (#123): seconds the unit has been in its wavering stage, in half-second steps; 0 when it is not wavering. It is above 0 exactly while `mlabel` is `Wavering`.
- `waverRun` and `waverMin` (#123): how far the stage's countdown has run and how long it is, in seconds. `waverRun / waverMin` goes from 0 to 1 over the stage (faster under a heavy flank attack); at 1 the unit routs unless a lift has ended the stage. A unit can also rout earlier (a friend routing beside it, morale at minus 6), so a cue should not promise the full countdown.
- `gate` (#301): null, or the unit is on its way through a gate; `gate.on` is true while it goes through and false while it forms up or waits outside.
- `pent` (#319): true while the unit stands in a pass with both flanks covered and nobody behind it (see Holding a pass).
- The rear-rank drift of a wavering unit is already in the soldiers' positions (`waverDrift`); nothing extra is needed to draw it.

Water (#229): `S.ground.water` says where a ford and where deep water is, one number for each point. If the armies could not meet, more of it can be waded, which only the sim knows (`S.land.wet`, on points 5 m apart). `wade` on a unit is the share of its men who stand in a ford. Men in flight may be in deep water: they swim.

Real ground (#229): `SIM.H` and `SIM.tooSteep` answer for the current battle, and `S.ground` is the ground as given (undefined on the made-up field). On a unit, `high` is the average height of its men in metres, and `slim` is above 0 while steep ground keeps it narrower than it wants to be.

Setting up (#124): `S.zones` holds the two zones. They say nothing about steep ground, water or walls inside them, so ask `placeAt` where a unit really can stand.

Battle fields beyond the contract (#301): `S.walls`, the walls as given (an empty list in the open); `S.stand`, for each side whether its army's stand still holds.

Sieges (#373), what to draw (all but `wait` is in the contract, and `mayFire` says whether a jar would fly now):

- `S.siege.falling`: stones and jars in the air, `{ kind: 'stone' | 'jar', x, z, tx, tz, t, land, down }`, from (x, z) on the gate to (tx, tz), thrown at `t` and down at `land`. Each stays in the list for 2 s after that. `S.siege.blazes`: burning ground, `{ x, z, r, until }`.
- A soldier's `job` (`{ e, i }`) is his place at an engine, with `i` from 0 to 23. The last eight of a roof's crew carry earth to the heap, 8 m to the right of the roof. A unit's `tow` is its engine, and its `wait` is set while it waits before the shut gate.
- `S.walls` changes when a hole falls, so draw the walls again when `S.siege.breaches` grows.

Events (`S.events`, `{ side, text, t, kind }`) Render may style by kind:

- `gate`, `wall`, `fire`, `engine`, `smoke`, `heard` (#373): the gate or a wall falls, an engine burns or is lost, the props are lit, and digging is heard (side 1 only).

- `cap`: the general or an officer is dead ("Legate Cassian is dead", "Captain Valerio is dead"). Rally calls also use `cap` ("Legate Cassian rallies 2 units!"), as before #43; a death message always ends in "is dead".
- `handoff`: an officer takes the banner ("Captain Valerio takes command"), 3 s after the death message.
- `whistle` (#359): the captain's arrow of horse archers flies at a new enemy ("<unit>: the arrow calls <unit>").
- `stand` (#301): half of a standing army are dead ("Half of <army> are dead. The rest may break now"), once per army.
- No kind: a unit routs ("<unit> is routing!"), rallies on its own ("<unit> has rallied") or is destroyed ("<unit> has been destroyed"). Side 0's unit names take the singular verb and side 1's the plural ("Bear Warband are routing!"), except the general's guard, which is named for one man and takes the singular on both sides ("Chief Brannoc is routing!", then "Chief Brannoc's Guard is routing!") (#97).

## Open questions for Eric

- Do the four minutes with axes feel like a siege or like waiting (#373)?
- With sappers and a ram the attacker waits about six minutes before the ram rolls (#373). Is that a siege, or too long for a phone?
- Should a wall that falls also shake a garrison that makes a stand? Today nothing does until half are dead (#373, #301).
- Do the Whistling Bows annoy more than they please, on either side of the field (#359)?
- Are Long Bolts worth guarding, and is the attack they provoke too quick at 20 s?
- After three minutes the Sealed Men are tired, and now and then a Legion wears them down. Does the end of that fight look earned? Do they lie on the ground too long when heavy horse has ridden them down?
- The Sealed Men are now worth more to their army than the three other elites are to theirs, and the Whistling Bows no more than the Dust Riders they replace, so that the four factions stay level when each has its own. Is that the right trade, or should every elite feel equally strong?
- Is it right that an army with better arms and armor on every unit beats an equal one 93 times in a hundred (#359), or should a kit be worth less?
- Are the zones the right size, and should an attacker be allowed to set up beside a city as well as in front of it?
- Does a fight for a pass now feel like a push that goes somewhere, and is 7 to 12 minutes right for it?
- A river with one ford decides a battle between equal computer armies: the side that held the bank won 12 of 12 with three heavy units each and 10 of 12 with the default armies. Is a crossing too dangerous (`FORD_DEF`), or is that what a river should do?
- Should a phalanx or shield wall fall apart in a ford, so that the player has to form it again on the other side?
- Should men in flight drown in deep water? Now they swim, slowly.
- Does the phalanx feel right: safe to stand behind from the front, and gone in about 20 s when its side is hit?
- The computer's Palm Shields and Warbands raise the wall only for horse. Should foot that lives from its shields also raise it against foot, as it already does when an army makes a stand?
- Should the general's guard get the line cavalry charge rules (flank and rear multipliers, braced fronts, the charge surge)? Today they apply to `cav` only, so `cap` plays as before #18, except that strikes on any riders are judged unit to unit (#87).
- A frontal charge into formed, unbraced foot now does more on impact (Citizen Horse kills about 7 in the first 10 s and loses about 7, against 4 and 10 before) and still loses the fight. Is that the right size?
- Riders left in a static melee in the side of a fresh Heavy Infantry unit still lose it once the impact is spent; the intended play is to pull out and charge again. Is that right, or should riders who hold a flank do better?

- Answered on #4: a veteran infantry unit in an even melee holds about a minute, and the melee visibly gives ground to the stronger unit. Both are built above.
- Answered on #123 (Dec 12): units broke too soon and battles were too short. Built above: battles of about 7 minutes and a wavering stage before the rout.
- Is the wavering stage long enough to act on in a real battle? In a lone even melee it is 12 to 20 s, but the first unit to break in a full battle has usually been hit in the flank or rear, and wavers a median of 7.5 s.
