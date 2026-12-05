# Matchup matrix: cost-equal-baseline, cost-equal (equal coin)

Each cell: how often the **row** unit beats the **column** unit one on one, over 20 seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.

**Cost-equal mode.** Every unit is resized so it costs the same coin: 600 coin each.
A unit is not a fixed size here; it is as many men as that coin buys.

**Scaling rule.**
- Coin per man = the unit's coin price / its recruited men. The price is treated as linear in men, so the 40-coin fixed cost per unit in the `docs/units/costs.md` formula is spread over the men rather than charged once.
- Men in this matrix = 600 / coin per man, rounded to the nearest whole man. The budget is the dearest unit's price, so no unit is scaled below its recruited size.
- Limits: never below half the recruited size or 8 men, whichever is more, and never above four times the recruited size. A clamped unit is noted in the table below, with the coin it actually fights with.
- The front rank widens (and the block deepens) by the square root of the size change, so the unit keeps its shape. A unit that stays at its recruited size keeps its recruited width.
- A general's unit still has one general (4 hit points); scaling adds or removes guards only.
- Units with no usable coin price are left out.

| Unit | Recruited men | Coin price | Price source | Per man | Men in this matrix | Coin at that size | Note |
|---|---|---|---|---|---|---|---|
| Heavy Infantry | 80 | 595 | `docs/units/costs.md`, table under "Prices for today's five units" | 7.44 | 81 (20 wide) | 602 |  |
| Warband | 110 | 600 | `docs/units/costs.md`, table under "Prices for today's five units" | 5.45 | 110 (26 wide) | 600 |  |
| Archers | 60 | 240 | `docs/units/costs.md`, table under "Prices for today's five units" | 4 | 150 (32 wide) | 600 |  |
| Skirmishers | 40 | 180 | `docs/units/costs.md`, table under "Prices for today's five units" | 4.50 | 133 (36 wide) | 599 |  |
| Captain and Guard | 16 | 325 | `docs/units/costs.md`, table under "Prices for today's five units" | 20.31 | 30 (11 wide) | 609 | Listed price is 0 (free with a general); the formula price 325 is used instead, so this shows what the unit is worth at its formula price. |

`src/data/units.ts` has no `cost` field on any unit yet (prices arrive with the roster build, #31), so a price is taken from `docs/units/` only when a table row there has the same label and the same number of men as a unit in the sim.

| Row beats column | Heavy Infantry (81) | Warband (110) | Archers (150) | Skirmishers (133) | Captain and Guard (30) |
|---|---|---|---|---|---|
| **Heavy Infantry** (81) | · | 40% (87/85) | 100% (28/58) | 100% (13/30) | 0% (60/2) |
| **Warband** (110) | 60% (78/85) | · | 80% (63/48) | 100% (15/27) | 0% (56/5) |
| **Archers** (150) | 0% (59/29) | 20% (49/65) | · | 100% (42/45) | 5% (48/63) |
| **Skirmishers** (133) | 0% (32/14) | 0% (29/12) | 5% (44/39) | · | 0% (24/74) |
| **Captain and Guard** (30) | 100% (3/60) | 100% (13/56) | 95% (63/46) | 20% (81/11) | · |

## Value for coin

Score: wins plus half the draws, over the unit's whole row (80 battles). 50% means the unit fights exactly as well as its coin
buys against this roster. With 80 battles a row score is uncertain by up to about ±11 points.

| Unit | Score | Reading |
|---|---|---|
| Heavy Infantry | 60% | within the margin of error of fair |
| Warband | 60% | within the margin of error of fair |
| Archers | 31% | wins less than its coin says: looks overpriced |
| Skirmishers | 6% | wins less than its coin says: looks overpriced |
| Captain and Guard | 87% | wins more than its coin says: looks underpriced |

One-on-one fights cannot price what a unit does in a full battle: skirmishers screen, archers wear units down before melee,
and a general inspires and rallies. Those units will look overpriced here by design. Read this as evidence for the Unit Designer, not a verdict.

## Pairs `counters.json` marks even

`docs/units/costs.md` asks for these to land between 40% and 60% at equal coin once the formula is calibrated.
- **Heavy Infantry vs Warband:** 40% (8-12-0); inside 40 to 60%.

The intents in `docs/units/counters.json` are written for recruited size, so cells here are not marked ⚠.

A 20-battle cell is uncertain by up to about ±22 points; treat close calls as even.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
