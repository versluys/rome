# Cost model (issue #11)

Status: **Eric decided the two open pricing rules on PR #16: the general's guard is free with a general, and manpower is weighted (Eric, 2026-12-04, PR #16). The v1 prices below are in `src/data/units.ts` as each unit's `cost` since issue #31.** The coefficients are still a first guess, to be calibrated now that the units exist (see the end of this file).

**`val` in `src/data/units.ts`.** The sim uses `val` (battle value per man) to weigh army strength in morale. The four units that existed before #31 keep their hand-set `val`. The six new units take V from the table below divided by Warband's V (1.53), so Warband stays 1.0: River Marines 0.83, Citizen Horse 1.76, Legate's Horse 2.22, Torcbearers 1.52, Clan Riders 1.50, Chief's Hearth Riders 2.26. Since #116 the two guards fight with less attack and defence skill, so their `val` follows the formula down: Legate's Horse 2.05, Chief's Hearth Riders 2.14. Since #78 the Torcbearers have attack 12 (and 53 men since #13), and the Warband morale 12 and running speed 5.1, so their `val` follows the formula too: Torcbearers 2.21 / 1.53 = 1.44, Warband 1.62 / 1.53 = 1.06. The divisor stays 1.53 (the Warband's V before #78) so that no other unit's `val` moves; Warband is now 1.06 instead of exactly 1.0. Since #13 River Marines have morale 12, so their `val` is 1.37 / 1.53 = 0.90 (0.83 before). Since #326 (Eric's option A, Jan 2, 2027) Torcbearers have charge 9, 2.19 / 1.53 = 1.43, and the Warband has 86 men and attack 14, so 1.13.

## What the three costs mean

Every unit has a `UnitCost` (see `src/shared/battle.ts`) with three parts. Each one stands for something different, so the factions can be cheap or dear in different ways.

| Cost | When it is paid | What it stands for |
|---|---|---|
| **Coin** | once, to recruit | Equipment and training: armour, weapons, horses, drill |
| **Grain** | every campaign turn | Food for the men and their horses |
| **Manpower** | once, drawn from the region's pool | The men themselves |

Because coin pays for kit and manpower pays for bodies, an armoured River Republic unit costs a lot of coin per man, while a Highland Clans unit costs little coin but many men. That asymmetry falls out of the formula below; it is not a separate faction rule.

## Step 1: fighting value per man (V)

V measures how much one soldier is worth in battle, in units where a plain levy spearman is about 1. It is built from the stats in `UnitType`, using the same slopes the sim uses to decide hits, so a point of attack is worth what it is worth in combat.

```
V = (Melee + Missile + Speed) x Morale x Mount
```

**Melee** = 1 + 0.05 x (atk + 0.4 x chg - 8) + 0.05 x (dsk + arm + shd - 8)

- In the sim, each point of attack over the target's defence adds 3.5 percentage points to the chance of a kill per strike, and each point of defence takes 3.5 away (`strike()` in `src/sim/battle.ts`). 8 is a middling attack and a middling defence.
- The charge bonus only counts on the first blow, so it is weighted at 0.4.
- I tried the sim's own 0.035 as a ratio (kill rate divided by death rate). That version predicted Heavy Infantry would beat Warband, which QA's matrix contradicts. This gentler additive form with 0.05 agrees with the matrix. It is a judgement, not a statistical fit.

**Missile** = 0.02 x min(ammo, 30) x p + 0.002 x range, and 0 for units with no missiles

- p is the chance one missile kills a reference target with armour 3 and shield 3, from the sim's missile formula: p = 0.55 + 0.06 x (missile attack - 6). Armour-piercing missiles halve armour, so the target's defence counts as 4.5 instead of 6.
- Ammunition is capped at 30 because a unit rarely gets to fire more than that before melee.
- Range is worth a little on its own: it lets you shoot without being shot.

**Speed** = 0.08 x (running speed in m/s - 4.5)

**Morale** = 1 + 0.04 x (base morale - 10)

**Mount** = 1.5 for mounted units, 1 otherwise. It stands for what horses add that the stats miss: the charge knock-back, the flank shock a mounted charge causes, and speed to pick fights.

Unit value is V x men.

## Step 2: prices

**Coin** = 40 + men x (2.5 x V + kit), rounded to the nearest 5

- 40 is the fixed cost of a unit: officers, standard, musician.
- kit = 0.25 x (arm + shd) + 5 if mounted + 0.5 if it has missiles. Armour and shields are the expensive part of a soldier's gear; a horse is the most expensive thing he can own; missiles need a supply of arrows, bullets or javelins.

