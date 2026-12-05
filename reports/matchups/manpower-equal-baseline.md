# Matchup matrix: manpower-equal-baseline, manpower-equal

Each cell: how often the **row** unit beats the **column** unit one on one, over 20 seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.

**Manpower-equal mode.** Every unit is resized so it draws the same manpower: 110 manpower each.
A unit is not a fixed size here; it is as many men as that manpower buys.

**Scaling rule.**
- Manpower per man = the unit's manpower price / its recruited men. The price is treated as linear in men.
- Men in this matrix = 110 / manpower per man, rounded to the nearest whole man. The budget is the dearest unit's price, so no unit is scaled below its recruited size.
- Limits: never below half the recruited size or 8 men, whichever is more, and never above four times the recruited size. A clamped unit is noted in the table below, with the manpower it actually fights with.
- The front rank widens (and the block deepens) by the square root of the size change, so the unit keeps its shape. A unit that stays at its recruited size keeps its recruited width.
- A general's unit still has one general (4 hit points); scaling adds or removes guards only.
- Units with no usable manpower price are left out.

| Unit | Recruited men | Manpower price | Price source | Per man | Men in this matrix | Manpower at that size | Note |
|---|---|---|---|---|---|---|---|
| Heavy Infantry | 80 | 80 | `docs/units/costs.md`, table under "Prices for today's five units" | 1 | 110 (23 wide) | 110 |  |
| Warband | 110 | 110 | `docs/units/costs.md`, table under "Prices for today's five units" | 1 | 110 (26 wide) | 110 |  |
| Archers | 60 | 60 | `docs/units/costs.md`, table under "Prices for today's five units" | 1 | 110 (27 wide) | 110 |  |
| Skirmishers | 40 | 40 | `docs/units/costs.md`, table under "Prices for today's five units" | 1 | 110 (33 wide) | 110 |  |
| Captain and Guard | 16 | none | `docs/units/costs.md`, table under "Prices for today's five units" | | left out | | listed manpower is 0, so the unit cannot be scaled to equal manpower and is left out. |

| Row beats column | Heavy Infantry (110) | Warband (110) | Archers (110) | Skirmishers (110) |
|---|---|---|---|---|
| **Heavy Infantry** (110) | · | 100% (44/64) | 100% (15/31) | 100% (7/11) |
| **Warband** (110) | 0% (69/54) | · | 100% (56/50) | 100% (11/20) |
| **Archers** (110) | 0% (33/18) | 0% (49/55) | · | 90% (47/48) |
| **Skirmishers** (110) | 0% (11/7) | 0% (19/10) | 5% (49/47) | · |

## Value for manpower

Score: wins plus half the draws, over the unit's whole row (60 battles). 50% means the unit fights exactly as well as its manpower
buys against this roster. With 60 battles a row score is uncertain by up to about ±13 points.

| Unit | Score | Reading |
|---|---|---|
| Heavy Infantry | 100% | wins more than its manpower says: looks underpriced |
| Warband | 67% | wins more than its manpower says: looks underpriced |
| Archers | 30% | wins less than its manpower says: looks overpriced |
| Skirmishers | 3% | wins less than its manpower says: looks overpriced |

One-on-one fights cannot price what a unit does in a full battle: skirmishers screen, archers wear units down before melee,
and a general inspires and rallies. Those units will look overpriced here by design. Read this as evidence for the Unit Designer, not a verdict.

## Pairs `counters.json` marks even

`docs/units/costs.md` asks for these to land between 40% and 60% at equal manpower once the formula is calibrated.
- **Heavy Infantry vs Warband:** 100% (20-0-0); outside 40 to 60%.

The intents in `docs/units/counters.json` are written for recruited size, so cells here are not marked ⚠.

A 20-battle cell is uncertain by up to about ±22 points; treat close calls as even.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
