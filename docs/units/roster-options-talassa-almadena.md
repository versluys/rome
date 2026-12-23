# Troop rosters for Talassa and Almadena: options

Status: **waiting for Eric's picks** (issue #256, step 1). Nothing here is built, and no number here is in `src/data/`.

## Pick here

| Letter | Army | In one line | Test wins* |
|---|---|---|---|
| **A** | Talassa: Hammer and Anvil | The phalanx pins you, the heavy horse hits your side | 14 of 40 to 27 of 40 |
| B | Talassa: Sea of Grass | Mostly riders, with archers on horseback | 0 of 40 |
| C | Talassa: League of Cities | Two kinds of phalanx, few horses | 12 of 40 |
| **D** | Almadena: The Forge | Few men, the best armor in the West | 30 of 40 |
| E | Almadena: The Shade | A shield wall with massed archers behind it | 3 of 40 |
| F | Almadena: The Caravan | Camels and light horse, little foot | 5 of 40 |

*Wins against Aquilar and Morivik together, 20 battles each, in a scratch copy of the battle with first-guess numbers. The margin is about 15 points either way. A low score mostly means the numbers need work, not that the idea is wrong. B is the exception: it needs a rule the game does not have. A shows two scores because I tried two lists of the same roster ("How the armies did in tests").

**I recommend A and D.**

### Four questions

1. **Talassa: A, B or C?** All three keep Ward Shields and Cornel Lances, which you approved on Dec 4 for the "city league". Picking a letter also confirms that they move to Talassa.
2. **Almadena: D, E or F?**
3. **Should Almadena need bronze too?** I suggest yes, for its armored horse only. Then each side needs the other's metal, and cutting the road hurts both. If no, Almadena sells tin and depends on nobody.
4. **Horse archers for Talassa: now or later?** They are the most Mongol thing in this file, and they need new rules and new animation. I suggest later, as a ninth unit for A.

---

## Talassa

Black and turquoise, the horse. Strongest at cavalry and phalanx. All three armies draw on these units.

| Unit | Job | Bronze | Build |
|---|---|---|---|
| **Ward Shields** `cl_ward` | Phalanx, heavy foot (approved) | Yes | T2 |
| **Cornel Lances** `cl_lance` | Heavy shock horse (approved) | Yes | T2 |
| **Hinge Guards** | Light foot, guards the phalanx's side | No | T1 |
| **Hide Shields** | Levy spearmen, many and cheap | No | T1 |
| **Dust Riders** | Light horse, fast | No | T1 |
| **Archers, Skirmishers** | The shared units, in Talassa's colors | No | T1 |
| **White Manes** | General's guard, mounted, free | No | T1 |
| **Grass Bows** | Archers on horseback (B only) | No | T2 |
| **Sworn Pairs** | Small elite phalanx (C only) | Yes | T2 |

T0 is a unit we have, T1 is a new look, T2 is one new rule, T3 is a new body or several rules.

In the armies below, the "against" lines are what I intend. What the tests showed, and the history of each unit, come after the bronze section.

### A. Hammer and Anvil (recommended)

**Eight types:** Ward Shields, Hinge Guards, Hide Shields, Archers, Skirmishers, Cornel Lances, Dust Riders, White Manes.

- **Plays like:** hold with the phalanx, ride round, hit the side.
- **Why eight:** your bronze rule already names light horse and levies, so Dust Riders and Hide Shields are the seventh and eighth. Each costs one new look and no new rule.
- **Against Aquilar:** Legions cannot break the phalanx head-on, so they must reach its side. Hinge Guards are there to stop them.
- **Against Morivik:** the Warband's charge dies on the spears. If it laps round the end, the phalanx folds.
- **Against Almadena (D):** its armor shrugs off arrows and its armored horse is slower than the Lances. Talassa has to win on the wings.
- **Weakness:** slow to turn, poor at range, and its two best units stop when the tin road is cut.

### B. Sea of Grass

**Six types:** Ward Shields, Hide Shields, Grass Bows, Dust Riders, Cornel Lances, White Manes. No foot archers or skirmishers, because the riders do that work. Hinge Guards would be a seventh.