**Grain per turn** = men / 10 for foot, men x 4 / 10 for mounted, rounded up

- One grain feeds 10 foot soldiers for one campaign turn.
- A mounted man counts four times. Polybius gives a Roman foot soldier about two-thirds of a medimnus (a Greek grain measure) of grain a month, and a Roman horseman seven medimni of barley and two of wheat, which is over thirteen times as much; an allied horseman got about nine and a half times as much [1, 6.39]. Those rations fed several horses and the grooms who cared for them. Our riders have one horse each, so I took roughly a third of that.

**Manpower** = men x manpower rate (Eric chose weighted manpower, 2026-12-04, PR #16)

| Manpower rate | Who | Why |
|---|---|---|
| 1 | Commoners and citizens: line infantry, warriors, archers, skirmishers, hoplites | Any able man from the region |
| 2 | Nobles: Torcbearers | Only a few families in a region can field them |
| 3 | Horsemen: every mounted unit except the general's guard | The man must own, feed and train a horse; only the richest can |
| 0 | The general's guard | It comes with the general and is not recruited from the region (see below) |

The rate is a design label set by hand in this file, not a stat the formula derives. It makes elite units scarce without a separate pool for nobles or horses. It is not the same thing as the `weight` field on `UnitType` (light or heavy cavalry, a combat rule); a heavy and a light cavalry unit both draw 3 per rider.

**The general's guard is free** (Eric, 2026-12-04, PR #16): 0 coin and 0 manpower, because it comes with the general rather than being recruited. It still eats grain every turn, because its men and horses still need feeding. If Eric meant grain to be free too, set guard grain to 0; it is a one-line change in the build PR.

## Prices for today's five units

| Unit | Men | V | Unit value | Coin | Grain | Manpower | Current hand-set `val` |
|---|---|---|---|---|---|---|---|
| Heavy Infantry | 80 | 1.77 | 142 | 595 | 8 | 80 | 1.25 |
| Warband | 110 | 1.53 | 169 | 600 | 11 | 110 | 1.0 (1.06 since #78, see the v1 table) |
| Archers | 60 | 1.04 | 63 | 240 | 6 | 60 | 0.7 |
| Skirmishers | 40 | 0.90 | 36 | 180 | 4 | 40 | 0.6 |
| Captain and Guard | 16 | 4.09 | 65 | 0 (formula: 325) | 7 | 0 | 3.0 |

Heavy Infantry, Warband, Archers and Skirmishers stay in the approved v1 roster unchanged, so these are their v1 prices. Captain and Guard is retired when the two faction guards are built; it is shown free here under Eric's guard rule, with the formula's coin kept for reference.

**Check against what we already have.** Scaled so Warband equals 1, the formula gives Heavy Infantry 1.16, Archers 0.68, Skirmishers 0.59 and Captain 2.67. The hand-set `val` numbers already in the game are 1.25, 0.70, 0.60 and 3.0. So the formula reproduces the existing judgement within about 11%, which suggests it is measuring the right things.

**Check against the matchup matrix.** The formula says Warband (169) is a bit stronger than Heavy Infantry (142) at recruited size; QA's baseline has Warband winning 60% of the time. That agrees.

**Where it disagrees, and why that matters.** The formula says Captain and Guard (65) is less than half as strong as Heavy Infantry (142), yet in QA's baseline it wins all 20 battles. Something in the rules gives mounted units far more power than their stats suggest: the general's 4 hit points, the knock-back and flank shock of a mounted charge, the extra reach on horseback, or the chasing range. That is a question for the Sim agent, not a price to fix here. Pricing the guard by its actual results would make it absurdly expensive; pricing it by its stats makes it a bargain. Either the rules or the stats have to change, which is why every guard option in `roster-options.md` fights less.

## Prices for the approved v1 roster

Stats for the six new units are proposals: Eric approved the units on PR #16, and he approves the exact numbers when he playtests the build PR. The four units that exist today keep their current stats. Both factions share Archers and Skirmishers.

| Unit | Faction | Men | atk | dsk | arm | shd | chg | mor | run | Missile | V | Value | Coin | Grain | Rate | Manpower |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Heavy Infantry | Republic | 80 | 10 | 6 | 6 | 4 | 5 | 13 | 4.3 | | 1.77 | 142 | 595 | 8 | 1 | 80 |
| River Marines | Republic | 80 | 8 | 5 | 3 | 3 | 4 | 12 | 5.0 | | 1.37 | 110 | 435 | 8 | 1 | 80 |
| Citizen Horse | Republic | 40 | 9 | 5 | 4 | 3 | 10 | 11 | 8.0 | | 2.70 | 108 | 580 | 16 | 3 | 120 |
| Legate's Horse | Republic | 16 | 8 | 5 | 6 | 3 | 8 | 15 | 8.0 | | 3.13 | 50 | 0 (formula: 280) | 7 | 0 | 0 |
| Torcbearers | Clans | 53 | 12 | 7 | 6 | 4 | 9 | 15 | 4.4 | | 2.19 | 116 | 460 | 6 | 2 | 106 |
| Warband | Clans | 86 | 14 | 4 | 2 | 3 | 10 | 12 | 5.1 | | 1.73 | 149 | 520 | 9 | 1 | 86 |
| Clan Riders | Clans | 48 | 8 | 4 | 2 | 3 | 8 | 10 | 8.5 | | 2.30 | 110 | 615 | 20 | 3 | 144 |
| Chief's Hearth Riders | Clans | 16 | 9 | 4 | 6 | 3 | 10 | 15 | 8.5 | | 3.28 | 52 | 0 (formula: 285) | 7 | 0 | 0 |
| Archers | both | 60 | 3 | 2 | 1 | 0 | 1 | 8 | 4.3 | arrow 6, 150 m, 30 | 1.04 | 63 | 240 | 6 | 1 | 60 |
| Skirmishers | both | 40 | 4 | 2 | 1 | 2 | 2 | 8 | 5.4 | javelin 10 AP, 55 m, 6 | 0.90 | 36 | 180 | 4 | 1 | 40 |

Changes from the draft: Clan Bowmen replace Crag Slingers, so the Clans use today's Archers (240 coin) instead of slingers (235). The Republic's Archers keep today's morale 8 instead of the draft's 9, so both factions share one unit (240 coin instead of 250). Working names from the draft (Line Swordsmen, Clan Warriors, Hired Bowmen, Javelin Youths, Clan Javelins) are dropped; labels stay as they are until the rebrand in issue #23.

**Proposed in #326, until Eric decides** (`roster.md`, "Retuned for the charge on foot"): the row of Torcbearers, with charge 9 and 460 coin (10 and 465 before). The formula is unchanged. It counts a charge at 0.4 of a point of attack, a weight set before a charge on foot hit hard. For foot with a charge above 6 that may now be too low. It has not been measured.

What the table shows:

- **Coin per point of value.** Heavy Infantry cost 4.2 coin per point; Warband 3.5. The Republic pays more coin for the same fighting power; the Clans pay in men (110 against 80) and grain (11 against 8).
- **Weighted manpower makes elites scarce.** Value per point of manpower: Heavy Infantry 1.78, Warband 1.62, Torcbearers 1.09, Citizen Horse 0.90, Clan Riders 0.76. Before weighting, Torcbearers were the Clans' cheapest unit in men (60) and so the answer to a thin manpower pool. Now they draw 106 (120 before #78), about as many as a Warband, so a region can field only a few. That is what Eric asked for.
- **Cavalry is dear in every currency.** Clan Riders eat 20 grain a turn and draw 144 manpower, the most of any v1 unit. Cavalry stays a deliberate choice rather than the default.
- **The guard costs only grain.** A general's guard eats 7 grain a turn and nothing else. Its fighting value (50 to 52 since #116) is meant to be small, so a free guard is fair only if Sim's fix in #12 makes it fight like its stats. Today's captain beats a full Heavy Infantry unit in every QA battle; a free unit that strong would be a free win.
- **Missile units are cheap in coin** because they are weak in melee. Their real price is that they lose any fight that reaches them.

## Prices for Tallas and Almadena (#256)

Eric picked these armies on Dec 22, 2026. Prices come from the formula above with the three additions made for the phalanx and heavy horse (next section): +0.10 to Melee for a phalanx, Mount 1.6 for heavy horse, and 3 coin a man for horse armour. `val` is V divided by 1.53, as for every other unit. Archers and Skirmishers keep their prices.

| Unit | Faction | Men | atk | dsk | arm | shd | chg | mor | run | val | Coin | Grain | Rate | Manpower | Bronze |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ward Shields | Tallas | 92 | 8 | 5 | 4 | 5 | 3 | 12 | 4 | 1.00 | 600 | 10 | 1 | 92 | 10 |
| Cornel Lances | Tallas | 36 | 11 | 5 | 5 | 0 | 12 | 13 | 8.5 | 2.12 | 555 | 15 | 3 | 108 | 8 |
| Hinge Guards | Tallas | 75 | 9 | 6 | 3 | 4 | 5 | 12 | 4.9 | 1.01 | 460 | 8 | 1 | 75 |  |
| Hide Shields | Tallas | 95 | 8 | 4 | 1 | 4 | 3 | 10 | 4.6 | 0.73 | 425 | 10 | 1 | 95 |  |
| Dust Riders | Tallas | 33 | 8 | 4 | 1 | 3 | 8 | 10 | 9 | 1.49 | 425 | 14 | 3 | 99 |  |
| White Manes | Tallas | 16 | 9 | 5 | 6 | 2 | 11 | 15 | 8.5 | 2.16 | 0 | 7 | 0 | 0 |  |
| Sun Axes | Almadena | 50 | 11 | 6 | 9 | 4 | 5 | 14 | 3.9 | 1.33 | 455 | 5 | 2 | 100 |  |
| Palm Shields | Almadena | 75 | 7 | 6 | 5 | 6 | 2 | 12 | 4.1 | 0.99 | 530 | 8 | 1 | 75 |  |
| Quarry Swords | Almadena | 72 | 10 | 6 | 3 | 2 | 8 | 12 | 5 | 1.02 | 410 | 8 | 1 | 72 |  |
| Shade Bows | Almadena | 66 | 3 | 2 | 3 | 0 | 1 | 9 | 4.2 | 0.77 | 315 | 7 | 1 | 66 |  |
| Kiln Riders | Almadena | 25 | 9 | 6 | 11 | 0 | 9 | 14 | 6.8 | 2.26 | 525 | 10 | 3 | 75 | 10 |
| Noon Guard | Almadena | 16 | 8 | 5 | 8 | 2 | 8 | 15 | 7.4 | 2.05 | 0 | 7 | 0 | 0 |  |

**Proposed in #326, until Eric approves the pull request:** the row of Ward Shields, the men of Hinge Guards (80 before), Hide Shields (100), Dust Riders (40), Palm Shields (80) and Shade Bows (72), and defence skill 6 for Kiln Riders (5 before). Their coin, grain, manpower and `val` follow from the formula. Ward Shields cost 110 coin less than the provisional 710, because they have two points less armour, one point less attack and four men fewer. Their bronze stays at 10. The formula has no term for the shield wall, so taking it from Hide Shields does not change their price a man.

**Bronze** (Eric, Dec 22). Only these three units need it: 1 bronze arms 10 foot or 5 riders, rounded up, and horse armour counts the same again. Replacing losses costs the same share, rounded up. Coin does not change, because coin pays the smith and bronze is the metal. The numbers go into `src/data/units.ts` when the contract has the field (#283). The amounts are first guesses that spiral 3 tests.

## The first prices for the phalanx and heavy horse (Dec 4)

This section is the record from Dec 4. Ward Shields and Cornel Lances have since changed; the table above has today's numbers.

The city league's phalanx and heavy cavalry (see section 7 of `roster-options.md`) need two additions to the formula, because their strength comes from rules that the stats alone do not show:

- **Formation term**, added to Melee: +0.10 for a hoplite phalanx (rule R10; a front defence bonus of about +4, counted at half weight because it only works from the front), +0.25 for a pike phalanx (R10 plus extra ranks striking). Both are guesses to be calibrated like everything else.
- **Mount** becomes 1.6 for heavy cavalry (rule R11, field `weight: 'heavy'`) and stays 1.5 for light.
- **Kit:** horse armour adds 3 coin per man.

| Unit | Men | atk | dsk | arm | shd | chg | mor | run | V | Value | Coin | Grain | Rate | Manpower |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Ward Shields (phalanx), approved** | 96 | 8 | 5 | 6 | 5 | 3 | 12 | 4.0 | 1.64 | 158 | 700 | 10 | 1 | 96 |
| Sworn Pairs (phalanx), not picked | 60 | 11 | 7 | 6 | 5 | 5 | 17 | 4.2 | 2.34 | 140 | 555 | 6 | 2 | 120 |
| Long Pikes (pike phalanx), not picked | 128 | 7 | 3 | 3 | 2 | 2 | 11 | 3.9 | 1.24 | 159 | 595 | 13 | 1 | 128 |
| Diamond Horse (heavy), not picked | 40 | 10 | 6 | 6 | 3 | 12 | 13 | 8.3 | 3.57 | 143 | 685 | 16 | 3 | 120 |
| **Cornel Lances (heavy), approved** | 40 | 11 | 5 | 5 | 0 | 15 | 13 | 8.5 | 3.35 | 134 | 625 | 16 | 3 | 120 |
| Barded Riders (heavy, horse armour), not picked | 32 | 9 | 6 | 10 | 2 | 10 | 13 | 7.2 | 3.52 | 113 | 675 | 13 | 3 | 96 |

Eric approved Ward Shields and Cornel Lances for the league (Eric, 2026-12-04, PR #16). The others stay here as the record of what was priced. Ward Shields are citizens at rate 1; their scarcity comes from coin (the bronze), not men.

For comparison, the light Citizen Horse is value 108 for 580 coin. Diamond Horse and Cornel Lances cost 8 to 18% more coin for 24 to 32% more value. Barded Riders pay for their horse armour but score only about 5% more, because the formula does not yet value near-immunity to arrows; that is one of the things calibration has to fix. All heavy cavalry needs rule R11 to be worth its price; without it the sim treats heavy cavalry as light cavalry with more armour.

## Measured check: is Archers' `val` too low? (issue #161)

Sim found while tracing #144 that a third Bowmen unit moves the River Republic's win rate by about 19 points, against about 7 to 10 for a third Javelins unit, and asked whether Archers' `val` of 0.7 is too low. I measured it by adding one unit to the Republic's default list and running seeds 1 to 100, both sides AI, on `main` after #160. Adding a unit changes every later random roll, so the runs share seeds but are not truly paired; the margin on each is about 10 points.

| Added to the Republic | Unit value (men x `val`) | Republic wins | Change | Change in log-odds per point of unit value |
|---|---|---|---|---|
| nothing (CI on `main`) | | 49% | | |
| Bowmen III (x 0, z -150) | 60 x 0.7 = 42 | 68% | +19 | 0.019 |
| Javelins III (x 0, z -80, Sim's run on #144) | 40 x 0.6 = 24 | 56% | +7 | 0.012 |
| Boar Warband (x 0, z -165) | 110 x 1.06 = 117 | 90% | +41 | 0.019 |
| Legion IV (x 0, z -165) | 80 x 1.25 = 100 | 93% | +44 | 0.026 |

Win rates bunch up near 100%, so a big unit's raw change understates it. The last column uses log-odds (ln of wins over losses), which does not saturate, divided by the unit's value.

What it shows:

- **Archers are not undervalued.** A Bowmen unit has 1.75 times the value of a Javelins unit, so its larger effect is expected. Per point of value it adds exactly what a Warband adds (0.019 each), and less than a Legion (0.026). Raising Archers' `val` would make them look stronger than a Warband per point, which the battles do not support.
- **Coin agrees.** Coin per point of win rate gained: Bowmen 240 / 19 = 12.6, Legion 595 / 44 = 13.5, Warband 620 / 41 = 15.1. Archers are priced in line with the line infantry.
- **So no change**: Archers keep `val` 0.7 and their price (240 coin, 6 grain, 60 manpower).
- **Two loose ends, not changed here.** Heavy Infantry gives more per point than its `val` of 1.25 says (it would be about 1.7 at the Warband's rate), and Javelins give less than their 0.6 (about 0.4). The Javelins figure rests on a +7 change inside a 10-point margin, so it may be noise. Both feed the army-strength term in morale and the general's pull-out rule, so a change would move the faction split; they are candidates for the cost-equal calibration below, not for a quick fix.

## How the formula will be tuned

The coefficients above are a starting point. Eric has picked the roster; once it is built:

1. QA runs the matchup matrix at equal coin rather than equal unit count. That needs a cost-equal mode in `scripts/qa/matchups.ts`, which is QA's to add. The Lead files that request.
2. I fit the coefficients so that pairs marked "even" in `counters.json` land between 40% and 60%.
3. Units whose results stay far from their price (as the guard is today) go to the Sim agent as rule questions, not to the price list as fudge factors.

## Choices for Eric

Decided (Eric, 2026-12-04, PR #16):

1. ~~Should the general's guard cost coin?~~ **Free with a general.** Recorded above as 0 coin and 0 manpower, still eating grain.
2. ~~Manpower: one per man, or weighted?~~ **Weighted:** horsemen 3, nobles 2, everyone else 1.

Still open:

3. Is "one grain feeds 10 men for one turn, horsemen eat four times as much" the right feel for the campaign, or should cavalry be cheaper to keep? This matters in Phase 3 (campaign), not for battles.
4. "Free" guard: I read it as no coin and no manpower, but still paying grain. Confirm, or say if grain should be free too.

## Sources

1. Polybius, *Histories* 6.39 (monthly grain rations), trans. W. R. Paton, on LacusCurtius: https://penelope.uchicago.edu/Thayer/e/roman/texts/polybius/6*.html
