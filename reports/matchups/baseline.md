# Matchup matrix: baseline

Each cell: how often the **row** unit beats the **column** unit one on one, over 20 seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.
Units fight at their recruited size (they are not cost-equal yet). ⚠ marks a cell that disagrees
with the intended counter in `docs/units/counters.json`.

| Row beats column | Heavy Infantry | Warband | Archers | Skirmishers | Captain and Guard |
|---|---|---|---|---|---|
| **Heavy Infantry** | · | 40% (87/83) | 100% (11/36) | 100% (5/7) | 0% (77/3) |
| **Warband** | 60% (79/84) | · | 100% (29/37) | 100% (4/7) | 0% (64/7) |
| **Archers** | 0% (35/12) | 0% (35/30) | · | 95% (34/39) | 0% (43/56) |
| **Skirmishers** | 0% (8/5) | 0% (9/4) | 5% (40/34) | · | 0% (10/61) |
| **Captain and Guard** | 100% (11/78) | 95% (33/64) | 55% (65/33) | 15% (64/6) | · |

_No `docs/units/counters.json` yet, so nothing is checked against a design._

A 20-battle cell is uncertain by up to about ±22 points; treat close calls as even.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
