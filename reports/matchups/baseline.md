# Matchup matrix: baseline

Each cell: how often the **row** unit beats the **column** unit one on one, over 20 seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.
Units fight at their recruited size (they are not cost-equal yet). ⚠ marks a cell that disagrees
with the intended counter in `docs/units/counters.json` by more than the margin of error.

**When a cell is flagged.** A cell holds when it matches the intended counter in `docs/units/counters.json`
(a win means the row unit wins at least 60% of its 20 battles, a loss means it loses at least 60%, anything between is even).
20 battles cannot pin a win rate down exactly, so each rate has a 95% range: the span of true rates that could plausibly
give this result (Wilson score interval). A cell that misses the intent gets ⚠ only when that range rules the intent out:
an intended win whose win rate range lies entirely below 50%, an intended loss whose loss rate range lies entirely below 50%,
or an intended even where either side's win rate range lies entirely above 50%. A cell that misses the intent but is not ruled
out is listed under "Close" and has no mark. Draws count as a win for neither side.

| Row beats column | Heavy Infantry | Warband | Archers | Skirmishers | Captain and Guard |
|---|---|---|---|---|---|
| **Heavy Infantry** | · | 40% (87/83) | 100% (11/36) | 100% (5/7) | 0% (77/3) ⚠ |
| **Warband** | 60% (79/84) | · | 100% (29/37) | 100% (4/7) | 0% (64/7) ⚠ |
| **Archers** | 0% (35/12) | 0% (35/30) | · | 95% (34/39) | 0% (43/56) |
| **Skirmishers** | 0% (8/5) | 0% (9/4) | 5% (40/34) | · | 0% (10/61) ⚠ |
| **Captain and Guard** | 100% (11/78) ⚠ | 95% (33/64) ⚠ | 55% (65/33) | 15% (64/6) ⚠ | · |

## Disagrees with the design

- **Heavy Infantry vs Captain and Guard:** intended win, got lose (0-20-0); row win rate 0%, 95% range 0% to 16%
- **Warband vs Captain and Guard:** intended win, got lose (0-20-0); row win rate 0%, 95% range 0% to 16%
- **Skirmishers vs Captain and Guard:** intended lose, got even (0-5-15); row loss rate 25%, 95% range 11% to 47%
- **Captain and Guard vs Heavy Infantry:** intended lose, got win (20-0-0); row loss rate 0%, 95% range 0% to 16%
- **Captain and Guard vs Warband:** intended lose, got win (19-0-1); row loss rate 0%, 95% range 0% to 16%
- **Captain and Guard vs Skirmishers:** intended win, got even (3-0-17); row win rate 15%, 95% range 5% to 36%

## Close: misses the intent, but inside the margin of error

Not flagged. More battles (`npm run qa:matchups -- <label> 100`) would settle these.

- **Heavy Infantry vs Warband:** intended even, got lose (8-12-0); row win rate 95% range 22% to 61%, loss rate 95% range 39% to 78%
- **Warband vs Heavy Infantry:** intended even, got win (12-8-0); row win rate 95% range 39% to 78%, loss rate 95% range 22% to 61%
- **Captain and Guard vs Archers:** intended win, got even (11-0-9); row win rate 55%, 95% range 34% to 74%

A 20-battle cell is uncertain by up to about ±22 points; that is the margin of error, and the ⚠ rule above already allows for it.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
