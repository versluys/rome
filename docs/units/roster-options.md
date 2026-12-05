# Unit roster options (draft, issue #11)

Status: **options for Eric to pick from. Nothing here is approved or built.** Once Eric picks, the chosen units move into `docs/units/roster.md` and `src/data/units.ts` in a separate PR that he playtests.

This file offers two or three candidate units per battlefield role for each faction. Each candidate lists what it does on the field, the history it draws on (numbered sources at the end), what it beats, what beats it, and what it would cost the other agents to build.

Companion drafts: `docs/units/counters.json` (who should beat whom, read by QA's matchup matrix) and `docs/units/costs.md` (how stats turn into coin, grain and manpower).

## How to read the build cost

Each candidate has a build tier. The tier is about work for the Sim, Render and Art agents, not about how strong the unit is.

| Tier | Meaning | Sim | Render | Art |
|---|---|---|---|---|
| **T0** | Retune or rename a unit we already have | Nothing new | Add the unit key to the mesh list (one line today) | Nothing new |
| **T1** | New look, existing rules | Nothing new | New procedural soldier mesh (boxes, cylinders, spheres, as now) | Silhouette and palette |
| **T2** | One new combat rule | One rule, tests, spec update; sometimes a contract change by the Lead first | T1 work plus showing the new rule (an icon, a pose) | T1 work |
| **T3** | New body type or several new rules | Several rules, contract change | New mesh family and new motion (wheels, dogs, paired riders) | New silhouette family |

What the sim can do today, so the tiers are honest:

- Five unit types. Classes are `inf`, `archer`, `skirm` and `cap` (the general). Only the general's guard can be mounted, and the battle AI treats every mounted unit as the general.
- Two missile kinds: arrow and javelin.
- Two special formations: testudo (a roof of shields) and shield wall.
- No rule makes spears good against horses. No rule lets a melee weapon ignore armour.
- Render builds soldier meshes from a hard-coded list of the five type keys, and both factions share one mesh per type (only the team colours differ). Any new key, even a pure retune, needs Render to add it. A different look per faction needs Art.

## Faction identities

**River Republic.** A citizen state on a great river, organised like the middle Roman Republic of the 3rd and 2nd centuries BC: citizen infantry in ranked lines, picked from the youngest and poorest at the front to the oldest at the back, with allied cities supplying more men and hired islanders supplying specialists [1][2]. Strengths: armour, discipline, staying power. Weaknesses: slow, expensive in coin, short of good cavalry.

**Highland Clans.** Hill and forest peoples who fight as kin groups around a chief, drawn from the Gauls, Britons and Caledonians, the Celtiberians and Lusitanians of Spain, the Germans, and the Thracians and Dacians of the Balkans [7][9][10][11][12]. Strengths: a terrifying first charge, cheap men, mobility in rough ground, good horsemen and chariots. Weaknesses: little armour, brittle once the charge fails, hungry for manpower.

## Original IP check

None of the candidate names below is a Rome: Total War unit name, as far as I can check. Three things to flag:

- The current unit label **"Warband"** in `src/data/units.ts` is an exact RTW unit name. I suggest renaming it "Clan Warriors" when the picked roster is built.
- A few names reuse plain English role words that RTW also uses on its own ("Slingers", "Chariots", "Spears"). They are combined with our own words here, so I think they are fine, but it is Eric's call.
- Some concepts overlap RTW because they overlap history: naked Celtic fighters, war dogs, chariots, two-handed Dacian blades. CLAUDE.md allows mechanics to follow RTW; the names, looks and presentation must be ours.

---

## 1. Heavy infantry

The line that holds the centre and decides the melee.

### River Republic

**1a. Line Swordsmen** (`rr_line`) · **T0** · recommended
- **On the field:** the backbone. Tall oblong shield, short stabbing sword, two heavy javelins, helmet and greaves, a bronze chest plate or mail for richer men. Grinds down anything in front of it and can lock shields into a testudo against arrows. This is today's Heavy Infantry under a new name.
- **Draws on:** Polybius's description of the second-line Roman infantry: shield, sword on the right thigh, two heavy javelins, bronze helmet and greaves, breastplate or mail [1, 6.23].
- **Beats:** Clan light infantry in a long fight, all missile and skirmish units, cavalry from the front, the general's guard.
- **Loses to:** a flank or rear attack while engaged; Torcbearers in a fair fight cost about the same.
- **Build:** nothing new. Optional later rule: throw the two heavy javelins just before contact (rule R4 below).

**1b. Reserve Spears** (`rr_reserve`) · **T2**
- **On the field:** older veterans with long thrusting spears. Slow, very steady, weak in attack. They plant spears and kneel; horsemen that charge them get hurt. The last line you commit when things go wrong.
- **Draws on:** the third Roman line of veterans with long spears instead of javelins [1, 6.21, 6.23]. Livy describes them kneeling behind their shields with spears pointed up, and the saying "it has come down to the third line" for a desperate moment [2, 8.8].
- **Beats:** cavalry of any kind (with rule R2), Clan Warriors when braced, the general's guard.
- **Loses to:** Line Swordsmen and Torcbearers in an even melee, missile fire (slow to close), flanking.
- **Build:** Sim needs R2 (bonus against mounted units, charge stopped by braced spears). Render: long-spear mesh (the general's lance mesh shows the way). Art: older-veteran silhouette.

**1c. Allied Spearwall** (`rr_spearwall`) · **T1 to T2**
- **On the field:** allied Greek-style city levy fighting shoulder to shoulder behind big round shields. Nearly unbreakable from the front, helpless when flanked, slow to turn.
- **Draws on:** Livy says the early Roman army fought as a phalanx (a solid block of spearmen) before it adopted the manipular line [2, 8.8]; Polybius notes how much of each Roman army came from allies [1, 6.26].
- **Beats:** anything that attacks it head-on, including Clan Warriors' charge and cavalry.
- **Loses to:** flank attacks, skirmishers and slingers (it cannot catch them), Torcbearers on a flank.
- **Build:** can reuse the shield-wall formation the Clans already have (T1). A proper "strong front, weak flanks" rule is T2.

### Highland Clans

The Clans' heavy slot is filled by their best-armed men, not by a slow armoured line.

**1d. Torcbearers** (`hc_torc`) · **T1** · recommended
- **On the field:** the chief's kin and nobles: iron mail, bronze helmets, long slashing swords, neck rings of gold. A small, expensive unit that hits as hard as Clan Warriors but does not melt under arrows.
- **Draws on:** Diodorus describes Gallic nobles with chain-mail shirts, bronze helmets with crests, and long swords hung on iron or bronze chains [9, 5.30]. Polybius describes the leading Gallic companies at Telamon wearing gold neck rings and armlets [16].
- **Beats:** Republic light infantry, all missile and skirmish units, cavalry, the guard. About even with Line Swordsmen and Clan Warriors.
- **Loses to:** being surrounded; they are few (60 men) and costly to replace.
- **Build:** new mesh (mail, long sword). Stats only otherwise.

**1e. Blade-staff Fighters** (`hc_blade`) · **T2**
- **On the field:** men with a long curved blade on a two-handed staff. No shield. They cut through shields and helmets, so armour helps less against them, but missiles shred them.
- **Draws on:** the Dacian and Thracian two-handed falx (a curved, inward-edged polearm), which could split shields and pierce helmets; the Romans added arm guards, greaves and helmet reinforcing straps during Trajan's Dacian Wars [14].
- **Beats:** heavily armoured infantry such as Line Swordsmen and Reserve Spears, and the testudo.
- **Loses to:** archers and slingers (no shield), cavalry, light infantry that can outlast their first rush.
- **Build:** Sim needs R5 (melee hits that ignore part of the target's armour). That means a new field on the unit contract, so the Lead changes `src/shared/battle.ts` first. Render: two-handed weapon mesh and an overhead-swing lunge. Art: a distinct silhouette.

**1f. Hedge Spears** (`hc_hedge`) · **T2**
- **On the field:** a dense block of spearmen behind locked shields. The Clans' answer to horsemen and the anchor of the line.
- **Draws on:** Tacitus says German strength lay in the infantry, armed with a short-headed spear usable close or at range, drawn up in wedges, and that losing your shield was the worst disgrace [10, ch. 6].
- **Beats:** cavalry and chariots (with R2), the general's guard, Republic light infantry.
- **Loses to:** Line Swordsmen in a long melee, missile fire, flanking.
- **Build:** reuses the shield-wall formation; R2 for the anti-horse bonus. Shares R2 with Reserve Spears.

---

## 2. Light infantry

Fast melee troops: catch skirmishers and archers, guard flanks, fight in rough ground.

### River Republic

**2a. River Marines** (`rr_marine`) · **T1** · recommended
- **On the field:** shipboard fighters with light armour, shield and sword. Faster than the line, weaker in a straight fight. They hunt missile troops and protect the flanks. They fit a republic that lives on its river.
- **Draws on:** Rome's First Punic War fleets carried 120 soldiers on each ship besides the rowers, to board and fight hand to hand [3, 1.26].
- **Beats:** archers, slingers, skirmishers, the general's guard.
- **Loses to:** any heavy infantry, Clan Warriors' charge, cavalry.
- **Build:** new mesh (light armour, smaller shield). No new rules. A later river or ford bonus would be T2.

**2b. Hill Allies** (`rr_hill`) · **T2**
- **On the field:** tough allied hill-folk with a pair of light javelins and a sword. They throw a short volley, then charge.
- **Draws on:** the allied contingents that made up much of every Roman army, with their best men picked out as an elite [1, 6.26]; the light troops Livy lists behind the main line [2, 8.8].
- **Beats:** skirmishers, archers, Clan Warriors softened by the volley.
- **Loses to:** heavy infantry, cavalry.
- **Build:** R4, a melee unit that throws javelins before charging. The sim may already handle an infantry unit with a few javelins; Sim would need to check and tune it. Render: the javelin mesh exists.

### Highland Clans

**2c. Clan Warriors** (`hc_clan`) · **T0** · recommended
- **On the field:** the mass of the clan. Big unit, little armour, the hardest first charge in the game. If the charge breaks the enemy, the battle is won; if it stalls, they tire and break. Today's Warband under a new name.
- **Draws on:** Diodorus on Gallic fighters with tall shields and long spears and swords, some in nothing but a belt [9, 5.30]; Tacitus on the Caledonians at Mons Graupius with long swords and small shields [11, ch. 36].
- **Beats:** Republic light infantry, missile and skirmish units, cavalry from the front, the guard. About even with Line Swordsmen.
- **Loses to:** Line Swordsmen in a long fight, flanking, sustained missile fire.
- **Build:** nothing new.

**2d. Ridge Runners** (`hc_ridge`) · **T1**
- **On the field:** fast, lightly equipped raiders with small round shields, javelins and short swords, who fight loose and strike from cover.
- **Draws on:** Strabo calls the Lusitanians of western Spain quick, nimble, and given to ambush, with a small concave shield two feet across [12, 3.3.6]; Diodorus describes their small sinew-corded shields and all-iron barbed javelins [9, 5.34].
- **Beats:** skirmishers, archers, slingers, Republic light infantry in rough ground.
- **Loses to:** heavy infantry, cavalry, Clan Warriors.
- **Build:** new mesh. A later rough-ground bonus would be T2.

**2e. Bare Spears** (`hc_bare`) · **T2**
- **On the field:** sworn fighters who go into battle naked and wild. Their charge shakes the morale of the enemy line nearby, but arrows and javelins cut them down.
- **Draws on:** Polybius on the Gaesatae at Telamon in 225 BC, who fought naked at the front, dismayed the Romans, and were then driven back by javelins their small shields could not stop [16].
- **Beats:** Republic light infantry, missile units caught in melee; makes Line Swordsmen waver.
- **Loses to:** any missile unit at range, Line Swordsmen who hold.
- **Build:** R8, a morale penalty to enemies near the unit. Concept overlaps an RTW unit (history overlaps), so names and look must be clearly ours.

---

## 3. Missile infantry

Long-range fire that wears down a target before melee.

### River Republic

**3a. Hired Bowmen** (`rr_bow`) · **T0** · recommended
- **On the field:** hired island archers. Longest range, many arrows, weak in melee. Today's Archers.
- **Draws on:** Cretan bowmen served as hired specialists in Greek armies; Xenophon names them in his retreat of the Ten Thousand [4, 3.3].
- **Beats:** skirmishers (outranges them).
- **Loses to:** anything that reaches them in melee; about even with Crag Slingers.
- **Build:** nothing new.

**3b. Island Slingers** (`rr_sling`) · **T2**
- **On the field:** hired slingers. Shorter range than bows but more shots, a flat fast shot, and lead bullets that bruise through armour.
- **Draws on:** Xenophon's Rhodian slingers, whose lead bullets carried about twice as far as the Persian slings [4, 3.3.16-17]; the slingers of the Balearic Islands, who carried three slings of different lengths and served Carthage and then Rome [17].
- **Beats:** skirmishers, testudo-less heavy infantry over time.
- **Loses to:** anything that reaches them in melee.
- **Build:** R3, a third missile kind (sling bullet). The contract allows only arrow or javelin, so the Lead changes `src/shared/battle.ts` first. Render: a tiny projectile mesh and a sling-whirl pose. Shared with Crag Slingers, so building one makes the other cheap.

### Highland Clans

**3c. Crag Slingers** (`hc_sling`) · **T2** · recommended
- **On the field:** hill shepherds with slings and a pouch of beach stones. Plenty of ammunition, medium range. Gives the Clans a missile arm that looks and plays differently from the Republic's bows.
- **Draws on:** pits holding thousands of beach-pebble sling stones by the gateways of Maiden Castle, an Iron Age hillfort in Britain; English Heritage puts their range at up to 100 metres [15].
- **Beats:** skirmishers.
- **Loses to:** anything that reaches them in melee; about even with Hired Bowmen.
- **Build:** R3, as Island Slingers.

**3d. Clan Bowmen** (`hc_bow`) · **T0**
- **On the field:** hunters with bows. The same unit as today's Archers.
- **Draws on:** archery was a minor arm among Celtic peoples; it is the weakest historical fit of the options here and is offered because it costs nothing.
- **Beats / loses to:** as Hired Bowmen.
- **Build:** nothing new.

---

## 4. Skirmishers

Javelin throwers who screen the line, harass, and run.

### River Republic

**4a. Javelin Youths** (`rr_jav`) · **T0** · recommended
- **On the field:** the youngest and poorest citizens, with light javelins, a round shield, a plain helmet and a wolf-skin cap. Fast, fragile, few javelins that hit hard. Today's Skirmishers.
- **Draws on:** Polybius: the youngest soldiers carry a sword, javelins and a small round shield, and wear a plain helmet, sometimes covered with a wolf skin so officers can spot them [1, 6.22].
- **Beats:** nothing one on one; they win battles by screening and harassing.
- **Loses to:** missile units (outranged) and anything that catches them.
- **Build:** nothing new.

**4b. Crescent Shields** (`rr_crescent`) · **T1**
- **On the field:** hired Balkan javelin men with crescent-shaped wicker shields. Tougher than the youths and willing to fight hand to hand.
- **Draws on:** at Lechaeum in 390 BC, Iphicrates' javelin men threw from front and flanks, stayed out of reach of every Spartan sally, and killed about 250 of a Spartan battalion [5, 4.5.11-17].
- **Beats:** Javelin Youths and Clan Javelins, archers that come too close.
- **Loses to:** heavy and light infantry, cavalry.
- **Build:** new mesh (crescent shield). Stats only.

### Highland Clans

**4c. Clan Javelins** (`hc_jav`) · **T0** · recommended
- **On the field:** young clansmen with javelins. Same unit as Javelin Youths in a different coat.
- **Draws on:** the all-iron barbed javelins of the Lusitanians [9, 5.34] and the javelin-and-then-sword fighting Diodorus describes for the Gauls [9, 5.29].
- **Beats / loses to:** as Javelin Youths.
- **Build:** nothing new. (A faction look is Art work.)

**4d. Hound Handlers** (`hc_hounds`) · **T3**
- **On the field:** handlers with big war dogs that they loose on enemy skirmishers and archers. Very fast, very fragile, terrifying to light troops.
- **Draws on:** Strabo says Britain exported hunting dogs, and that the Celts used them and their own dogs in war [13, 4.5.2]. The evidence is thin; this is a flavour option.
- **Beats:** skirmishers and missile units.
- **Loses to:** formed infantry of any kind, cavalry.
- **Build:** dogs are a new body type: new mesh, new running motion, and a rule for releasing them (T3). Concept overlaps an RTW unit.

---

## 5. Cavalry

Fast flankers and hunters. Today only the general rides, so every option here needs at least one new Sim rule.

### River Republic

**5a. Citizen Horse** (`rr_horse`) · **T2** · recommended
- **On the field:** the richest citizens on horseback, with spear, round shield and helmet. Medium cavalry: good charge into flanks and rears, chases routers, kills archers and skirmishers. Loses a frontal fight with formed infantry.
- **Draws on:** each Roman legion had 300 horsemen, who had copied Greek cavalry equipment after finding their old gear useless [1, 6.21, 6.25].
- **Beats:** missile and skirmish units, light infantry, the general's guard.
- **Loses to:** heavy infantry and Clan Warriors from the front, spear units (with R2). About even with Clan Riders.
- **Build:** R1, a cavalry class with its own battle AI (the AI now treats every mounted unit as the general). The class list lives in the contract, so the Lead goes first. Render: the general's horse mesh can be reused.

**5b. Desert Riders** (`rr_nomad`) · **T3**
- **On the field:** hired light horsemen from the dry south with javelins and a small shield, riding without bridles. They ride in, throw, and wheel away. Never fight fair.
- **Draws on:** Numidian cavalry, who rode without saddle or bridle, threw javelins and wheeled away, and at Zama in 202 BC fought on Rome's side under Masinissa [6].
- **Beats:** skirmishers, slow missile units, any unit they can circle.
- **Loses to:** any cavalry that catches them, archers.
- **Build:** R1 plus R6 (a mounted unit that throws javelins and evades). The most complex Republic option.

### Highland Clans

**5c. Clan Riders** (`hc_riders`) · **T2** · recommended
- **On the field:** clan nobles' sons on hardy hill horses with spear, javelins and long sword. Lighter than Citizen Horse but more of them.
- **Draws on:** Caesar's account of German horsemen [8, 1.48] and Diodorus on Gallic warriors throwing javelins before closing with swords [9, 5.29]. Gallic and German horsemen were good enough that Caesar hired them.
- **Beats:** missile and skirmish units, light infantry, the general's guard.
- **Loses to:** heavy infantry and Clan Warriors from the front, spear units. About even with Citizen Horse.
- **Build:** R1, as Citizen Horse. Javelins for them later would add R6.

**5d. Hill Chariots** (`hc_chariot`) · **T3**
- **On the field:** two-horse chariots with a driver and a warrior. They race across the front throwing javelins to scare the enemy, drop the warrior to fight on foot, and pick him up again.
- **Draws on:** Caesar's description of British chariots: drive about hurling missiles, terrify with the noise of the wheels, step down to fight on foot while the driver waits nearby, and handle steep slopes at a gallop [7, 4.33]. Diodorus describes Gallic two-horse chariots with driver and warrior [9, 5.29]; Caledonian chariots fought at Mons Graupius [11, ch. 36].
- **Beats:** skirmishers, missile units, nervous light infantry (morale shock).
- **Loses to:** formed heavy infantry, spear units, rough ground.
- **Build:** a new body type (wide, heavy, wheeled), R1, R7 (chariot movement and charge), new mesh with wheels, new art. The most distinctive Clans option and the most expensive.

**5e. Horse-and-Runner Pairs** (`hc_pairs`) · **T3**
- **On the field:** each rider has a picked foot warrior who runs beside him holding the horse's mane. Mixed unit: cavalry speed, infantry staying power.
- **Draws on:** Caesar describes 6,000 German horsemen each paired with a picked foot soldier who kept up by holding the horses' manes and stood over his rider if he fell [8, 1.48]; Tacitus also notes German infantry fighting mixed with cavalry [10, ch. 6].
- **Beats:** cavalry, missile units, light infantry.
- **Loses to:** heavy infantry, spear units.
- **Build:** a unit with two kinds of soldier, which the sim does not support. Hard; T3.

---

## 6. General's guard

The general and his bodyguard. Today one unit type, Captain and Guard, serves both sides. QA shows it beats 80 Heavy Infantry in every one-on-one battle, which the roadmap already lists as a problem. Every option below is meant to fight less and lead more.

### River Republic

**6a. Legate's Horse** (`rr_legate`) · **T0** · recommended
- **On the field:** the general and a picked mounted escort. Inspires nearby units, rallies routers, can finish a wavering unit or hit a flank. No longer able to beat a full infantry unit alone.
- **Draws on:** Polybius on the picked allied horsemen and footmen kept close to the consul [1, 6.26].
- **Beats:** missile and skirmish units.
- **Loses to:** any infantry or cavalry unit one on one.
- **Build:** retune of today's captain (lower attack, armour and charge). Sim may also need to look at what makes mounted units so strong beyond their numbers; see `costs.md`.

**6b. Picked Foot Guard** (`rr_footguard`) · **T2**
- **On the field:** the general fights on foot inside a block of picked infantry. Slower, much harder to kill, stays where the line needs him.
- **Draws on:** the picked foot soldiers Polybius describes beside the consul [1, 6.26].
- **Beats:** missile and skirmish units, light infantry.
- **Loses to:** heavy infantry, cavalry on a flank.
- **Build:** R9, a general who is not mounted. Render: foot-general mesh.

**6c. Mounted Staff** (`rr_staff`) · **T0 to T2**
- **On the field:** the general and a few aides and messengers. Barely fights. Cheap, and he must stay out of melee.
- **Draws on:** a design choice, not a specific source: the general as commander rather than fighter.
- **Beats:** nothing.
- **Loses to:** everything.
- **Build:** T0 with fewer, weaker riders. A wider inspiring radius would need a per-unit aura field (contract change), so T2.

### Highland Clans

**6d. Chief's Hearth Riders** (`hc_hearth`) · **T0** · recommended
- **On the field:** the chief and his sworn household on horseback. Same job as Legate's Horse with a harder charge and less armour.
- **Draws on:** Tacitus: a chief is surrounded by picked young followers who fight for him, and to come home alive after the chief has fallen is a lifelong disgrace [10, ch. 13-14].
- **Beats:** missile and skirmish units.
- **Loses to:** any infantry or cavalry unit one on one.
- **Build:** retune of today's captain. Optional T2 rule: if the chief falls, his guard refuses to rout.

**6e. Chief and Champions** (`hc_champion`) · **T2**
- **On the field:** the chief on foot with his best fighters. A small, deadly melee unit that inspires everyone near it.
- **Draws on:** Diodorus on Gallic champions stepping out before battle to challenge the enemy's best man to single combat [9, 5.29].
- **Beats:** missile and skirmish units, light infantry.
- **Loses to:** heavy infantry, cavalry.
- **Build:** R9 (foot general), shared with Picked Foot Guard.

**6f. Chief's Chariot** (`hc_chiefchariot`) · **T3**
- **On the field:** the chief rides a chariot with a chariot escort.
- **Draws on:** the British and Gallic chariots above [7][9].
- **Build:** only worth doing if Hill Chariots are picked; it reuses all of their work.

---

## My recommended starting set

Twelve units, six per faction, chosen so the factions feel different while the build stays small:

| Role | River Republic | Highland Clans |
|---|---|---|
| Heavy infantry | Line Swordsmen (T0) | Torcbearers (T1) |
| Light infantry | River Marines (T1) | Clan Warriors (T0) |
| Missile | Hired Bowmen (T0) | Crag Slingers (T2) |
| Skirmisher | Javelin Youths (T0) | Clan Javelins (T0) |
| Cavalry | Citizen Horse (T2) | Clan Riders (T2) |
| General's guard | Legate's Horse (T0) | Chief's Hearth Riders (T0) |

Why: five of the twelve are today's units renamed or retuned. The new rules needed are only R1 (cavalry) and R3 (sling bullets), plus two Lead contract changes to make room for them. Cavalry is needed anyway for Phase 1 ("cavalry beyond the captain's guard" is on the roadmap). Slingers give the Clans their own missile identity and are well attested. Chariots are the most exciting Clans option but cost the most; I suggest them as the first addition after v1.

The intended results for this set are in `docs/units/counters.json`; prices are in `docs/units/costs.md`.

## New rules the options would need

The Sim agent owns rules. These are the requests I would file as Sim issues once Eric picks. Rules marked "contract" need the Lead to change `src/shared/battle.ts` first, in its own PR.

| Rule | What it does | Needed by | Contract |
|---|---|---|---|
| R1 | Cavalry class with its own battle AI (flank, chase, avoid frontal charges into spears) | All cavalry options | yes: new class `cav` |
| R2 | Bonus against mounted units; a braced charge stops horses | Reserve Spears, Hedge Spears | maybe: a flag on the unit |
| R3 | Sling bullet: third missile kind, flat fast shot | Island Slingers, Crag Slingers | yes: missile kind 2 |
| R4 | Infantry throws a javelin volley just before contact | Line Swordsmen (optional), Hill Allies | probably not |
| R5 | Melee that ignores part of the target's armour | Blade-staff Fighters | yes: new melee field |
| R6 | Mounted unit that throws and evades | Desert Riders, Clan Riders with javelins | builds on R1 |
| R7 | Chariot body: wide, heavy, wheeled, drops and picks up its warrior | Hill Chariots, Chief's Chariot | yes |
| R8 | Morale penalty to enemy units near this unit | Bare Spears | maybe: a field |
| R9 | General on foot | Picked Foot Guard, Chief and Champions | no |

## Sources

1. Polybius, *Histories* book 6 (chapters 21 to 26 on the legion's men and equipment, 39 on rations), trans. W. R. Paton, on LacusCurtius: https://penelope.uchicago.edu/Thayer/e/roman/texts/polybius/6*.html
2. Livy, *History of Rome* 8.8 (the early manipular line), Perseus: https://fgh.perseids.org/read/latinLit/phi0914/phi001/perseus-eng3/8.8.1-8.8.18
3. Polybius, *Histories* 1.26 (soldiers and rowers per ship at Ecnomus), Perseus: https://scaife.perseus.org/library/passage/urn:cts:greekLit:tlg0543.tlg001.perseus-eng2:1.26/xml/
4. Xenophon, *Anabasis* 3.3 (Rhodian slingers, Cretan bowmen), Perseus: https://cts.perseids.org/read/greekLit/tlg0032/tlg006/perseus-eng2/3.3.12-3.3.19
5. Xenophon, *Hellenica* 4.5.11 to 17 (Lechaeum), Perseus: https://cts.perseids.org/read/greekLit/tlg0032/tlg001/perseus-eng2/4.5.13-4.5.19
6. "Numidian cavalry", Wikipedia, citing Horsted, *The Numidians 300 BC to AD 300* (2021) and Connolly, *Hannibal and the Enemies of Rome* (1979): https://en.wikipedia.org/wiki/Numidian_cavalry
7. Caesar, *Gallic War* 4.33 (British chariots), on LacusCurtius: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Caesar/Gallic_War/4%2A.html
8. Caesar, *Gallic War* 1.48 (German horse paired with foot), Perseus: https://fgh.perseids.org/read/latinLit/phi0448/phi001/perseus-eng2/1.48
9. Diodorus Siculus, *Library of History* 5.29 to 34 (Gauls, Celtiberians, Lusitanians), on LacusCurtius: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Diodorus_Siculus/5B*.html
10. Tacitus, *Germania* 6 and 13 to 14: https://pages.pomona.edu/~cmc24747/sources/germania.htm
11. Tacitus, *Agricola* 36 (Mons Graupius), Dickinson College Commentaries: https://dcc.dickinson.edu/tr/tacitus-agricola/36
12. Strabo, *Geography* 3.3.6 (Lusitanians), on LacusCurtius: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Strabo/3C*.html
13. Strabo, *Geography* 4.5.2 (British dogs), on LacusCurtius: https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Strabo/4E*.html
14. "Falx", Wikipedia (Trajan's Column, the Adamclisi monument, Roman armour changes): https://en.wikipedia.org/wiki/Falx
15. English Heritage, "History of Maiden Castle" (sling-stone pits): https://english-heritage.org.uk/visit/places/maiden-castle/history
16. "Gaesatae", Wikipedia, summarising Polybius 2.28 to 30 on Telamon: https://en.wikipedia.org/wiki/Gaesatae
17. "Balearic slinger", Wikipedia, citing Strabo, Diodorus, Livy and Florus: https://en.wikipedia.org/wiki/Balearic_slinger

Sources 6, 14, 16 and 17 are encyclopedia summaries of the ancient texts; I checked the primary text directly for the others.
