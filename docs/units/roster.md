# Approved unit roster

Status: **the Aquilar and Morivik units were approved by Eric on PR #16 (issue #11) and built in issue #31. The Tallas and Almadena armies were picked by Eric on Dec 22 (issue #256), and he approved the eleven built units and Almadena's list on Dec 23 (PR #289); see "Built in #256".** **Ward Shields, Tallas's list and the changed numbers in "Tuned in #326" are proposals until Eric approves the pull request.** The build uses the approved numbers unchanged. What the build added, what QA's matchups show, and the stat options waiting on Eric are in the section "Built in #31", after the unit sections.

This file records what Eric picked. The full set of options he picked from, with every candidate and its history, stays in `docs/units/roster-options.md`. Intended results are in `docs/units/counters.json`; prices come from the formula in `docs/units/costs.md`.

**Unit labels are placeholders.** Eric decided to keep the current names for now, because names will shift with the storyline update and the rebrand in issue #23 (Eric, 2026-12-04, PR #16). So units that exist today keep their keys and labels (Heavy Infantry, Warband, Archers, Skirmishers). New units carry the working names from the options doc. Every label in this file can change when #23 lands; the keys and roles should not.

## Decisions on PR #16

Each decision is recorded as Eric, 2026-12-04, PR #16 (his answers were posted as PR comments).