- **Plays like:** never stand still. Shoot, ride off, come back, then send in the Lances.
- **Against the others:** should wear down Legions and Warbands, and should struggle against foot archers and against Almadena's armor.
- **Weakness:** the riskiest to build. With today's rules a unit of Grass Bows killed about 8 men a battle against Aquilar, whose foot archers killed about 36 a unit (6 battles). It also eats the most grain, and it leaves the phalanx as a side show when you named it one of Talassa's two strengths.

### C. League of Cities

**Seven types:** Ward Shields, Sworn Pairs, Hinge Guards, Archers, Skirmishers, Cornel Lances, White Manes. Hide Shields would be an eighth.

- **Plays like:** a wall that walks forward. One unit of Lances, used once.
- **Against the others:** about even with Morivik, whose charge dies on the spears. Weak against Aquilar, whose Legions outlast it and whose Marines get round it.
- **Weakness:** Talassa's horse becomes an afterthought. It also has three bronze units and no levies, so a cut road nearly disarms it.

---

## Almadena

White and yellow, the sun. Strongest at armor.

| Unit | Job | Bronze | Build |
|---|---|---|---|
| **Sun Axes** | Armored foot with long axes, few | No, iron | T1 |
| **Palm Shields** | Tall-shield spearmen, steady | No | T1 |
| **Quarry Swords** | Fast swordsmen, hard charge | No, iron | T1 |
| **Shade Bows** | Archers in light armor | No | T1 |
| **Skirmishers** | The shared unit, in Almadena's colors | No | T1 |
| **Kiln Riders** | Armored man on an armored horse | Question 3 | T2 |
| **Noon Guard** | General's guard, mounted, free | No | T1 |
| **Road Wardens** | Light horse with javelins (E, F) | No | T2 |
| **Well Riders** | Camel riders, frighten horses (F) | No | T3 |

### D. The Forge (recommended)

**Seven types:** Sun Axes, Palm Shields, Quarry Swords, Shade Bows, Skirmishers, Kiln Riders, Noon Guard.

- **Plays like:** a small, slow, shining army that has to win quickly and cannot replace its dead.
- **An eighth:** Well Riders. They are the best answer to Talassa's horse and suit the desert, but the camel is the largest single piece of art here. I would add them after the first seven work.
- **Against Aquilar:** beats Legions man for man. Aquilar should win by numbers and by getting round it.
- **Against Morivik:** armor blunts the charge. A Warband that does break through finds nobody behind the line.
- **Against Talassa (A):** Palm Shields hold the horse off while the Axes work on the phalanx.
- **Weakness:** about 500 men against Aquilar's 576 and Morivik's 647, slow everywhere, few horses. **As tested it is too strong.** Kiln Riders do the most damage for their number, so they need fewer men or a higher price. I would fix that before you see it.

### E. The Shade

**Six types:** Palm Shields, Sun Axes, Shade Bows, Skirmishers, Road Wardens, Noon Guard. Kiln Riders would be a seventh.

- **Plays like:** make them walk through arrows, then hold.
- **Against the others:** best into Morivik's thin armor, worst into Legions with their shields up and into fast horse.
- **Weakness:** it makes Almadena the archery faction, when you chose armor. Its wall did not hold long enough in tests.

### F. The Caravan

**Seven types:** Quarry Swords, Sun Axes, Shade Bows, Road Wardens, Well Riders, Kiln Riders, Noon Guard. No foot skirmishers.

- **Plays like:** the desert road at war. Raid, scatter their horse, avoid the big fight.
- **Against the others:** the hardest counter to Talassa. Weak to any solid line of foot, so weak to Aquilar and Morivik.
- **Weakness:** the most to build (the camel and mounted javelins), and armor is no longer the point.

---

## What bronze costs

**Proposed field,** for the Lead to add to `UnitCost` in `src/shared/battle.ts`:

```ts
/** Bronze to arm the unit at full strength. Missing means none. Replacing losses costs the same share. */
readonly bronze?: number;
```

