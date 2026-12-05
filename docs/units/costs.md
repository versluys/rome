# Cost model (draft, issue #11)

Status: **draft for Eric to review. No prices are in `src/data/units.ts` yet.** The prices below use the proposed stats of the recommended roster in `docs/units/roster-options.md`; they change if Eric picks differently.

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

**Manpower** = men (see choice 2 below for an alternative)

## Prices for today's five units

| Unit | Men | V | Unit value | Coin | Grain | Manpower | Current hand-set `val` |
|---|---|---|---|---|---|---|---|
| Heavy Infantry | 80 | 1.77 | 142 | 595 | 8 | 80 | 1.25 |
| Warband | 110 | 1.53 | 169 | 600 | 11 | 110 | 1.0 |
| Archers | 60 | 1.04 | 63 | 240 | 6 | 60 | 0.7 |
| Skirmishers | 40 | 0.90 | 36 | 180 | 4 | 40 | 0.6 |
| Captain and Guard | 16 | 4.09 | 65 | 325 | 7 | 16 | 3.0 |

**Check against what we already have.** Scaled so Warband equals 1, the formula gives Heavy Infantry 1.16, Archers 0.68, Skirmishers 0.59 and Captain 2.67. The hand-set `val` numbers already in the game are 1.25, 0.70, 0.60 and 3.0. So the formula reproduces the existing judgement within about 11%, which suggests it is measuring the right things.

**Check against the matchup matrix.** The formula says Warband (169) is a bit stronger than Heavy Infantry (142) at recruited size; QA's baseline has Warband winning 60% of the time. That agrees.

**Where it disagrees, and why that matters.** The formula says Captain and Guard (65) is less than half as strong as Heavy Infantry (142), yet in QA's baseline it wins all 20 battles. Something in the rules gives mounted units far more power than their stats suggest: the general's 4 hit points, the knock-back and flank shock of a mounted charge, the extra reach on horseback, or the chasing range. That is a question for the Sim agent, not a price to fix here. Pricing the guard by its actual results would make it absurdly expensive; pricing it by its stats makes it a bargain. Either the rules or the stats have to change, which is why every guard option in `roster-options.md` fights less.

## Prices for the recommended set (proposed stats)

These stats are sketches to price the options. They are not built and Eric has not approved them.

| Unit | Men | atk | dsk | arm | shd | chg | mor | run | Missile | V | Value | Coin | Grain |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Line Swordsmen | 80 | 10 | 6 | 6 | 4 | 5 | 13 | 4.3 | | 1.77 | 142 | 595 | 8 |
| River Marines | 80 | 8 | 5 | 3 | 3 | 4 | 10 | 5.0 | | 1.27 | 102 | 415 | 8 |
| Hired Bowmen | 60 | 3 | 2 | 1 | 0 | 1 | 9 | 4.3 | arrow 6, 150 m, 30 | 1.09 | 65 | 250 | 6 |
| Javelin Youths | 40 | 4 | 2 | 1 | 2 | 2 | 8 | 5.4 | javelin 10 AP, 55 m, 6 | 0.90 | 36 | 180 | 4 |
| Citizen Horse | 40 | 9 | 5 | 4 | 3 | 10 | 11 | 8.0 | | 2.70 | 108 | 580 | 16 |
| Legate's Horse | 16 | 10 | 6 | 6 | 3 | 8 | 15 | 8.0 | | 3.40 | 54 | 290 | 7 |
| Torcbearers | 60 | 14 | 7 | 6 | 4 | 10 | 15 | 4.4 | | 2.33 | 140 | 540 | 6 |
| Clan Warriors | 110 | 12 | 4 | 2 | 3 | 10 | 11 | 4.8 | | 1.53 | 169 | 600 | 11 |
| Crag Slingers | 60 | 3 | 2 | 1 | 0 | 1 | 8 | 4.5 | sling 6, 120 m, 40 | 1.00 | 60 | 235 | 6 |
| Clan Javelins | 40 | 4 | 2 | 1 | 2 | 2 | 8 | 5.4 | javelin 10 AP, 55 m, 6 | 0.90 | 36 | 180 | 4 |
| Clan Riders | 48 | 8 | 4 | 2 | 3 | 8 | 10 | 8.5 | | 2.30 | 110 | 615 | 20 |
| Chief's Hearth Riders | 16 | 11 | 5 | 5 | 3 | 10 | 15 | 8.5 | | 3.46 | 55 | 290 | 7 |