| # | Question | Eric's answer |
|---|---|---|
| 1 | Starting set | The recommended twelve, with decision 2's swap |
| 2 | Clans' missile troops | Clan Bowmen, the same unit as today's Archers, not Crag Slingers. The sling rule (R3) is not needed for v1 |
| 3 | Cavalry | Line cavalry in v1, not only mounted generals |
| 4 | Clan chariots | Later, after v1 |
| 5 | General's guard | The recommended weaker mounted guard |
| 6 | Rename "Warband" to "Clan Warriors" | No. Keep current names; they will shift with the storyline (#23) |
| 7 | Guard cost | Free with a general (no coin) |
| 8 | Manpower | Weighted: horsemen 3 per man, nobles 2 per man, so elite units stay scarce |
| 9 | League phalanx | "Simplest is best": Ward Shields (see below for why it is the simplest) |
| 10 | League heavy cavalry | Cornel Lances |
| 11 | Phalanx control | A toggle, like the shield wall |
| 12 | Contract fields for phalanx and cavalry weight | Add them now (Lead PR #27) |

## Build tiers

The tier is the work for the Sim, Render and Art agents, not the unit's strength. Full definitions are in `roster-options.md`.

- **T0:** a unit we already have, or a retune of one. No new rule, no new mesh.
- **T1:** new look, existing rules. New procedural mesh and a silhouette.
- **T2:** one new combat rule, plus T1 work.
- **T3:** new body type or several rules (none in the approved set).

## The v1 roster

Twelve slots, six per faction. Both factions field the same Archers and the same Skirmishers, so the twelve slots use ten unit types.

| Role | River Republic | Highland Clans |
|---|---|---|
| Heavy infantry | Heavy Infantry (`heavy`, T0) | Torcbearers (`hc_torc`, T1) |
| Light infantry | River Marines (`rr_marine`, T1) | Warband (`warband`, T0) |
| Missile | Archers (`archer`, T0) | Archers (`archer`, T0) |
| Skirmisher | Skirmishers (`skirm`, T0) | Skirmishers (`skirm`, T0) |
| Cavalry | Citizen Horse (`rr_horse`, T2) | Clan Riders (`hc_riders`, T2) |
| General's guard | Legate's Horse (`rr_legate`, T0) | Chief's Hearth Riders (`hc_hearth`, T0) |

New Sim rules for v1: only R1 (the cavalry class and its battle AI, issue #18). The guard retune also depends on the Sim fix for over-strong mounted combat (issue #12). Everything else is stats and meshes.

The two factions still differ: the Republic has armour, discipline and a light infantry flank guard; the Clans have the hardest charge, a small elite noble unit, and more riders. Sharing archers and skirmishers costs some faction flavour in those two slots. Art can still give each faction its own look for them (Art work, no Sim work).

### Counter chart (v1)

Row against column, one on one at recruited size. W = row should win, L = row should lose, E = even. The same intents are in `counters.json`.

| | Heavy Inf | Torc | Warband | Marines | Archers | Skirm | Cit Horse | Clan Riders | Legate | Hearth |
|---|---|---|---|---|---|---|---|---|---|---|
| **Heavy Infantry** | · | E | E | W | W | W | W | W | W | W |
| **Torcbearers** | E | · | E | W | W | W | W | W | W | W |
| **Warband** | E | E | · | W | W | W | W | W | W | W |
| **River Marines** | L | L | L | · | W | W | L | L | W | W |
| **Archers** | L | L | L | L | · | W | L | L | L | L |
| **Skirmishers** | L | L | L | L | L | · | L | L | L | L |
| **Citizen Horse** | L | L | L | W | W | W | · | E | W | W |
| **Clan Riders** | L | L | L | W | W | W | E | · | W | W |
| **Legate's Horse** | L | L | L | L | W | W | L | L | · | E |
| **Hearth Riders** | L | L | L | L | W | W | L | L | E | · |

Two things this chart cannot show. Skirmishers lose every one-on-one fight on purpose: they win battles by screening and wearing units down, which only a full battle shows. Cavalry "loses" to heavy infantry from the front, but its job is the flank and rear, which a one-on-one test does not stage.

### Prices (v1)

From `costs.md`. Coin once to recruit, grain each campaign turn, manpower once from the region's pool (men times the manpower rate).

| Unit | Men | Coin | Grain | Manpower rate | Manpower |
|---|---|---|---|---|---|
| Heavy Infantry | 80 | 595 | 8 | 1 | 80 |
| Torcbearers | 53 | 460 | 6 | 2 (nobles) | 106 |
| Warband | 110 | 620 | 11 | 1 | 110 |
| River Marines | 80 | 435 | 8 | 1 | 80 |
| Archers | 60 | 240 | 6 | 1 | 60 |
| Skirmishers | 40 | 180 | 4 | 1 | 40 |
| Citizen Horse | 40 | 580 | 16 | 3 (horsemen) | 120 |
| Clan Riders | 48 | 615 | 20 | 3 (horsemen) | 144 |
| Legate's Horse | 16 | 0 (free with a general) | 7 | comes with the general | 0 |
| Chief's Hearth Riders | 16 | 0 (free with a general) | 7 | comes with the general | 0 |

---

## River Republic

### Heavy Infantry (`heavy`) · T0
- **Role:** the backbone of the line. Tall oblong shield, short stabbing sword, two heavy javelins, helmet and greaves. Grinds down anything in front of it and can lock shields into a testudo against arrows. In the options doc this was "Line Swordsmen"; per decision 6 it keeps today's label and stats.
- **History:** Polybius's second-line Roman infantry: shield, sword on the right thigh, two heavy javelins, bronze helmet and greaves, breastplate or mail [1, 6.23].
- **Strengths:** armour, morale 13, testudo. Wins a long melee.
- **Weaknesses:** slow (runs 4.3 m/s), vulnerable while engaged to a flank or rear attack, dear in coin.
- **Beats:** River Marines, all missile and skirmish units, cavalry from the front, both guards. **Even with:** Torcbearers, Warband. **Loses to:** a flank attack while engaged.
- **Stats:** today's values in `src/data/units.ts`, unchanged. **Cost:** 595 coin, 8 grain, 80 manpower.
- **Build:** nothing new.
- **Decision:** Eric, 2026-12-04, PR #16 (starting set, names kept).

### River Marines (`rr_marine`) · T1
- **Role:** fast light infantry with light armour, shield and sword. Hunts missile troops and guards the flanks of the line. Fits a republic that lives on its river.
- **History:** Rome's First Punic War fleets carried 120 soldiers on each ship besides the rowers, to board and fight hand to hand [2, 1.26].
- **Strengths:** faster than the line (runs 5.0 m/s), cheap for a melee unit.
- **Weaknesses:** loses a straight fight to any heavy infantry or cavalry.
- **Beats:** Archers, Skirmishers, both guards. **Loses to:** Heavy Infantry, Torcbearers, Warband, both cavalry.
- **Proposed stats:** 80 men, atk 8, dsk 5, arm 3, shd 3, chg 4, mor 12, run 5.0 (morale 10 until #13). **Cost:** 435 coin, 8 grain, 80 manpower.
- **Build:** Render: new mesh (light armour, smaller shield). Art: silhouette and palette. No new rule.
- **Decision:** Eric, 2026-12-04, PR #16 (starting set).

### Archers (`archer`) · T0 · shared with the Clans
- **Role:** long-range fire to wear a target down before melee. Longest range, many arrows, weak in melee. In the options doc this slot was "Hired Bowmen", hired island archers.
- **History:** Cretan bowmen served as hired specialists in Greek armies; Xenophon names them on the retreat of the Ten Thousand [3, 3.3].
- **Strengths:** 150 m range, 30 arrows.
- **Weaknesses:** loses any fight that reaches it.
- **Beats:** Skirmishers (outranges them). **Loses to:** every melee unit, both cavalry, both guards.
- **Stats:** today's values, unchanged. The options doc sketched morale 9 for Hired Bowmen; that is dropped so both factions share one unit. **Cost:** 240 coin, 6 grain, 60 manpower.
- **Build:** nothing new. A faction look for each side is optional Art work.
- **Decision:** Eric, 2026-12-04, PR #16 (starting set, names kept).

### Skirmishers (`skirm`) · T0 · shared with the Clans
- **Role:** javelin throwers who screen the line, harass, and run. Fast, fragile, few javelins that hit hard. In the options doc these were "Javelin Youths" for the Republic and "Clan Javelins" for the Clans, already the same unit.
- **History:** Polybius: the youngest Roman soldiers carry a sword, javelins and a small round shield, and a plain helmet sometimes covered with a wolf skin [1, 6.22]. For the Clans, the javelin-then-sword fighting Diodorus describes among the Gauls [4, 5.29].
- **Strengths:** fastest foot unit (runs 5.4 m/s), armour-piercing javelins.
- **Weaknesses:** six javelins, then nothing.
- **Beats:** nothing one on one. **Loses to:** everything one on one; its value shows only in a full battle.
- **Stats:** today's values, unchanged. **Cost:** 180 coin, 4 grain, 40 manpower.
- **Build:** nothing new.
- **Decision:** Eric, 2026-12-04, PR #16 (starting set, names kept).

### Citizen Horse (`rr_horse`) · T2
- **Role:** medium cavalry. The richest citizens on horseback with spear, round shield and helmet. Charges flanks and rears, chases routers, kills archers and skirmishers.
- **History:** each Roman legion had 300 horsemen, who had copied Greek cavalry equipment after finding their old gear useless [1, 6.21, 6.25].
- **Strengths:** speed (runs 8.0 m/s), charge 10.
- **Weaknesses:** loses a frontal fight with formed infantry; eats 16 grain a turn; 3 manpower per rider.
- **Beats:** River Marines, Archers, Skirmishers, both guards. **Even with:** Clan Riders. **Loses to:** Heavy Infantry, Torcbearers and Warband from the front.
- **Proposed stats:** 40 men, atk 9, dsk 5, arm 4, shd 3, chg 10, mor 11, run 8.0, mounted, class `cav`. **Cost:** 580 coin, 16 grain, 120 manpower.
- **Build:** Sim: R1, the cavalry class and battle AI (#18; the `cav` class is in the contract from PR #17). Render: draw cavalry (#19); the general's horse mesh can be reused. `weight` stays unset (light).
- **Decision:** Eric, 2026-12-04, PR #16 (cavalry in v1, starting set).

### Legate's Horse (`rr_legate`) · T0
- **Role:** the general and a picked mounted escort. Inspires nearby units, rallies routers, can finish a wavering unit or hit a flank. No longer able to beat a full infantry unit alone. Replaces today's Captain and Guard for the Republic.
- **History:** Polybius on the picked allied horsemen and footmen kept close to the consul [1, 6.26].
- **Strengths:** morale 15, the inspire and rally abilities.
- **Weaknesses:** 16 men; losing the general hurts the whole army.
- **Beats:** Archers, Skirmishers. **Even with:** Chief's Hearth Riders. **Loses to:** every infantry and cavalry unit one on one.
- **Stats:** 16 men, atk 8, dsk 5, arm 6, shd 3, chg 8, mor 15, run 8.0, mounted, class `cap` (atk 10 and dsk 6 until #116, see 'Retuned in #116'). **Cost:** free with a general: 0 coin, 7 grain, no manpower.
- **Build:** retune of today's captain, built in #31. With the #12 fix it loses every one-on-one fight with infantry (0 of 20 against each). It is only even with Archers; see "Built in #31".
- **Decision:** Eric, 2026-12-04, PR #16 (weaker mounted guard; free with a general).

## Highland Clans

### Torcbearers (`hc_torc`) · T1
- **Role:** the chief's kin and nobles in iron mail and bronze helmets with long slashing swords and gold neck rings. A small, expensive unit that hits as hard as the Warband but does not melt under arrows. The Clans' heavy slot.
- **History:** Diodorus describes Gallic nobles with chain-mail shirts, crested bronze helmets and long swords on iron or bronze chains [4, 5.30]. Polybius describes the leading Gallic companies at Telamon wearing gold neck rings and armlets [5].
- **Strengths:** attack 12, defence skill 7, morale 15, armour 6. Man for man the best foot in v1.
- **Weaknesses:** only 53 men; with weighted manpower they draw 106 from the pool, about as many as a Warband.
- **Beats:** River Marines, Archers, Skirmishers, both cavalry, both guards. **Even with:** Heavy Infantry, Warband. **Loses to:** being surrounded.
- **Proposed stats:** 53 men, atk 12, dsk 7, arm 6, shd 4, chg 9, mor 15, run 4.4 (60 men and atk 14 until #78; 56 men in #78, 53 for the faction split in #13; chg 10 until #326, see 'Retuned for the charge on foot'). **Cost:** 460 coin, 6 grain, 106 manpower (nobles, rate 2).
- **Build:** Render: new mesh (mail, long sword). Art: silhouette. No new rule.
- **Decision:** Eric, 2026-12-04, PR #16 (starting set; nobles weighted 2).

### Warband (`warband`) · T0
- **Role:** the mass of the clan. About as many men as a legion since #326 (110 before), little armour, the hardest first charge in v1. If the charge breaks the enemy, the battle is won; if it stalls, they tire and break. Fills the Clans' light infantry slot. Keeps its label per decision 6, even though "Warband" is also an RTW unit name; the rebrand in #23 is where it changes.
- **History:** Diodorus on Gallic fighters with tall shields, long spears and swords, some in nothing but a belt [4, 5.30]; Tacitus on the Caledonians at Mons Graupius with long swords and small shields [6, ch. 36].
- **Strengths:** attack 14, charge 10, the fastest foot in v1 (run 5.1), shield wall.
- **Weaknesses:** armour 2; brittle under sustained missile fire and on a flank.
- **Beats:** River Marines, Archers, Skirmishers, both cavalry from the front, both guards. **Even with:** Heavy Infantry, Torcbearers.
- **Stats:** 86 men, atk 14, dsk 4, arm 2, shd 3, chg 10, mor 12, run 5.1. #78 raised morale 11 to 12 and running speed 4.8 to 5.1; #326 took men 110 to 86 and attack 12 to 14. **Cost:** 520 coin, 9 grain, 86 manpower.
- **Build:** nothing new.
- **Decision:** Eric, 2026-12-04, PR #16 (starting set; no rename).

### Archers (`archer`) · T0 · shared with the Republic
- **Role and stats:** as the Republic's Archers above. This is Eric's swap: Clan Bowmen instead of Crag Slingers.
- **History:** stronger than the options doc said. Caesar writes that Vercingetorix ordered all the archers, "of whom there was a very great number in Gaul", to be collected and sent to him, and later mixed archers in with his cavalry [7, 7.31, 7.36]. Archery was less central for Celtic peoples than for Cretans, but it was not rare.
- **Decision:** Eric, 2026-12-04, PR #16 (Clan Bowmen, not Crag Slingers; R3 not needed for v1).

### Skirmishers (`skirm`) · T0 · shared with the Republic
- As the Republic's Skirmishers above.

### Clan Riders (`hc_riders`) · T2
- **Role:** clan nobles' sons on hardy hill horses with spear, javelins and long sword. Lighter than Citizen Horse but more of them.
- **History:** Caesar's account of German horsemen [8, 1.48] and Diodorus on Gallic warriors throwing javelins before closing with swords [4, 5.29]. Gallic and German horsemen were good enough that Caesar hired them.
- **Strengths:** speed (runs 8.5 m/s), 48 riders.
- **Weaknesses:** light armour; eats 20 grain a turn, the most in v1; 144 manpower, the most in v1.
- **Beats:** River Marines, Archers, Skirmishers, both guards. **Even with:** Citizen Horse. **Loses to:** Heavy Infantry, Torcbearers and Warband from the front.
- **Proposed stats:** 48 men, atk 8, dsk 4, arm 2, shd 3, chg 8, mor 10, run 8.5, mounted, class `cav`. **Cost:** 615 coin, 20 grain, 144 manpower.
- **Build:** R1, as Citizen Horse. Javelins are not in v1 (they would need R6, mounted throwing).
- **Decision:** Eric, 2026-12-04, PR #16 (cavalry in v1, starting set).

### Chief's Hearth Riders (`hc_hearth`) · T0
- **Role:** the chief and his sworn household on horseback. Same job as Legate's Horse with a harder charge and less armour. Replaces today's Captain and Guard for the Clans.
- **History:** Tacitus: a chief is surrounded by picked young followers who fight for him, and coming home alive after the chief has fallen is a lifelong disgrace [9, ch. 13-14].
- **Strengths:** charge 10, morale 15, inspire and rally.
- **Weaknesses:** 16 men, armour 5.
- **Beats:** Archers, Skirmishers. **Even with:** Legate's Horse. **Loses to:** every infantry and cavalry unit one on one.
- **Stats:** 16 men, atk 9, dsk 4, arm 6, shd 3, chg 10, mor 15, run 8.5, mounted, class `cap` (atk 11, dsk 5, arm 5 until #116, see 'Retuned in #116'). **Cost:** free with a general: 0 coin, 7 grain, no manpower.
- **Build:** retune of today's captain, built in #31. Loses every one-on-one fight with infantry, as intended, but also loses to Archers (issue #40); options are under "Built in #31". The optional "guard refuses to rout if the chief falls" rule is not in v1.
- **Decision:** Eric, 2026-12-04, PR #16 (weaker mounted guard; free with a general).

---

## Built in #31

All ten v1 units are in `src/data/units.ts` with the approved combat stats (men, attack, defence skill, armour, shield, charge, morale, running speed) and the prices above as each unit's `cost`. No approved number was changed. The fixes below are proposals for Eric.

### What the build had to fill in

The roster sets combat stats; the sim also needs shape fields. They follow today's units, so nothing new is asked of the rules:

| Unit | files | spacing (file / rank, m) | walk (m/s) | body radius / reach (m) | val |
|---|---|---|---|---|---|
| River Marines | 20 (4 deep) | 1.15 / 1.35, as Heavy Infantry | 2.3, as Warband | 0.4 / 1.15 | 0.83 |
| Torcbearers | 15 (4 deep) | 1.15 / 1.35 | 2.1, as Heavy Infantry | 0.4 / 1.15 | 1.52 (1.44 since #78) |
| Citizen Horse | 10 (4 deep) | 2.4 / 3.2, as the general's guard and the Sim's test cavalry | 3.0 | 0.95 / 1.9 | 1.76 |
| Clan Riders | 12 (4 deep) | 2.4 / 3.2 | 3.0 | 0.95 / 1.9 | 1.50 |
| Legate's Horse | 8 | 2.4 / 3.2 | 3.0 | 0.95 / 1.9 | 2.22 (2.05 since #116) |
| Chief's Hearth Riders | 8 | 2.4 / 3.2 | 3.0 | 0.95 / 1.9 | 2.26 (2.14 since #116) |

`val` (battle value per man, used for army strength in morale) comes from the cost formula; see `costs.md`. No new unit has a special formation: none was approved.

**Captain and Guard is retired** from both armies but stays in `TYPES`, because the Sim agent's tests in `tests/sim/` stage fights with it. It goes once those tests use the new guards.

**Default battle.** Each faction fields all six of its slots:

| | River Republic | Highland Clans |
|---|---|---|
| Line | 3 Heavy Infantry | 3 Warband |
| Wing | River Marines (left) | Torcbearers (on the Republic's right) |
| Other wing | Citizen Horse (right) | Clan Riders (on the Republic's left) |
| Missile and screen | 2 Archers, 2 Skirmishers | 2 Archers, 2 Skirmishers |
| General | Legate's Horse | Chief's Hearth Riders |
| Men | 576 | 654 |
| Coin, grain, manpower | 3,620, 75, 640 | 3,795, 86, 794 |

### What QA's numbers show

Balance (100 AI-vs-AI battles): before the build the Republic won 76% and the Clans 24%; with the v1 armies, 46% and 52% (2 unfinished), which is even within the ±10 margin.

Matchups (20 battles per cell, `reports/matchups/after-31.md`): 8 cells miss an intent by more than the margin of error, in five pairs. Several were checked again with more battles in a scratch run (same procedure as QA, nothing in `src/` changed); those counts are marked.

| Pair | Intent | Result | Why |
|---|---|---|---|
| Chief's Hearth Riders vs Archers (issue #40) | guard wins | guard wins 7 of 80 | Archers in melee hit a defence of 13 almost twice as often as Legate's 15 |
| Legate's Horse vs Archers | guard wins | 39 of 80, even (close, not flagged) | Same cause, smaller gap |
| River Marines vs both line cavalry | cavalry wins | Marines win 20 of 20 both ways | The cavalry AI pulls out of a fight with any steady formed foot and loses riders on every re-charge. No stat change fixes it: Marines at 60 men, or defence skill 3, still win 18 to 20 of 20 |
| Clan Riders vs Legate's Horse | riders win | riders win 4-16 and 6-14 | Line cavalry bogs down in a long melee (rule from #18); the guard does not |
| Clan Riders vs Citizen Horse | even | Clan Riders win 12 of 40 (close, not flagged) | Weaker per man than Citizen Horse |
| Heavy Infantry vs Torcbearers | even | Torcbearers win 81 of 120 | Slightly strong |

### Options for Eric

**Guards against archers (#40).**

| Option | Change | Guard beats archers (of 80) | Side effect |
|---|---|---|---|
| A. Keep | none; record that a lone guard does not beat a full archer unit | Hearth 7, Legate 39 | none |
| B. Hearth gets Legate's defence | Hearth defence skill 5 to 6, armour 5 to 6 | Hearth 48, Legate 39 | Hearth Riders become even with Citizen Horse (20 of 40) and beat Clan Riders 34 of 40 |
| C. Both guards to defence 16 | Legate armour 6 to 7; Hearth defence skill 5 to 7, armour 5 to 6 | Hearth 63, Legate 65 | Both guards beat both line cavalry units, 29 to 37 of 40 |

Defence 16 (defence skill + armour + shield) is a sharp threshold: every guard tried at 16 beat archers 80 to 90% of the time, and every one at 15 or below won 60% or less. Option C also needs either a change of intent (guards beat line cavalry) or a Sim look at cavalry bogging down against riders. The guard's line-cavalry charge rules (the open Sim question in `docs/sim-spec.md`) were tried on a scratch copy of the sim and did not change the archer result. A tougher captain did not either.

**The captain's toughness (Eric on #39).** The general is one rider with 4 hit points; each guard has 1. Twenty full default battles per setting:

| Captain hit points | Generals killed (of 40) | When | Guards still alive when he fell (of 16) |
|---|---|---|---|
| 4 (today) | 9 | about 4 to 5 minutes in | 2.6 to 6.3 on average |
| 6 | 4 | about 5 to 8 minutes in | 2 to 4 |
| 8 | 1 | 8.7 minutes in | 2 |

In one-on-one matchups (both guards against archers, at 4 and 8 hit points) his hit points changed the win counts by one battle at most. My reading: 4 is enough. He already outlives most of his guard, and he still falls in about one battle in five, so losing him remains a real risk. Hit points are set inside the sim, not in `src/data/`, so a tougher captain would need a contract field from the Lead and a Sim change.

**River Marines against cavalry.** Either (a) change the intent: Marines, like all formed foot, beat cavalry head-on, and cavalry beats them only on the flank, which suits a flank guard; or (b) ask Sim for a rule that lets line cavalry ride over light infantry as it rides over missile troops. That needs a way to mark light infantry: a contract field from the Lead, or a rule keyed on armour.

**Clan Riders.** Attack 8 to 9 and armour 2 to 3, coin 615 to 645 by the formula. Results: even with Citizen Horse (21 of 40), even with Legate's Horse (22 of 40, intent is a win), beats Hearth Riders 35 of 40.

**Torcbearers.** Attack 14 to 13, coin 540 to 530 by the formula. Results: beats Heavy Infantry 66 of 120 (55%, even), and even with Warband (19 of 40). Attack 12 overshoots: they lose to Warband 32 of 40.

### Render

Nothing crashes, and every unit draws (headless check at 844 x 390 and 1440 x 900, no page errors). Citizen Horse and Clan Riders use Art's silhouettes. River Marines and Torcbearers draw as a copy of the Heavy Infantry or Warband figure, depending on their side, and both guards draw as today's captain figure. Their own meshes are issue #32. On the phone the card row now holds ten cards and scrolls sideways.

---

## Retuned in #116 (balancing chunk 1, cavalry)

**The problem.** With the slower melee pace from #132, QA's matrix had both generals' guards (16 riders) beating both line cavalry units (40 and 48 riders), against the chart: Legate's Horse beat Citizen Horse 15-5 and Clan Riders 17-3. The cause is a rule, not a price. Line cavalry bogs down after 4 seconds of melee and loses up to 4 attack and 3 defence (issue #18), and against other riders the cavalry AI only pulls out when it is the weaker side by `val`, so line cavalry stays in a long melee with a guard. The guard has class `cap`, which does not bog down. A bogged Citizen Horse rider hit a Legate's Horse rider about 15% of the time per strike and was hit back about 54% of the time.

**The change.** Eric decided on PR #16 that the guard should be the weaker mounted unit, so the guards give ground, not the line cavalry. Attack is the main lever because it matters against riders and hardly at all against archers. Defence skill goes down by one only, because the archers' melee attack of 3 sits at the bottom of the hit chance curve, where each point of guard defence counts for a lot (the defence 16 threshold above). Hearth Riders get one point of armour back so their defence (13) and their protection from arrows do not fall. Attack 7 for Legate's Horse was also tried; it gave line cavalry clearer wins, but the guard then no longer shortened a fight by charging the rear of a locked infantry unit (the Sim test in `tests/sim/mounted-combat.test.ts`, the guard's flank job in its role), so attack stays at 8.

| Unit | Before | After | `val` (costs.md formula) | Formula coin (reference only; the guard is free) |
|---|---|---|---|---|
| Legate's Horse | atk 10, dsk 6, arm 6 | atk 8, dsk 5, arm 6 | 2.22 to 2.05 | 290 to 280 |
| Chief's Hearth Riders | atk 11, dsk 5, arm 5 | atk 9, dsk 4, arm 6 | 2.26 to 2.14 | 290 to 285 |

Line cavalry and River Marines are unchanged, so every cell between them and the infantry is unchanged too.

**Results** (20 battles a cell, recruited size, `--only` run of the ten v1 units; `reports/matchups/before-116.md` and `after-116.md` were generated locally and not committed). The matchup tool runs each pair twice, once from each side, and the two cells often differ by more than the stats explain, so the pooled count over both runs (40 battles) is the better guide.

| Pair | Intent | Before (row / mirror) | After (row / mirror) | Pooled line cavalry wins, before to after |
|---|---|---|---|---|
| Legate's Horse vs Citizen Horse | horse wins | Legate 75% ⚠ / Horse 45% | Legate 50% / Horse 90% | 14 to 28 of 40 |
| Legate's Horse vs Clan Riders | riders win | Legate 85% ⚠ / Riders 20% ⚠ | Legate 35% / Riders 55% | 7 to 24 of 40 |
| Hearth Riders vs Citizen Horse | horse wins | Hearth 20% / Horse 50% | Hearth 15% / Horse 75% | 25 to 32 of 40 |
| Hearth Riders vs Clan Riders | riders win | Hearth 45% / Riders 50% | Hearth 35% / Riders 65% | 21 to 26 of 40 |
| Legate's Horse vs Hearth Riders | even | 45% / 55% | 50% / 55% | |
| Legate's Horse vs Archers | guard wins | 95% / Archers 10% | 85% / Archers 15% | |
| Hearth Riders vs Archers | guard wins | 75% / Archers 50% | 80% / Archers 45% | |
| Citizen Horse vs River Marines | horse wins | 80% / Marines 25% | unchanged | |
| Clan Riders vs River Marines | riders win | 60% / Marines 40% | unchanged | |

No cavalry cell is flagged after the change. Two are still close: Legate's Horse against Citizen Horse from the Legate's side (50%) and Clan Riders against Legate's Horse (55%). Heavy Infantry, Warband and Torcbearers beat both line cavalry units exactly as before (85 to 100%), and the Skirmisher cells do not move.

**Options for Eric** (pick one, or keep the recommended change):

- **Recommended:** the guard change above. Cost: Legate's Horse wins a little less often against archers (95% to 85%, still inside the intent); Hearth Riders do slightly better against them.
- **Also Clan Riders attack 8 to 9, armour 2 to 3** (coin 615 to 645 by the formula). Tested in #31 before the pace rules: even with Citizen Horse and a stronger line against both guards. Not re-measured here; it would firm up the two close cells above, and it also touches the infantry and Marines cells, so it needs its own run.
- **Change the chart instead:** guards even with line cavalry, keeping the old guard numbers. Or ask Sim for a rule change (guards bog down too, or line cavalry pulls out of a long melee with riders) and keep the old guard numbers. Either keeps the guards' archer results as they were.

## Retuned in #78 (balancing chunk 2, infantry)

**The problem.** On main after #138, QA's matrix had the Torcbearers beating Heavy Infantry 15-1-4 and the Warband 18-2-0, both intended even, and Heavy Infantry beating the Warband 14-5-1, also intended even. Under the morale rules of #4 a unit breaks at about half losses, so the side that wins the exchange of blows early wins the fight. Per strike, a Torcbearer killed a legionary with a 43% chance (attack 14 against defence 16) and was killed with 26% (attack 10 against defence 17); against a warrior it was 68% against 33%.

**The change.** The Torcbearers stay the elite noble foot: they keep the best defence skill, armour and morale in v1, and become fewer and a little less deadly. The Warband stays the big wild-charge mass: it gets faster on its feet and holds a little longer before it breaks. Heavy Infantry, River Marines, cavalry, guards, archers and skirmishers are unchanged.

| Unit | Before | After | `val` (costs.md formula) | Coin, grain, manpower |
|---|---|---|---|---|
| Torcbearers | 60 men, atk 14 | 56 men, atk 12 | 1.52 to 1.44 | 540, 6, 120 to 490, 6, 112 |
| Warband | mor 11, run 4.8 | mor 12, run 5.1 | 1.0 to 1.06 | 600, 11, 110 to 620, 11, 110 |

**Results** (20 battles a cell, recruited size, `--only=heavy,warband,hc_torc,rr_marine,rr_horse,hc_riders`, plus a guard check with `--only=heavy,warband,hc_torc,rr_legate,hc_hearth`; the reports were generated locally and not committed). Wins-losses-draws for the row unit; pooled is the row unit's wins over both runs of the pair (40 battles).

| Pair | Intent | Before (row / mirror) | After (row / mirror) | Pooled, before to after |
|---|---|---|---|---|
| Torcbearers vs Heavy Infantry | even | 15-1-4 ⚠ / 2-17-1 ⚠ | 9-7-4 / 7-8-5 | Torcbearers 32 to 17, Heavy 3 to 14 |
| Torcbearers vs Warband | even | 18-2-0 ⚠ / 1-17-2 ⚠ | 14-5-1 / 11-9-0 | Torcbearers 35 to 23, Warband 3 to 16 |
| Heavy Infantry vs Warband | even | 14-5-1 / 3-15-2 ⚠ | 12-8-0 / 5-15-0 ⚠ | Heavy 29 to 27, Warband 8 to 13 |
| Torcbearers vs Citizen Horse | win | 75% / horse 0% | 85% / horse 35% | Torcbearers 34 to 30 |
| Torcbearers vs Clan Riders | win | 85% / riders 0% | 85% / riders 25% | Torcbearers 37 to 32 |
| Warband vs Citizen Horse / Clan Riders | win | 95% / 100% | 100% / 100% | |
| Heavy Infantry vs Citizen Horse / Clan Riders | win | 85% / 100% | unchanged | |
| Heavy, Warband, Torcbearers vs both guards | win | | 100% every cell, both directions | |
| River Marines vs Heavy, Torcbearers, Warband | lose | 0% / 0% / 0% | 0% / 0% / 0% | |

Five flagged cells before, one after: Warband against Heavy Infantry from the Warband's side (5-15). Its mirror is close but not flagged (Heavy 12-8).

**Why these levers.** Attack is what made the Torcbearers win every exchange, and cutting the men keeps each Torcbearer as good as before while making the unit smaller, which is the role. Attack 12 with 60 men (round 1) still beat the Warband 35 of 40. Warband charge 10 to 12 (round 1) changed nothing against Heavy Infantry, because in that pairing the charge rarely lands. Morale is what decides who breaks first under the #4 rules; morale 13 (round 2) and 12 (round 3) gave the same results within noise, so the smaller step was kept to give the Clans less in the full battle, where they already win 58%.

**The running speed.** Round 3 (Torcbearers 55 men, Warband run 4.8) failed two Sim tests in `tests/sim/succession.test.ts` that depend on one seed of the default battle: in seed 15 the Legate must fall, and in seed 4 a general must fall and hand over his banner before 130 s. Almost any stronger Warband removed the seed 4 handover: of about 125 nearby number sets tried with a headless probe of just those two battles, 2 kept it and 1 of those also passed seed 15. Torcbearers 56 men and Warband run 5.1 pass both and fit the Warband's role, so they were kept, and the final matrix above was run on those numbers.

## Faction split (chunk 3, #13)

**The problem.** With the #78 numbers CI's 100 AI battles gave River Republic 38% and Highland Clans 62% (main was 42/58; target 45 to 55). Headless runs of the default battle (12 seeds) showed the Republic's wings breaking first: River Marines in 11 of 12 battles (left wing, against Clan Riders and the Bear Warband), Citizen Horse in 11 of 12 (it starts in front of the Torcbearers), the Legate in 9 of 12, while the Torcbearers broke in 4 of 12. By the costs.md formula the Clans' default army was about 15% bigger in fighting value (1026 against 884).

**The change.** River Marines morale 10 to 12 (`val` 0.83 to 0.90, coin 415 to 435): citizen marines who hold their part of the line a little longer. Torcbearers 56 to 53 men (coin 490 to 465, manpower 112 to 106): a smaller noble company, keeping their per-man stats. Fighting value of the default armies is now 892 against 1019.

**Results.** `npm run qa:balance -- <label> 40` (seeds 1 to 40, ±15): River Republic 15 of 40 on the #78 numbers, 17 with Marines morale 12 alone, 24 with Torcbearers at 50 men, **19 of 40 (48%) with Torcbearers at 53**, with units broken at the end 6.6 against 6.8 (7.6 against 5.4 in CI before). Matchups (`--only` with every unit whose cells change, 20 battles per cell): no new flagged cell; Warband vs Heavy Infantry stays flagged in Heavy's favour (5-15). Two cells moved toward even but stay unflagged: Clan Riders vs River Marines (riders 6-14 from the riders' side, pooled 21 to 19 for the riders) and Citizen Horse vs Torcbearers (pooled 22 to 16 for the Torcbearers).

**Tried and not taken.** Deployment only (Marines next to Legion I, Citizen Horse wider or on the left wing): no gain in 20-seed screens. Citizen Horse morale 13: Republic 50% locally, but Citizen Horse then beat Clan Riders 17-2, flagging an intended even cell. A fourth Legion in place of the Marines (with Citizen Horse moved wide): 55% locally, but removing the Marines from the default army is a roster decision for Eric.

## Tallas

The army Eric picked on Dec 22 is "Hammer and Anvil" (#256): the phalanx pins the enemy and the heavy horse hits his side. Eight types: Ward Shields, Hinge Guards, Hide Shields, Archers, Skirmishers, Cornel Lances, Dust Riders and White Manes. Archers and Skirmishers are the shared units. Horse archers come later, as a ninth. The options he chose from, with numbered sources, are in `roster-options-talassa-almadena.md`; "[T3]" below means source 3 in that file.

Its two best units need bronze, and bronze needs tin, which comes only from Almadena (Eric, Dec 22).

Its starting list is `FACTION_LISTS.basin` in `src/data/units.ts` (proposed in #326). All eight types are in it, so the campaign, which recruits from the starting list, can recruit them all.

### Ward Shields (`cl_ward`) · T2 · phalanx
- **Role:** citizen hoplites (Greek citizen spearmen with big round shields) in a deep block, shields overlapping, spears forward. The strongest front in the game: cannot be pushed back head-on. Slow to wheel, and breaks quickly if flanked.
- **History:** Thucydides on why every hoplite army drifts right: each man tucks his unshielded side behind the shield of the man on his right [10, 5.71]. The drift is flavour for Render and AI, not a rule.
- **Strengths:** about +4 defence against attacks from the front; frontal charges get no charge bonus or knock-back.
- **Weaknesses:** turns at about 0.4 times normal and walks at about 0.7 times in phalanx; double flank shock to morale from the side or rear.
- **Beats:** Torcbearers, Warband, River Marines, Archers and Skirmishers (once they run dry), light cavalry and Cornel Lances from the front, both guards. **Even with:** Heavy Infantry. **Loses to:** anything on its flank while its front is engaged, which a one-on-one test does not show.
- **Stats (proposed in #326):** 92 men, atk 8, dsk 5, arm 4, shd 5, chg 3, mor 12, run 4.0, 24 files (nearly 4 deep), `special: 'phalanx'`. Approved at 96 men, attack 8, armour 6 and eight deep; see 'Tuned in #326'. **Cost:** 600 coin, 10 grain, 92 manpower (rate 1; citizens, not nobles), and 10 bronze.
- **Why this is the simplest phalanx option** (Eric's "simplest is best"): Ward Shields need R10 and nothing else. Long Pikes need R10 plus a second change letting ranks 2 to 5 strike past the front rank, and a 6 m pike mesh. Sworn Pairs need R10 plus an optional morale floor to play as described, and as a small elite unit they would leave the league without a mass line. Ward Shields are the plain version of the formation that the league's line needs anyway.
- **Phalanx control:** a toggle, like the shield wall. The player drops it to move faster and raises it to hold (Eric, 2026-12-04, PR #16). The sim's formation toggle already sets the formation from `special`, so no new order is needed.
- **Build:** Sim: R10 (#276) and an AI that raises the phalanx (#277), both done. Art: the Tallas hero at battle weight (#284).
- **Decision:** Eric, 2026-12-04, PR #16 (phalanx: simplest option; toggle). Moved to Tallas, needs bronze: Eric, 2026-12-22, #256.

### Cornel Lances (`cl_lance`) · T2 · heavy cavalry
- **Role:** shock cavalry with long cornel-wood lances and no shields. The hardest charge in the game: the hammer that smashes a flank while the phalanx holds the front. Weak if caught standing in a melee.
- **History:** Arrian on the cavalry fight at the Granicus in 334 BC, where the Macedonian horsemen's cornel-wood spears beat Persian javelins in a crowded melee [11, 1.15].
- **Strengths:** charge 12, the hardest in the game; beats light cavalry head-on.
- **Weaknesses:** no shield; loses to formed infantry from the front and to a phalanx front; 3 manpower per rider.
- **Beats:** Citizen Horse, Clan Riders, River Marines, Archers, Skirmishers, both guards. **Loses to:** Heavy Infantry, Torcbearers, Warband and Ward Shields from the front.
- **Stats:** 36 men, atk 11, dsk 5, arm 5, shd 0, chg 12, mor 13, run 8.5, mounted, class `cav`, `weight: 'heavy'`. Approved at 40 men and charge 15; see 'Built in #256'. **Cost:** 555 coin, 15 grain, 108 manpower (horsemen, rate 3), and 8 bronze.
- **Build:** the head-on part of R11 is in the game; the rest (#278) is optional. Art: a lancer with no shield (#284).
- **Decision:** Eric, 2026-12-04, PR #16 (heavy cavalry: Cornel Lances). Moved to Tallas, needs bronze: Eric, 2026-12-22, #256.

### Hinge Guards (`ta_hinge`) · T1
- **Role:** light, drilled foot who stand between the phalanx and the horse and guard the phalanx's side.
- **History:** the Macedonian foot who linked the phalanx and the cavalry [T3].
- **Beats:** River Marines, Clan Riders, Hide Shields, Dust Riders, Quarry Swords, all missile troops, the guards.
- **Loses to:** Heavy Infantry, Warband, Torcbearers, Sun Axes, Palm Shields, heavy horse.
- **Stats:** 75 men (proposed in #326; 80 before), atk 9, dsk 6, arm 3, shd 4, chg 5, mor 12, run 4.9.
- **Cost:** 460 coin, 8 grain, 75 manpower. No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### Hide Shields (`ta_levy`) · T1
- **Role:** levy spearmen, many and cheap. What Tallas has left when the tin road is cut.
- **History:** a design choice, not a specific source: farmers and herders with rawhide shields.
- **Beats:** missile troops, Clan Riders, Dust Riders, the guards.
- **Loses to:** all heavy foot, Sun Axes, Palm Shields, Quarry Swords, heavy horse.
- **Stats:** 95 men and no shield wall (both proposed in #326; 100 men and a shield wall before), atk 8, dsk 4, arm 1, shd 4, chg 3, mor 10, run 4.6.
- **Cost:** 425 coin, 10 grain, 95 manpower. No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### Dust Riders (`ta_dust`) · T1
- **Role:** the fastest horse in the game. Screens, hunts archers, chases routers.
- **History:** the light horsemen who made up most of a Mongol army [T4].
- **Beats:** missile troops, the guards.
- **Loses to:** all foot, every other line horse.
- **Stats:** 33 men (proposed in #326; 40 before), atk 8, dsk 4, arm 1, shd 3, chg 8, mor 10, run 9.0, mounted, class `cav`, light.
- **Cost:** 425 coin, 14 grain, 99 manpower (horsemen, rate 3). No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### White Manes (`ta_manes`) · T1
- **Role:** the general and his picked riders. Same job as Legate's Horse.
- **History:** a commander's own mounted household, as for the other guards.
- **Beats:** missile troops.
- **Loses to:** all foot and all line horse. Even with the other guards.
- **Stats:** 16 men, atk 9, dsk 5, arm 6, shd 2, chg 11, mor 15, run 8.5, mounted, class `cap`.
- **Cost:** free with a general: 0 coin, 7 grain, no manpower. No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

## Almadena

The army Eric picked on Dec 22 is "The Forge" (#256): few men, slow, in the best armor in the West. Seven types: Sun Axes, Palm Shields, Quarry Swords, Shade Bows, Skirmishers, Kiln Riders and Noon Guard. Skirmishers are the shared unit. Its starting list is `FACTION_LISTS.southland` in `src/data/units.ts`.

Only the Kiln Riders need bronze (Eric, Dec 22), so a cut road hurts both sides.

### Sun Axes (`al_axe`) · T1
- **Role:** armored foot with long axes. The heaviest armor on foot and the slowest feet in the game.
- **History:** Persian foot in iron scales [T8].
- **Beats:** River Marines, Hinge Guards, Hide Shields, Quarry Swords, missile troops, light horse, the guards. Even with Palm Shields, Heavy Infantry, Warband and Torcbearers.
- **Loses to:** being surrounded, and anything that will not stand and fight.
- **Stats:** 50 men, atk 11, dsk 6, arm 9, shd 4, chg 5, mor 14, run 3.9.
- **Cost:** 455 coin, 5 grain, 100 manpower (picked men, rate 2). Iron, no bronze.
- **Build:** Art: the Almadena hero at battle weight, an axe and its swing (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### Palm Shields (`al_palm`) · T1
- **Role:** spearmen with tall shields. Steady, hard to kill, and slow to kill others. They hold the side the enemy's horse comes from.
- **History:** the Persian shield fence at Plataea [T9].
- **Beats:** River Marines, Clan Riders, Dust Riders, Hinge Guards, Hide Shields, Quarry Swords, missile troops, the guards.
- **Loses to:** Heavy Infantry, Warband, Torcbearers.
- **Stats:** 75 men (proposed in #326; 80 before), atk 7, dsk 6, arm 5, shd 6, chg 2, mor 12, run 4.1, shield wall (the computer raises it against horse, #277).
- **Cost:** 530 coin, 8 grain, 75 manpower. No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### Quarry Swords (`al_quarry`) · T1
- **Role:** fast swordsmen with a small shield and a hard charge. The only quick foot Almadena has.
- **History:** the Celtiberians of Spain, who made swords from iron they had buried to rust away its weak part [T10].
- **Beats:** River Marines, Clan Riders, Hide Shields, Dust Riders, missile troops, the guards.
- **Loses to:** all heavy foot, Palm Shields, Hinge Guards, heavy horse.
- **Stats:** 72 men, atk 10, dsk 6, arm 3, shd 2, chg 8, mor 12, run 5.0.
- **Cost:** 410 coin, 8 grain, 72 manpower. Iron, no bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### Shade Bows (`al_shade`) · T1
- **Role:** more archers than anyone else fields in a unit, in light armor. They shoot like the shared Archers and last longer under return fire.
- **History:** the Persian arrows that were to hide the sun at Thermopylae [T11].
- **Beats:** Archers, Skirmishers.
- **Loses to:** everything that reaches them.
- **Stats:** 66 men (proposed in #326; 72 before), atk 3, dsk 2, arm 3, shd 0, chg 1, mor 9, run 4.2; arrow 6, 150 m, 30 arrows.
- **Cost:** 315 coin, 7 grain, 66 manpower. No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

### Kiln Riders (`al_kiln`) · T2
- **Role:** armored riders on armored horses. Slow for horse, and very few.
- **History:** Parthian lancers on horses covered in bronze and steel plates [T12]; one theory is that soldiers nicknamed such riders "oven-bearers" [T13].
- **Beats:** River Marines, Clan Riders, Dust Riders, light foot, missile troops, the guards.
- **Loses to:** Heavy Infantry, Warband, Cornel Lances.
- **Stats:** 25 men, atk 9, dsk 6 (proposed in #326; 5 before), arm 11, shd 0, chg 9, mor 14, run 6.8, mounted, class `cav`, `weight: 'heavy'`.
- **Cost:** 525 coin, 10 grain, 75 manpower (horsemen, rate 3), and 10 bronze.
- **Build:** Art: armor for the horse (#284). The rest of R11 (#278) is optional.
- **Decision:** Eric, 2026-12-22, #256.

### Noon Guard (`al_noon`) · T1
- **Role:** the general and his household riders. Same job as Legate's Horse, better armored and slower.
- **History:** a commander's own mounted household, as for the other guards.
- **Beats:** missile troops.
- **Loses to:** all heavy foot and line horse. Even with the other guards.
- **Stats:** 16 men, atk 8, dsk 5, arm 8, shd 2, chg 8, mor 15, run 7.4, mounted, class `cap`.
- **Cost:** free with a general: 0 coin, 7 grain, no manpower. No bronze.
- **Build:** Art (#284). No new rule.
- **Decision:** Eric, 2026-12-22, #256.

## Built in #256

This section is the record from Dec 23. The numbers and results of today are in "Tuned in #326" below.

Eleven of the twelve new units went into `src/data/units.ts`. Ward Shields and Tallas's army list waited for the phalanx rule (#276) and for an AI that raises it (#277). The sandbox's default battle (`ARMIES`) is unchanged.

### Balance

Both sides AI, sides swapped every other battle, 95% margins. Aim: 45 to 55% between any two armies.

| Pairing | Battles | Result | Margin | In range? |
|---|---|---|---|---|
| Almadena against Aquilar | 120 | Almadena 62% | ±9 | No, too strong |
| Almadena against Morivik | 120 | Almadena 46% | ±9 | Yes |
| Tallas against Almadena (provisional) | 90 | Tallas 54% | ±10 | Yes |
| Tallas against Aquilar (provisional) | 100 | Tallas 55% | ±10 | Yes, at the edge |
| Tallas against Morivik (provisional) | 100 | Tallas 59% | ±10 | No, a little strong |

- **Almadena against Aquilar and Morivik ran on the game's real rules.** The first 60 battles helped choose the numbers and gave 55% and 52%. Sixty fresh ones gave 70% and 40%. The table pools both, so the true gap may be a little wider than it shows.
- **Every Tallas figure is provisional.** They ran in a scratch copy with a rough phalanx rule, and against Aquilar and Morivik with 110 Hide Shields and White Manes at defence skill 4 (now 100 and 5). All of them are measured again when #276 and #277 are merged.
- **What was tried for the Aquilar gap:** more or fewer Sun Axes, weaker Kiln Riders, more archers, and three orders of the line. Switching off the rule that makes a weak side charge at once (#266) changed nothing on an earlier version of the list. Cutting Almadena further would push it out of range against Morivik.

**Almadena's list:** Noon Guard, 2 Skirmishers, Palm Shields, Sun Axes, Palm Shields, Quarry Swords, Kiln Riders, 2 Shade Bows. 547 men, 3,555 coin, 70 grain, 631 manpower. The order from left to right matters: Palm Shields face the side the enemy's horse comes from.

**What changed from the options Eric read.** The list tested there had two Sun Axes and one Palm Shields. It is now the other way round. Sun Axes went from 60 men to 50 and are now about even with a Legion instead of beating it. Kiln Riders went from 32 to 25 and now lose to a Legion head-on. Shade Bows went from 60 to 72 and lost their hand-to-hand skill, because they were beating generals' guards.

### Counter chart (new units)

Row against column, one on one. W, L and E are what is intended. The two new guards follow the older guards: they beat missile troops, lose to line units and are even with each other. The full list is in `counters.json`.

| | Heavy Inf | Torc | Warband | Marines | Cit Horse | Clan Riders | Ward | Hinge | Hide | Lances | Dust | Axes | Palm | Quarry | Kiln |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Ward Shields** | E | W | W | W | W | W | · | W | W | W | W | E | W | W | W |
| **Cornel Lances** | L | L | L | W | W | W | L | W | W | · | W | E | E | W | W |
| **Hinge Guards** | L | L | L | W | E | W | L | · | W | L | W | L | L | W | L |
| **Hide Shields** | L | L | L | E | E | W | L | L | · | L | W | L | L | L | L |
| **Dust Riders** | L | L | L | L | L | L | L | L | L | L | · | L | L | L | L |
| **Sun Axes** | E | E | E | W | W | W | E | W | W | E | W | · | E | W | E |
| **Palm Shields** | L | L | L | W | E | W | L | W | W | E | W | E | · | W | E |
| **Quarry Swords** | L | L | L | W | E | W | L | L | W | L | W | L | L | · | L |
| **Kiln Riders** | L | E | L | W | E | W | L | W | W | L | W | E | E | W | · |

### Where a duel misses the chart

20 battles a pair, sides swapped. Only misses beyond the margin of error are listed.

| Pair | Intended | Result | Reading |
|---|---|---|---|
| Sun Axes vs Cornel Lances | even | Axes win 4 of 20 | Fifty men are few against 36 lancers. Open |
| Palm Shields vs Kiln Riders | even | Palm wins 4 of 20 | Spearmen should do better. The AI does not raise their wall (#277). Look again after that |
| Shade Bows vs White Manes | archers lose | archers win 15 of 20 | 72 archers against 16 riders. The older guards have the same trouble with Archers (#40) |

Cornel Lances lose to Torcbearers 11 of 20 and Ward Shields lose to a Legion 12 of 20. Both fit the approved chart within the margin, which is what the Lead asked for.

**Corrected on Dec 23 (Eric, PR #289).** Three pairs were marked even in the chart approved on Dec 4, before the units existed. Eric changed them to match how the units fight:

| Pair | Was | Now | Result |
|---|---|---|---|
| Cornel Lances vs Warband | even | Lances lose | Lances won 1 of 20 |
| Cornel Lances vs Ward Shields | even | Lances lose | Lances won 0 of 20 |
| Ward Shields vs Citizen Horse and Clan Riders | even | Ward Shields win | 20 and 19 of 20 |

The Ward Shields results come from the scratch phalanx rule and are measured again after #276 and #277.

## Tuned in #326 (proposal)

**Everything in this section waits for Eric.** It adds Ward Shields and Tallas's own army, and it changes six units of Tallas and Almadena so that the four armies are even now that the phalanx, the shield wall and heavy flank charges work (#276, #277, #278). Aquilar, Morivik, the shared units and the default battle are not touched: the default battle ends the same in seeds 1 to 6.

### What changes

| Unit | Number | Old | New | Why |
|---|---|---|---|---|
| Ward Shields | attack, armour, men | 9, 6, 96 (provisional) | 8, 4, 92 | At 9 and 6 it beat a Legion 40 of 40 and Sun Axes 37 of 40, where the chart says even. Attack 8 is the number Eric approved on Dec 4. The phalanx rule itself gives 4 points of defence, so the armour comes down |
| Hinge Guards | men | 80 | 75 | Kiln Riders and Cornel Lances should beat them, and there are two in the list |
| Hide Shields | shield wall, men | yes, 100 | no, 95 | With the wall, farmers beat Cornel Lances, Kiln Riders and Citizen Horse 40 of 40. The chart says they lose, lose and are even |
| Dust Riders | men | 40 | 33 | Tallas won too often, most of all against Morivik |
| Palm Shields | men | 80 | 75 | Almadena won 63% against Morivik, and Palm Shields did most of its killing there |
| Shade Bows | men | 72 | 66 | Almadena won too often against Morivik, and the bows beat generals' guards |
| Kiln Riders | defence skill | 5 | 6 | They lost to Clan Riders (12 of 40), whom they should beat, and to Citizen Horse (11 of 40), where the chart says even |

Cornel Lances, White Manes, Sun Axes, Quarry Swords and Noon Guard stay as they are. New prices are in `costs.md`.

### Tallas's list

White Manes, Skirmishers, Hide Shields, 2 Hinge Guards, 2 Ward Shields, Cornel Lances, Dust Riders, Archers. 614 men, 3,945 coin, 92 grain, 736 manpower and 28 bronze. Almadena's list, the same units as before, is now 525 men, 3,440 coin, 68 grain and 609 manpower.

From left to right: Dust Riders, Hide Shields, Hinge Guards, Ward Shields, Ward Shields, Hinge Guards, Cornel Lances. The Hinge Guards cover both sides of the phalanx, as their name says. The Lances stand on the right with open ground to swing round. The left is where the horse of Aquilar and Morivik comes from. **All eight approved types are in the list,** so the campaign can recruit them all. The campaign places armies by the order of the list, and it takes garrisons from the first foot in it, which are Hide Shields and need no bronze.

Two Cornel Lances in place of the second Hinge Guards look more like a hammer, but that army won 69 to 79% against Morivik and only 48 to 55% against Almadena (42 battles each, two sets of numbers). What I tried did not close that gap.

### The four armies

Computer on both sides, places swapped every other battle, seeds not used for the tuning, 95% margins. Aim: 45 to 55%.

| Pair | Battles | First one wins | Margin |
|---|---|---|---|
| Tallas, Aquilar | 150 | 51% | ±8 |
| Tallas, Morivik | 150 | 50% | ±8 |
| Tallas, Almadena | 150 | 48% | ±8 |
| Almadena, Aquilar | 99 | 51% (1 draw) | ±10 |
| Almadena, Morivik | 99 | 52% | ±10 |
| Aquilar, Morivik (not changed) | 60 | 53% | ±13 |

All six are inside the range, but the margins are wider than the range, so a pair can really stand a few points outside it. Placed as the campaign places its armies, Tallas wins 55, 48 and 53% against Aquilar, Morivik and Almadena (60 battles each, ±13).

### How Tallas wins

Averages over the 150 battles of each pair.

| Against | Phalanx stands raised, first fight to last | Men killed by: Lances | Hinge | Ward | Dust | Archers | Hide | Guard | Skirmishers |
|---|---|---|---|---|---|---|---|---|---|
| Aquilar | 237 s | 63 | 60 | 55 | 31 | 26 | 18 | 10 | 6 |
| Morivik | 206 s | 65 | 64 | 66 | 32 | 30 | 25 | 9 | 6 |
| Almadena | 230 s | 43 | 56 | 46 | 29 | 24 | 28 | 7 | 5 |

- **The phalanx pins.** It meets the enemy after 71 to 82 s and stands for about four minutes. An enemy unit of foot runs before a Ward Shields does in 75% of the battles against Aquilar and 91% against the other two. The phalanx kills the same in battles won and lost.
- **The horse decides.** The Lances are one unit of 36 men and kill as many as two units of foot. In battles won they kill 74, 78 and 53 (Aquilar, Morivik, Almadena), in battles lost 51, 52 and 35.
- **The side counts.** Of the enemy's units of foot that run, 40 to 49% are under strong pressure on the side or back at that moment (flank pressure above 20).
- Against Almadena the horse does the least, because Palm Shields raise their wall against it. There Tallas wins with its foot.

### Where a duel still misses the chart

40 battles a pair, every pair that has a changed unit or Cornel Lances (140 pairs). Pairs that miss the chart by more than the margin: 17 with the old numbers, 8 with the new.

| Pair | Intended | Result | What stands in the way |
|---|---|---|---|
| Palm Shields vs Citizen Horse, Cornel Lances, Kiln Riders | even | Palm wins 40 of 40 each | The shield wall rule: half the charge, a double blow back and 3 points of defence. With 72 men, or with attack 6, Palm still won 20 of 20 |
| Dust Riders vs the four guards | Dust wins | 0 to 7 of 40 | The general's guard charges, pulls out and charges again. With the old 40 men Dust won 3 to 9 of 40, and with 44 men or better skill hardly more |
| Kiln Riders vs Sun Axes | even | Kiln wins 27 of 40 | The price of the point of skill. 23 of 40 with the old number |

Close, but inside the margin: Ward Shields beat a Legion 26 of 40 and win 17 of 40 against Sun Axes (2 draws), both even in the chart. Cornel Lances beat Torcbearers 22 of 40 and should lose; at 34 men they lose, but then they no longer beat Citizen Horse, Hinge Guards and Quarry Swords. Lances also only just beat Hinge Guards (23 of 40) and split with Hide Shields (20 of 40), and beat Sun Axes 26 of 40. Hinge Guards beat Citizen Horse 25 of 40, and Hide Shields win 15 of 40 against them, where the chart says even. Shade Bows still win half of their fights with three of the four guards. Palm Shields never beat Torcbearers, but half of those fights do not end in time.

### Choices for Eric

1. **Hide Shields lose their shield wall.** Without it the heavy horse beats them or splits with them, as the chart says. With it, levies stop every horseman.
2. **Palm Shields against horse.** Keep "even" in the chart and ask the Sim agent for a weaker wall, or say that spearmen behind a wall beat horse from the front. Nothing in `counters.json` has been changed.
3. **One Cornel Lances or two** in the starting list. One is even against all three enemies. Two is more of a hammer, and uneven.

## Retuned for the charge on foot (#326)

**Eric picked option A on Jan 2, 2027,** and it is in `src/data/units.ts`. The numbers below are what he chose from.

He decided on Jan 1 to keep the charge on foot (`docs/sim-spec.md`, "The shock of a charge on foot") and to rebalance around it. All three options set the Torcbearers' charge to 9 instead of 10, so that their charge no longer falls so hard on the lightly armored Warband.

**None of the options is safely inside 45 to 55%.** A and B land on the lower edge, with margins that reach below it. C stays under it.

**How big the shift was.** Same seeds, 1 to 200: Aquilar won 110 of 200 on `main` (55% ±7) and 68 of 200 with the charge (34% ±7). That is 21 points, ±10. The charge also lifted Morivik against Tallas (63 of 85, 74% ±9). Against Almadena it is 48 of 85 (56% ±11).

| | With the charge, nothing else | **A. Smaller, fiercer Warband** | **B. Third Javelins for an archer unit** (Eric's roster decision) | **C. Half of A** |
|---|---|---|---|---|
| Warband | 110 men, attack 12 | **86 men, attack 14** | as now | **90 men, attack 14** |
| Torcbearers | charge 10 | **charge 9** | **charge 9** | **charge 9** |
| Morivik's army | 2 Archers, 2 Skirmishers | as now | **1 Archers, 3 Skirmishers** | as now |
| **Aquilar wins the sandbox** | 68 of 200, 34% ±7 | 183 of 400, **46% ±5** | 135 of 300, **45% ±6** | 91 of 214, **43% ±7** |
| Warband beats Heavy Infantry (aim 40 to 60%) | 51% | **38%, just outside** | 51% | 52% |
| Warband beats Torcbearers | 46% | **35%, outside** | 55% | 44% |
| Warband beats Sun Axes | 51% | **37%, outside** | 51% | 43% |
| Torcbearers beat Heavy Infantry (rest: Heavy Infantry or draw) | 50% | 45% | 45% | 45% |
| Flagged pairs, `main` has 23 | 22 | 21, none new | 21, none new | 21, none new |
| Morivik beats Tallas | 74% ±9 | 50% ±11 | **33% ±10** | not measured |
| Morivik beats Almadena | 56% ±11 | 51% ±11 | 42% ±10 | not measured |
| Warband price: coin, grain, manpower | 620, 11, 110 | 520, 9, 86 | as now | 540, 9, 90 |
| Torcbearers price | 465, 6, 106 | 460, 6, 106 | 460, 6, 106 | 460, 6, 106 |
| Morivik's whole list, coin (Aquilar 3640) | 3780 | 3475 | 3715 | 3535 |
| Tests that fail, sound apart | none | 21 | 3, and 2 that ran out of time | 20 |

The pairs are 240 battles each, ±6, both sides of the field. Draws count as a win for neither. The flagged pairs of `main` are 1 measured (Heavy Infantry against Warband) and 22 taken over from #435: they all have riders in them, which the charge rule does not touch.

**What each costs in feel** (a guess from the numbers; only playing shows it)

- **A.** The Warband is no longer the great mass. It is about as big as a legion (86 against 80), kills faster and wears out faster. In a straight duel it loses more often than it wins. It is the only option in which Morivik was also measured close to even with Tallas and Almadena.
- **B.** Every unit keeps its size and the Warband stays a horde. Morivik shoots less and has to close in. It gets too weak against Tallas. The campaign starts Morivik with the same list, so it changes there too.
- **C.** As A, a little milder. The duels stay even, but Morivik keeps the upper hand in the sandbox.

**Why it does not meet in the middle.** At an even duel between Warband and legion, Morivik's whole army is stronger than Aquilar's. Pulling the sandbox to 50% with the Warband alone costs the even duel. Numbers alone did not give me both.

**Also tried and left**

| Change | Aquilar wins | Why not |
|---|---|---|
| A with Heavy Infantry 84 men and Clan Riders 44 | 55 of 100 in CI | 5 newly flagged pairs, all with Clan Riders, and many more failing tests |
| Warband 90 men, attack 14, Torcbearers charge 9, Heavy Infantry 84 men | 133 of 300, 44% | no better than C |
| Warband 88 men, attack 14, Torcbearers 49 men, attack 13, charge 9 | 131 of 300, 44% | 2 newly flagged pairs |
| C and B together | 117 of 200, 59% | too far the other way |
| B without the Torcbearers' change | 84 of 200, 42% | short |
| One Aquilar Skirmishers for a third Archers | 117 of 200, 59% | too far |
| Morivik without its second Archers | 79 of 120, 66% (half of them with Torcbearers charge 9) | too far. One unit of Archers is worth about 30 points |
| Less armor or more attack and less morale for the Warband, a shield for the legions, a harder charge for the River Marines | 23 to 35% of 50 or 60 each | no help |
| Warband 104 men, attack 12 | 32 of 60, 53% | only a first look: 106 men, with Torcbearers charge 9, gave 22 of 60. It wins 39% against Heavy Infantry |

**Seeds.** Tuning: 5001 to 5060 and 15001 up for battles, 5001 to 6160 for pairs. The table counts for A: seeds 1 to 100 (CI, 45), 10001 to 10200 (93) and 17001 to 17100 (45). For B: 10001 to 10200 (94) and 17001 to 17100 (41). For C: 1 to 100 (CI, 41) and about the first 114 from 9001 (50, a run stopped early). Other candidates had been fought on 1 to 100 and 10001 to 10200 before A and B were put together, so only 17001 to 17100 is wholly fresh: 45 of 100 for A and 41 of 100 for B. Pairs: 14001 to 14120. Tallas and Almadena: from 12001 and 13001.

## Deferred or not picked

- **Clan chariots** (Hill Chariots, Chief's Chariot): after v1 (Eric, 2026-12-04, PR #16). They need a new body type and rule R7.
- **Crag Slingers and Island Slingers:** not in v1; rule R3 (sling bullet) is not needed for now.
- **Renames:** none until the storyline rebrand in #23.
- All other options in `roster-options.md` stay on file as candidates for later factions or additions.

## Rules the approved roster needs from Sim

| Rule | What it does | Needed by | Status |
|---|---|---|---|
| R1 | Cavalry class with its own battle AI (flank, chase, avoid frontal charges into spears) | Citizen Horse, Clan Riders, Cornel Lances | Done: contract PR #17, Sim #18 (PR #65), Render #19 (PR #39) |
| (fix) | Mounted units are far stronger than their stats suggest | Legate's Horse, Chief's Hearth Riders | Done: Sim #12 (PR #41) |
| R10 | Phalanx: strong front, slow turn, collapses when flanked; a toggle | Ward Shields | Done: #276 |
| (AI) | The battle AI raises the phalanx and the shield wall | Ward Shields and Palm Shields | Done: #277 |
| R11 | Heavy against light cavalry: weight changes charge impact | Cornel Lances, Kiln Riders | Done: #18, #87, #278 |

The full R10 and R11 specifications, as they would be filed for Sim, are in `roster-options.md` section 7.

## Sources

1. Polybius, *Histories* book 6 (chapters 21 to 26), trans. W. R. Paton, on LacusCurtius: https://penelope.uchicago.edu/Thayer/e/roman/texts/polybius/6*.html
2. Polybius, *Histories* 1.26, Perseus: https://scaife.perseus.org/library/passage/urn:cts:greekLit:tlg0543.tlg001.perseus-eng2:1.26/xml/
3. Xenophon, *Anabasis* 3.3, Perseus: https://cts.perseids.org/read/greekLit/tlg0032/tlg006/perseus-eng2/3.3.12-3.3.19
4. Diodorus Siculus, *Library of History* 5.29 to 30, on LacusCurtius: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Diodorus_Siculus/5B*.html
5. "Gaesatae", Wikipedia, summarising Polybius 2.28 to 30 on Telamon: https://en.wikipedia.org/wiki/Gaesatae
6. Tacitus, *Agricola* 36, Dickinson College Commentaries: https://dcc.dickinson.edu/tr/tacitus-agricola/36
7. Caesar, *Gallic War* 7.31 and 7.36 (Vercingetorix gathers archers; archers mixed with cavalry), Perseus: https://fgh.perseids.org/read/latinLit/phi0448/phi001/perseus-eng2/7.27-7.36
8. Caesar, *Gallic War* 1.48, Perseus: https://fgh.perseids.org/read/latinLit/phi0448/phi001/perseus-eng2/1.48
9. Tacitus, *Germania* 13 to 14: https://pages.pomona.edu/~cmc24747/sources/germania.htm
10. Thucydides, *History of the Peloponnesian War* 5.71, Perseus: https://fgh.perseids.org/read/greekLit/tlg0003/tlg001/1st1K-eng2/5.71.1-5.71.3
11. Arrian, *Anabasis of Alexander* 1.15, Wikisource text (mirror): https://kiwix.lema.org/wikisource_en_all_nopic_2023-08/A/The_Anabasis_of_Alexander/Book_I/Chapter_XV