- **Amounts:** 1 bronze arms 10 foot or 5 riders, and horse armor counts the same again. So Ward Shields 10, Cornel Lances 8, Sworn Pairs 6, Kiln Riders 13.
- **Losses:** a unit pays for its share of men replaced, rounded up. Ward Shields that lost 30 of 96 pay 4.
- **No bronze:** the unit cannot be recruited or refilled. It still fights, under strength.
- **Coin does not change.** Coin pays the smith and bronze is the metal.
- **Aquilar and Morivik stay at zero.** Their units are approved and keep their prices.

Two other ways, and why not:

- **A yes or no flag** is simpler, but replacing one man would cost the same as raising a new unit.
- **A list of goods** (bronze, iron, horses) could grow later, but nothing needs it yet.

**Does cutting the road matter?** In tests, Talassa's army A with only its no-bronze units won 8 of 40. With bronze it won 14 or 27 of 40, depending on the list. The 27 is a clear gap. The 14 is inside the margin of error. So a cut road hurts and does not end the game, and spiral 3 has to confirm how much.

---

**The short read ends here.** The rest is reference: the history and matchups of each unit, the build work, the tests and the sources.

## Unit notes

### Talassa

- **Ward Shields.** Greek citizen spearmen in a deep block, shields overlapping [1]. Beat any charge from the front. Lose to anything on their side or rear. *Figure:* Art's Talassa hero is already this man.
- **Cornel Lances.** Macedonian lancers, who beat javelin-armed horsemen at the Granicus with cornel-wood spears [2]. Beat all light horse and all missile troops. Lose to Legions and Warbands from the front. *Figure:* the general's lance and horse.
- **Hinge Guards.** The Macedonian foot who stood between the phalanx and the cavalry [3]. Beat Marines and archers. Lose to all heavy foot. *Figure:* the Marine's body and motions, new kit.
- **Hide Shields.** Farmers and herders with rawhide shields. This one is a design choice, not a specific source. Beat archers, hold light horse. Lose to all heavy foot. They are what is left when the tin stops. *Figure:* the Warband's body, spear and motions.
- **Dust Riders.** The light horsemen who made up most of a Mongol army, with the armored lancers as a minority [4]. Beat archers, chase routers. Lose to foot and to other line horse. *Figure:* the Clan Riders' pony and motions.
- **White Manes.** The commander's own riders. Meant to beat archers and skirmishers and lose to everything else, like the other two guards. *Figure:* the Legate's horse and lance.
- **Grass Bows.** Mongol horse archers, who opened a fight with arrows at long range and shot at anyone who chased them [5]. The bow and points come from the Great Basin: wood backed with sinew, tipped with obsidian [6]. Meant to beat slow foot and lose to archers and light horse. *Figure:* Dust Riders, but nobody in the game can shoot from the saddle yet.
- **Sworn Pairs.** The Sacred Band of Thebes, 150 pairs who trained and fought together [7]. Beat Warbands and Marines, about even with Legions. Lose when surrounded. You passed over them on Dec 4 as the main phalanx. Here they would be a second one.

The Native strand is craft only (the bow and the obsidian). No real nation is named.

### Almadena

- **Sun Axes.** Persian foot wore iron scales "like the scales of fish" [8]. Beat any foot man for man. Lose to being surrounded, and to time: they are the slowest foot in the game. *Figure:* Art's Almadena hero is already this man. The battle figures have no axe yet.
- **Palm Shields.** At Plataea the Persians stood their wicker shields up as a fence and shot from behind it [9]. Beat Marines, hold light horse. Lose to Legions, Torcbearers and Warbands. *Figure:* the Warband's spear and wall, new shield.
- **Quarry Swords.** The Celtiberians of Spain buried iron until the weak part rusted away, and forged the rest into swords that cut through shield and helmet [10]. Beat Marines and archers. Lose to all heavy foot in a long fight. *Figure:* the Marine's body and motions.
- **Shade Bows.** The Persian arrows at Thermopylae that would hide the sun, so that the Spartans could fight in the shade [11]. Beat other archers. Lose to anything that reaches them. *Figure:* today's archer and bow motions.
- **Kiln Riders.** Parthian lancers in steel, on horses covered in bronze and steel plates [12]. One theory is that soldiers nicknamed such riders "oven-bearers" for the heat [13]. Beat all light horse and archers. Lose to Warbands. In tests they also beat Legions head-on, which is too much and has to come down. *Figure:* the lancer and horse motions, plus new armor for the horse.
- **Noon Guard.** The prince's household. Same job and limits as the other guards. *Figure:* the Legate's horse and lance.
- **Road Wardens.** Celtiberians also won the cavalry fight first and then got down to help the foot [10]. Meant to beat slow foot and lose to line horse. *Figure:* needs a javelin throw from the saddle.
- **Well Riders.** Cyrus put his baggage camels in front because horses cannot bear the sight or smell of them [14]. Arabs on camels also fought at Magnesia [15]. Meant to beat horsemen, and about even with them so far. Lose to all foot. *Figure:* a camel, which is a new animal, skeleton and walk.