What the table shows:

- **Coin per point of value.** Line Swordsmen cost 4.2 coin per point; Clan Warriors 3.6. The Republic pays more coin for the same fighting power; the Clans pay in men (110 against 80) and grain (11 against 8).
- **Torcbearers against Line Swordsmen.** Nearly equal value (140 and 142) and similar coin, but the Torcbearers need only 60 men. In a campaign that makes them the Clans' answer when manpower runs short.
- **Cavalry is dear to feed.** Clan Riders eat 20 grain a turn, more than twice a Clan Warriors unit. That keeps cavalry a deliberate choice rather than the default.
- **Missile units are cheap in coin** because they are weak in melee. Their real price is that they lose any fight that reaches them.

## Prices for the planned third faction (after v1)

The city league's phalanx and heavy cavalry (see section 7 of `roster-options.md`) need two additions to the formula, because their strength comes from rules that the stats alone do not show:

- **Formation term**, added to Melee: +0.10 for a hoplite phalanx (rule R10; a front defence bonus of about +4, counted at half weight because it only works from the front), +0.25 for a pike phalanx (R10 plus extra ranks striking). Both are guesses to be calibrated like everything else.
- **Mount** becomes 1.6 for heavy cavalry (rule R11, field `weight: 'heavy'`) and stays 1.5 for light.
- **Kit:** horse armour adds 3 coin per man.

| Unit | Men | atk | dsk | arm | shd | chg | mor | run | V | Value | Coin | Grain |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ward Shields (phalanx) | 96 | 8 | 5 | 6 | 5 | 3 | 12 | 4.0 | 1.64 | 158 | 700 | 10 |
| Sworn Pairs (phalanx) | 60 | 11 | 7 | 6 | 5 | 5 | 17 | 4.2 | 2.34 | 140 | 555 | 6 |
| Long Pikes (pike phalanx) | 128 | 7 | 3 | 3 | 2 | 2 | 11 | 3.9 | 1.24 | 159 | 595 | 13 |
| Diamond Horse (heavy) | 40 | 10 | 6 | 6 | 3 | 12 | 13 | 8.3 | 3.57 | 143 | 685 | 16 |
| Cornel Lances (heavy) | 40 | 11 | 5 | 5 | 0 | 15 | 13 | 8.5 | 3.35 | 134 | 625 | 16 |
| Barded Riders (heavy, horse armour) | 32 | 9 | 6 | 10 | 2 | 10 | 13 | 7.2 | 3.52 | 113 | 675 | 13 |

For comparison, the light Citizen Horse is value 108 for 580 coin. Diamond Horse and Cornel Lances cost 8 to 18% more coin for 24 to 32% more value. Barded Riders pay for their horse armour but score only about 5% more, because the formula does not yet value near-immunity to arrows; that is one of the things calibration has to fix. All heavy cavalry needs rule R11 to be worth its price; without it the sim treats heavy cavalry as light cavalry with more armour.

## How the formula will be tuned

The coefficients above are a starting point. Once Eric picks a roster and it is built:

1. QA runs the matchup matrix at equal coin rather than equal unit count. That needs a cost-equal mode in `scripts/qa/matchups.ts`, which is QA's to add; I will file the request.
2. I fit the coefficients so that pairs marked "even" in `counters.json` land between 40% and 60%.
3. Units whose results stay far from their price (as the guard is today) go to the Sim agent as rule questions, not to the price list as fudge factors.

## Choices for Eric

1. Should the general's guard cost coin at all, or come free with a general? (Most strategy games tie it to the general.)
2. Manpower: one per man for every unit (simple), or weighted by how rare the men are, for example 3 per horseman and 2 per noble, so elite units are limited without a separate pool?
3. Is "one grain feeds 10 men for one turn, horsemen eat four times as much" the right feel for the campaign, or should cavalry be cheaper to keep?

## Sources

1. Polybius, *Histories* 6.39 (monthly grain rations), trans. W. R. Paton, on LacusCurtius: https://penelope.uchicago.edu/Thayer/e/roman/texts/polybius/6*.html