## What must be built

| Work | Who | Needed by |
|---|---|---|
| Finish the phalanx rule (R10): stronger front, slow turn, folds when flanked | Sim | A, B, C |
| Teach the battle AI to raise a phalanx or shield wall. Today it never uses any formation | Sim | A to F |
| Finish heavy against light horse (R11). The head-on part is already built | Sim | A to F |
| Riders who shoot or throw and ride off (R6), with the motions | Sim, Art | B, E, F |
| Camels: new animal, and horses that shy from them | Sim, Art, Lead (field) | F |
| Horse armor, an axe and its swing | Art | D, E, F |
| Bring the two heroes down to battle weight, then the other new figures | Art | All |
| Pick figures and colors by faction. Today it goes by which side of the field you are on | Art, Render | All |
| The bronze field | Lead | A to D, F |

**Size of each choice,** in new figures and new rules beyond R10, R11 and the AI work: A 8 and 0, B 6 and 1, C 7 and 0, D 7 and 0, E 6 and 1, F 7 and 2.

## How the armies did in tests

Both sides were run by the AI, with rough phalanx and camel rules, and an AI that raises the phalanx, added to the scratch copy only. B's list had no Dust Riders, and A with two Lances had no Dust Riders or Hide Shields. A 20-battle count is good to about 22 points either way.

| Army | Coin | Beat Aquilar | Beat Morivik |
|---|---|---|---|
| A, two Lances | 4,230 | 14 of 20 | 13 of 20 |
| A, one Lances, one Dust Riders | 4,110 | 8 of 20 | 6 of 20 |
| A, road cut (no bronze units) | 3,810 | 6 of 20 | 2 of 20 |
| B | 3,880 | 0 of 20 | 0 of 20 |
| C | 3,660 | 3 of 20 | 9 of 20 |
| D | 3,590 | 17 of 20 | 13 of 20 |
| E | 3,865 | 1 of 20 | 2 of 20 |
| F | 3,730 | 5 of 20 | 0 of 20 |

For scale, Aquilar's list costs 3,640 and Morivik's 3,780. A (one Lances) against D: D won 12 of 20.

- **B's trouble is the missing rule.** The same army with foot archers and skirmishers in place of the horse archers beat Aquilar 7 of 20.
- **Ward Shields are too weak on their own so far.** They lost 8 of 10 to a Legion, where the approved chart says even. I tested them six deep, not eight, because eight deep makes a front half as wide as a Legion's.
- **Cornel Lances beat Torcbearers 9 of 10,** where the approved chart says they should lose. Both need tuning in step 2.
- **What this cannot show:** whether any of it is fun, or how it feels in your hands. A player may also use a phalanx better than the AI does.

### First-guess numbers

Prices follow the formula in `costs.md`. All of these will move in step 2.

| Unit | Men | Attack, skill, armor, shield | Charge | Morale | Run | Coin, grain, manpower |
|---|---|---|---|---|---|---|
| Ward Shields | 96 | 8, 5, 6, 5 | 3 | 12 | 4.0 | 700, 10, 96 |
| Cornel Lances | 40 | 11, 5, 5, 0 | 15 | 13 | 8.5 | 625, 16, 120 |
| Hinge Guards | 80 | 9, 6, 3, 4 | 5 | 12 | 4.9 | 490, 8, 80 |
| Hide Shields | 110 | 8, 4, 1, 4 | 3 | 10 | 4.6 | 485, 11, 110 |
| Dust Riders | 40 | 8, 4, 1, 3 | 8 | 10 | 9.0 | 510, 16, 120 |
| White Manes | 16 | 9, 4, 6, 2 | 11 | 15 | 8.5 | free, 7, 0 |
| Grass Bows | 40 | 5, 3, 1, 0 | 3 | 9 | 9.0 | 480, 16, 120 |
| Sworn Pairs | 60 | 11, 7, 6, 5 | 5 | 16 | 4.2 | 545, 6, 120 |
| Sun Axes | 52 | 11, 6, 8, 4 | 5 | 14 | 3.9 | 455, 6, 104 |
| Palm Shields | 80 | 8, 5, 5, 6 | 2 | 12 | 4.1 | 565, 8, 80 |
| Quarry Swords | 70 | 11, 5, 3, 2 | 8 | 12 | 5.0 | 400, 7, 70 |
| Shade Bows | 60 | 5, 3, 4, 0 | 1 | 10 | 4.2 | 345, 6, 60 |
| Kiln Riders | 32 | 10, 5, 11, 0 | 11 | 14 | 6.8 | 665, 13, 96 |
| Noon Guard | 16 | 8, 5, 8, 2 | 8 | 15 | 7.4 | free, 7, 0 |
| Road Wardens | 36 | 7, 4, 2, 2 | 6 | 10 | 8.6 | 490, 15, 108 |
| Well Riders | 36 | 8, 5, 3, 3 | 6 | 11 | 7.4 | 485, 15, 108 |

Army E was tested with an earlier, stronger version of Sun Axes (60 men, armor 9).

**Names.** All are invented. None matches a Rome: Total War unit name that I know of. I have not checked them against a full list.

## Sources

1. Thucydides 5.71, on overlapping shields: https://fgh.perseids.org/read/greekLit/tlg0003/tlg001/1st1K-eng2/5.71.1-5.71.3
2. Arrian, *Anabasis* 1.15: https://kiwix.lema.org/wikisource_en_all_nopic_2023-08/A/The_Anabasis_of_Alexander/Book_I/Chapter_XV
3. "Hypaspist", World History Encyclopedia: https://www.worldhistory.org/Hypaspist/
4. "Mongol Weapons", Warfare History: https://warhistory.org/2015/11/29/mongol-weapons/
5. "Invincible Army of the Mongolian Empire", Science First Hand, quoting Carpini and Marco Polo: https://scfh.ru/en/papers/invincible-army-of-the-mongolian-empire/
6. "Great Basin Peoples", EBSCO (obsidian points): https://ebsco.com/research-starters/history/great-basin-peoples and *Beehive History* 28 (sinew-backed bows): https://issuu.com/utah10/docs/beehivehistory28/3
7. "Sacred Band of Thebes", Wikipedia, after Plutarch: https://en.wikipedia.org/wiki/Sacred_Band_of_Thebes
8. Herodotus 7.61: https://cts.perseids.org/read/greekLit/tlg0016/tlg001/perseus-eng2/7.61.1-7.61.2
9. Herodotus 9.61 to 62: https://cts.perseids.org/read/greekLit/tlg0016/tlg001/perseus-eng2/9.61.3-9.62.3
10. Diodorus 5.33: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Diodorus_Siculus/5B*.html
11. Herodotus 7.226: https://cts.perseids.org/read/greekLit/tlg0016/tlg001/perseus-eng2/7.226.1-7.226.2
12. Plutarch, *Crassus* 24: https://cts.perseids.org/read/greekLit/tlg0007/tlg039/perseus-eng2/24.1-25.1
13. "Clibanarii", Wikipedia: https://en.wikipedia.org/wiki/Clibanarii
14. Herodotus 1.80: https://cts.perseids.org/read/greekLit/tlg0016/tlg001/perseus-eng2/1.80.2-1.80.6
15. "Some Curiosities of Ancient Warfare", *Greece and Rome* (1950), citing Livy 37.40, which I did not read directly: https://resolve.cambridge.org/core/journals/greece-and-rome/article/abs/some-curiosities-of-ancient-warfare/93FD77A87429C520F86F4FB08C5EB524

Sources 1, 2 and 7 carry over from `roster-options.md`. Sources 3 to 7 and 13 are modern summaries.
