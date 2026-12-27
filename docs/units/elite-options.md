# Elite units: options

Status: **picked.** Eric, Dec 26: "All four picks: A, D, G and J, one per general. Horse archers come last, they need a new rule." So Long Bolts, Whistling Bows, Sealed Men and the Mourned, and each general may lead one elite unit. They stand in `src/data/units.ts` (issue #359, step 2). The numbers there have been tuned since: `docs/sim-spec.md` has the measurements. The rest of this page is what Eric chose from.

One new unit for each faction, that only a city with a forge of level 2 can train.

## Pick here

| Pick | Faction | Unit | In one line |
|---|---|---|---|
| **A** | Aquilar | **Long Bolts** | Bridge builders with bolt shooters. They kill at 210 m what nobody can kill up close. |
| **D** | Tallas | **Whistling Bows** | Horse archers. The captain shoots an arrow that screams, and all shoot where it goes. |
| **G** | Almadena | **Sealed Men** | Men wholly in iron. Foot can hardly hurt them. Heavy horse rides them down. |
| **J** | Morivik | **The Mourned** | Their funeral was held before they left. They break the best foot there is, once. |

**These four are my recommendation.** One shoots, one hunts, one stands, one breaks.

![The four, close up and from the drone](elite-silhouettes.svg)

**In tests,** one of them in place of an ordinary unit of about the same coin moved its army from about 50 wins in 100 to about 59. That is a help, not a decision. More in "What I measured".

**The idea behind them:** each elite is what its people already do best, taken one step too far. Its weakness goes one step too far as well. So you know at once what it is for, and how to kill it.

### Four questions

1. **Which letter for each faction?** Three options each, in the table below.
2. **How rare?** I suggest one rule: ***each general may lead one elite unit.*** With three generals that is three in the whole faction. Price alone does not hold: when I gave the computer an army with four to six of them for the same coin, three of the four factions won 71 battles of 72 ("How rare").
3. **Whistling Bows are the horse archers you put off on Dec 22. Now?** They are the only one of my four that needs a new battle rule. If not now, Sixty Winters (E) needs none.
4. **Does Morivik need a forge for its elite?** The Mourned carry almost no metal. I suggest they ask for a forge like everyone else, but only 3 arms and no armor, so that one raid pays for them.

---

## All twelve

| | Unit | Kind | Beats | Beaten by | New work |
|---|---|---|---|---|---|
| | **Aquilar: order and engineering** | | | | |
| **A** | **Long Bolts** | Shoots far | Archers of any kind, slow foot in the open | Any horse, the Legion | New look, new machine |
| B | Eagle Keepers | Steadies friends | Most foot, one at a time | Sun Axes, horse, the fall of the eagle | New look, one rule |
| C | Flood Riders | Crosses deep water | Light foot, light horse | Legions, Warbands, shield walls | New look, one hard rule |
| | **Tallas: the horse** | | | | |
| **D** | **Whistling Bows** | Shoots and rides | Armored horse, levies, slow foot | Legions, phalanx, foot archers | New look and motion, one rule |
| E | Sixty Winters | Phalanx of old men | Nearly any foot from the front | Its flank, arrows, time | New look |
| F | Far Shields | Rides, then stands | Horse, light foot | Heavy foot | New look, two rules |
| | **Almadena: armor** | | | | |
| **G** | **Sealed Men** | Cannot be broken by foot | Nearly all foot head on, all archers | Heavy horse, clubs, two units at once | New look |
| H | Tall Shadows | Camels that frighten horses | Heavy foot in the flank | Phalanx, Warbands, spears | New animal, one rule |
| I | Tar Hands | Throws fire | Anything packed tight, once | Everything after the fourth jar | New look, one rule |
| | **Morivik: nerve** | | | | |
| **J** | **The Mourned** | Breaks lines | The best armored foot | Phalanx, any two units that work together | New look, one new swing |
| K | Heartwood Bows | Yew bows that go through armor | Archers, armor at range | Whatever reaches it | New look |
| L | Storm Wheels | Chariots | Loose foot, archers | Spears, rough ground | New body, two rules |

![The eight others](elite-others.svg)

*Eagle Keepers to Storm Wheels are drawn here only so that you can tell them apart. They are sketches, not a style.*

## How the four fight each other

One unit against one, 20 duels each. The row's wins:

| | Bolts | Whistling | Sealed | Mourned |
|---|---|---|---|---|
| **Long Bolts** | | 20 | 9 | 0 |
| **Whistling Bows** | 0 | | 14 | 2 |
| **Sealed Men** | 11 | 6 | | 4 |
| **The Mourned** | 20 | 18 | 16 | |

The Mourned win these duels and are badly cut up afterward: 27 to 37 of 54 men fall. Against ordinary troops the order turns over. A Legion walks through the bolts. Ward Shields stop the Mourned. Lances ride down the Sealed Men.

**Why the four together make better wars:** when you hear which elite is on the road, you know which of your own units to send for, and it is a different one each time.

- **Before the war,** each elite asks its faction for something it lacks. Aquilar and Tallas need Almadena's tin. Almadena needs somebody's copper for its armor. Morivik needs a handful of iron it does not have.
- **On the map,** the forge that makes them is one city. Take it and they stop coming, and what is lost cannot be replaced.
- **In battle,** each has a moment. Bolts own the first two minutes, the Whistling Bows the time before the lines meet, the Mourned one charge, the Sealed Men the last ten minutes.

## How rare

**Sensible: one in an army.** I tried more:

| In place of ordinary units | Aquilar | Tallas | Almadena | Morivik |
|---|---|---|---|---|
| None | 49% | 43% | 52% | 56% |
| One | 56% | 57% | 64% | 58% |
| Two | 56% | 75% | 77% | 50% |
| All the paid foot of the line (four to six) | 96% | 63% | 100% | 100% |

*Battles won against the three other plain armies. 96 battles for each number in the first two rows, 48 in the third, 24 in the last. Margins: about 10, 14 and 20 points. For about the same coin: up to 175 less and 280 more. Metal is not counted.*

So a player who fields mostly elites would win nearly everything, and coin does not stop him. What holds them back, from weak to strong:

- **Coin:** 305 to 565, like other good troops. No limit at all.
- **Metal:** holds back Morivik and Aquilar. It does not hold back Tallas: 8 bronze is 2 tin, and with open roads Tallas gets 35 to 45 tin in 24 turns.
- **Men:** 76 to 108 out of the region's pool, about half of what a capital of size 4 has at any time.
- **Turns:** I suggest 4, a whole year. The best foot takes 3. And one at a time in each city, so a capital that trains three units at once trains one elite and two others.
- **Place:** only a city with a forge of level 2. If it falls, it drops a level, and the elite can neither be trained nor filled up again until it is back.
- **The rule:** each general may lead one. An army under a captain has none. A city may keep the one it trained until a general fetches it.

If you prefer two for each general, Sealed Men and Whistling Bows should be made a little weaker.

---

## Aquilar

### A. Long Bolts (recommended)

*They built the bridge at noon. At dusk they turned its winches on the far bank.*

- **Role:** missiles that decide. 48 men, each with a small bolt shooter wound by hand and rested on a post. Slow to load, very long reach, and armor does not stop it.
- **How it feels to command:** you set a line in the first minute and then guard it for the rest of the battle. The enemy has to come to you, over 210 m. Every arrow on the field falls short of you. The question all battle is what stands in front of them.
- **Beats:** Archers, Shade Bows, Skirmishers and Whistling Bows, clearly. It bleeds everything slow that walks up to it over open ground: Ward Shields lose 49 of 92 men, Sun Axes 30 of 50, Sealed Men 24 of 38. Medium foot often does not get there at all.
- **Beaten by:** every horse in the game, at once: a unit of riders needs half a minute. The Legion, whose shields hold. Any foot that arrives whole. It cannot run (3.6 m/s) and cannot fight.
- **Silhouette:** a row of dark crossbars on posts, with blue men bent behind them. No other unit in the game has a straight dark line in front of it.
- **Art and Render have to make:** the machine and its post, a winding motion and a shooting motion at the post, a heavier bolt in the air. **Sim:** no new rule. One thing to repair first, see "One finding for the Sim agent".
- **Metal:** 8 arms, 4 bronze. The bronze is the pair of round washers that hold the twisted cords. So Aquilar, which never needed a road to anyone, now needs Almadena's tin.
- **History:** Romans under Caesar at Avaricum watched one machine shoot man after man at the same gate [1]. Heron of Alexandria, first century, describes a bolt shooter one man spans with his belly [2]. A small frame of the first century, with holes of 45 mm, came out of the river at Xanten in 1999 [3]. Bronze washers of a larger one were found at Ampurias [4]. A whole unit with hand-spanned shooters is my step beyond the sources: legions had them by the dozen, not by the fifty.
- **Risk:** it can make battles passive, if the best plan is to sit behind them. The slow loading and the 22 bolts a man are there against that. And it stands close to siege engines, if those ever come.

### B. Eagle Keepers

*There is one eagle. Forty have died holding it, and it has never touched the ground.*

- **Role:** foot that steadies the line. 52 picked men round the eagle. Friends within 60 m hold longer. If the Keepers break, the whole army feels it.
- **How it feels to command:** you carry your best thing into the worst place, and then cannot take your eyes off it.
- **Beats:** most foot one at a time. **Beaten by:** Sun Axes, Citizen Horse, Lances and Kiln Riders in the side.
- **Silhouette:** one gold eagle on a tall pole over a red block.
- **To make:** the eagle and its bearer (banners exist). **Sim:** one rule, courage for friends nearby, and the shock when it falls.
- **Metal:** 6 arms, 6 armor. **History:** the eagle bearer of the Tenth jumped into the surf and shouted at the others to follow unless they wished to betray the eagle [5].
- **Risk:** it is a better Legion, so it is the least new of the three. An army has one by nature.

### C. Flood Riders

*The bridge was down, so nobody watched the river.*

- **Role:** horse that swims a river in full armor and comes out in order. 32 riders.
- **How it feels to command:** the river on your flank stops being the edge of the battle.
- **Beats:** Torcbearers and light foot, light horse. **Beaten by:** Legions, Warbands, Ward Shields, Palm Shields, Lances.
- **Silhouette:** a wedge of blue riders, wet and shieldless on the far bank, where no horse should be.
- **To make:** swimming horses. **Sim:** deep water that one type may cross, and a computer general that expects it. That is the hard part.
- **Metal:** 6 arms, 6 armor. **History:** the Batavians crossed the Rhine with arms and horses without breaking their formation [6]. Dio tells the same of the Danube [7].
- **Risk:** on a field without a river it is only good horse. Most fields have none.

---

## Tallas

### D. Whistling Bows (recommended)

*The captain's arrow screams. Where it lands, thirty more are already on the way.*

- **Role:** a missile unit that hunts. 36 archers on horseback, 90 m, who never stand still.
- **How it feels to command:** you point at one unit and it starts to die, and it cannot do anything about it. The skill is to pick the right one, and not to be caught against a wood, a wall or a river. The scream is something you hear: the first arrow tells both sides who is next.
- **Beats:** Kiln Riders and Sealed Men, who are too slow to catch them, Dust Riders, Hide Shields. About even with Sun Axes, Palm Shields, Quarry Swords and Warbands.
- **Beaten by:** foot archers, who shoot farther and steadier (Shade Bows above all). Legions with their shields. Any fast horse that gets hold of them.
- **Silhouette:** a loose half circle of black riders with dust behind it, always moving. Every other unit in the game is a block.
- **Art and Render have to make:** a riding bowman who can turn in the saddle and shoot backward, and the sound of the whistling arrow. **Sim:** one rule, "shoot while riding and keep away", and foot that does not chase them.
- **Metal:** 8 bronze, no iron. Their arrowheads are cast bronze with three edges. So Tallas needs tin for them too, and iron takes nothing over.
- **History:** Modu, who made himself lord of the steppe in 209 BC, taught his men to shoot at whatever his whistling arrow hit, and killed the ones who hesitated [8]. Bronze arrowheads with three edges were still in use with the Parthians in the first century [9].
- **Risk:** horse archers are the classic unit nobody enjoys fighting against. That is why they are few, have only 30 arrows, and lose to plain foot archers.

### E. Sixty Winters

*None of them is under sixty. None of them has ever lost.*

- **Role:** a phalanx of 48 veterans, who do not run.
- **How it feels to command:** you put them down like an anvil and stop worrying about that part of the line.
- **Beats:** nearly every foot unit from the front. **Beaten by:** arrows, anything in the side or back, and time: they walk.
- **Silhouette:** a small black square with white beards and spears, still while all else moves.
- **To make:** white beards, long spears (both nearly there). **Sim:** nothing.
- **Metal:** 5 arms, 5 bronze. **History:** the Silver Shields of Alexander's wars. Plutarch says many were seventy and none under sixty, and that they broke the younger phalanx in front of them [10]. Diodorus tells the same [11].
- **Risk:** it is a better Ward Shields, and it makes Tallas's foot the star of the horse people. **The safe choice if you want no new rule.**

### F. Far Shields

*They arrive as horsemen. You fight them as a wall.*

- **Role:** a phalanx that rides to the place where it is needed and gets off.
- **How it feels to command:** a wall you can put anywhere in a minute.
- **Beats:** all horse, light foot. **Beaten by:** Torcbearers, Sun Axes, Warbands.
- **Silhouette:** shields in front, riderless horses behind.
- **To make:** getting on and off, horses held behind. **Sim:** two rules, and horses that can be driven off.
- **Metal:** 10 bronze. **History:** the *dimachae*, Macedonian horsemen who also fought on foot, with a servant to hold the horse [12].
- **Risk:** the most work on this page for the least visible gain.

---

## Almadena

### G. Sealed Men (recommended)

*The smith closes them in at dawn. Only he can let them out.*

- **Role:** foot that holds. 38 men in iron from head to foot, no shield, no cloth, no face.
- **How it feels to command:** you give one order and it takes four minutes to happen (2.8 m/s at best). They go through archers and ordinary foot like a door closing. Then you see riders on the hill, and there is no time to turn round.
- **Beats:** nearly every foot unit that meets them head on, Ward Shields and Torcbearers too, and every archer: 120 of them together kill 5.
- **Beaten by:** heavy horse, Cornel Lances and Kiln Riders. The clubs of the Mourned. Two units at once: with a Legion in front and Citizen Horse at the side they lost 20 of 20, and killed 13. Against a Legion or Palm Shields alone nobody wins, they stand and hammer until dark.
- **Silhouette:** three rows of bright pillars, no shields, no color but one sun on the chest. The only unit that shines.
- **Art has to make:** one new figure, a closed suit and a pot helm with holes, and a stiff walk. **Sim:** no new rule.
- **Metal:** 8 armor, 4 arms. Armor takes iron and bronze, so Almadena needs copper from its neighbors to make them.
- **History:** the *crupellarii*, AD 21, men in a whole covering of iron. Tacitus says they were clumsy at giving blows and could not be got at with them. The legionaries broke them open with axes and picks, or pushed them over with poles and left them lying [13].
- **Risk:** against a Legion they can stand for ten minutes with no result, which is dull to watch. And they are close to Sun Axes in kind, only better man for man. Sun Axes keep their place because any city can train them, at any number, and they walk and run faster.

### H. Tall Shadows

*The horses smelled them before we saw them.*

- **Role:** 22 riders on armored camels. Horses shy away from them.
- **How it feels to command:** you ride at the enemy's horse and it is already leaving.
- **Beats:** Sun Axes, Kiln Riders; with the rule, horse of every kind. **Beaten by:** phalanx, Warbands, Palm Shields.
- **Silhouette:** head and shoulders above every rider on the field.
- **To make:** a camel, its walk and its armor: the largest art job here. **Sim:** one rule, horses that shy.
- **Metal:** 10 armor, 5 arms. **History:** Herodian has riders in mail on dromedaries with long spears, and the Romans strewing iron spikes against their soft feet [14]. Whether the camels themselves wore armor is disputed [15].
- **Risk:** it would close Almadena's one gap, horse, and leave the best-armored army with no hole. That is why I do not recommend it, although it looks best on a poster.

### I. Tar Hands

*You smell it first. Then somebody lights it.*

- **Role:** 40 men who throw burning jars of tar, 45 m, four each.
- **How it feels to command:** four throws in the whole battle. You wait and wait and then spend them.
- **Beats:** anything that stands packed: phalanx, shield walls, Sealed Men. **Beaten by:** everything once the jars are gone.
- **Silhouette:** black smoke, before you see any man.
- **To make:** fire, smoke, burned ground. **Sim:** one rule, fire that stays on the ground, and units that will not walk into it.
- **Metal:** 4 arms, 4 armor. **History:** at Samosata burning *maltha* stuck to Lucullus's soldiers and burned them in their armor [16]. The tar springs at La Brea have been used for thousands of years [17].
- **Risk:** without the fire rule it does nothing: in my tests it killed 5 men a battle.

---

## Morivik

What does a people make precious that has no metal? I tried three answers: its people's word (J), its wood (K), and its craft with horses (L).

### J. The Mourned (recommended)

*Their funeral was held before they left. Nobody is waiting for them.*

- **Role:** a breaker of lines. 54 men with no shield and hardly any armor, swinging clubs of yew and whalebone with both hands. A beak of iron from the beach is on the end.
- **How it feels to command:** one throw of the dice. You choose the best unit the enemy has, keep them behind a hill or a Warband until the right moment, and let go. They will not come back, and that is agreed.
- **Beats:** the best foot in armor: Sun Axes, Torcbearers, Palm Shields, Sealed Men. Also Kiln Riders. A Legion too, but then only 9 of the 54 are left.
- **Beaten by:** the phalanx of the Ward Shields, 17 times of 20. Any pair that works together: Legion and Archers, Palm Shields and Shade Bows, Clan Riders and Archers each beat them 20 of 20. Even with Warbands and Lances.
- **Silhouette:** bodies painted white and black, running, in no order, in the middle of a golden army.
- **Art has to make:** the paint, the club, a swing with both hands from over the head. **Sim:** no new rule.
- **Metal:** 3 arms, no armor, no bronze. The precious thing is 54 grown people, and their word.
- **History:** Caesar met 600 sworn men who shared the fate of their leader or killed themselves, and says that in living memory nobody had refused [18]. Tacitus tells of the Harii, who blacken shields and bodies and fight at night like an army of ghosts [19]. Whaling villages on the northwest coast had iron blades before any ship came, probably from wreckage on the drift from Asia [20]. Pacific yew was the wood for clubs, wedges and bows [21].
- **Invented, not borrowed:** the funeral, the paint and the name are made up for Morivik, after Caesar's and Tacitus's peoples and the orca of its banner. They are not the custom of any nation of the coast, and Art should keep it that way.
- **Risk:** a bad charge throws away a year of waiting. That is the point, but it can feel cruel. An idea on top, if you like it: they cannot be refilled, because each was mourned only once.

### K. Heartwood Bows

*One tree, three hundred winters, four bows.*

- **Role:** 44 archers with man-high bows of yew that go through armor at 185 m.
- **How it feels to command:** like Archers, but the enemy cannot ignore them.
- **Beats:** other archers, armor at a distance. **Beaten by:** whatever reaches them.
- **Silhouette:** bows taller than the men.
- **To make:** the bow. **Sim:** nothing.
- **Metal:** 5 arms, for the points. **History:** some forty long bows of the fourth century came out of the bog at Nydam [22], with narrow points of the kind made against armor [23].
- **Risk:** it stands too close to Long Bolts. Take K only if you do not take A.

### L. Storm Wheels

*He runs along the pole, throws, and is back before the horses know it.*

- **Role:** 16 chariots with a driver and a fighter who jumps down.
- **How it feels to command:** a drive-by, then a sudden fistfight, then gone.
- **Beats:** loose foot, archers. **Beaten by:** spears, woods, slopes, rivers.
- **Silhouette:** wheels.
- **To make:** a chariot with two horses and two men. **Sim:** its turning, and getting off and on.
- **Metal:** 4 arms. **History:** Caesar in Britain: they run along the pole and stand on the yoke, and join the speed of horse to the firmness of foot [24].
- **Risk:** you put chariots off until after v1, and I found no reason to go against that. As a plain type with today's rules they lost every duel I tried against line units.

**The short read ends here.** What follows is for the agents who build it.

---

## First numbers

In the form of `src/data/units.ts`. Coin and grain follow the formula in [costs.md](costs.md), manpower at two for each picked man on foot and three for each rider. **All metal numbers and turns are guesses**: about 1 for every 10 men on foot or 5 riders, armor twice for the Sealed Men.

**The four**

| Unit | Men | Coin | Grain | Manpower | Metal | Turns |
|---|---|---|---|---|---|---|
| Long Bolts | 48 | 305 | 5 | 96 | 8 arms, 4 bronze | 4 |
| Whistling Bows | 36 | 565 | 15 | 108 | 8 bronze | 4 |
| Sealed Men | 38 | 405 | 4 | 76 | 8 armor, 4 arms | 4 |
| The Mourned | 54 | 430 | 6 | 108 | 3 arms | 4 |

**The others**

| Unit | Men | Coin | Grain | Manpower | Metal | Turns |
|---|---|---|---|---|---|---|
| Eagle Keepers | 52 | 520 | 6 | 104 | 6 arms, 6 armor | 4 |
| Flood Riders | 32 | 565 | 13 | 96 | 6 arms, 6 armor | 4 |
| Sixty Winters | 48 | 405 | 5 | 96 | 5 arms, 5 bronze | 4 |
| Far Shields | 48 | 420 | 5 | 144 | 10 bronze | 4 |
| Tall Shadows | 22 | 505 | 9 | 66 | 10 armor, 5 arms | 4 |
| Tar Hands | 40 | 250 | 4 | 80 | 4 arms, 4 armor | 4 |
| Heartwood Bows | 44 | 280 | 5 | 88 | 5 arms | 4 |
| Storm Wheels | 16 | 290 | 7 | 48 | 4 arms | 4 |

```ts
bolts: { key: 'bolts', label: 'Long Bolts', cls: 'archer', rad: 0.4, reach: 1.15, sp: 1.8, rk: 2.2, walk: 2, men: 48, files: 24, run: 3.6, atk: 5, dsk: 3, arm: 4, shd: 0, chg: 1, mor: 11, disc: 0.85, mis: { atk: 15, ap: true, range: 210, ammo: 22, reload: 7, hs: 30, kind: 1 }, val: 1.06 },
whistle: { key: 'whistle', label: 'Whistling Bows', cls: 'archer', rad: 0.95, reach: 1.9, sp: 2.4, rk: 3.2, walk: 3, mounted: true, files: 12, men: 36, run: 9, atk: 7, dsk: 4, arm: 3, shd: 0, chg: 4, mor: 12, disc: 0.7, mis: { atk: 10, ap: true, range: 90, ammo: 30, reload: 3.6, hs: 27, kind: 0 }, val: 2.17 },
sealed: { key: 'sealed', label: 'Sealed Men', cls: 'inf', rad: 0.4, reach: 1.15, sp: 1.15, rk: 1.35, walk: 1.7, men: 38, files: 13, run: 2.8, atk: 11, dsk: 6, arm: 16, shd: 0, chg: 2, mor: 17, disc: 0.8, val: 1.47 },
mourned: { key: 'mourned', label: 'The Mourned', cls: 'inf', rad: 0.4, reach: 1.15, sp: 1.15, rk: 1.35, walk: 2.4, men: 54, files: 18, run: 5.4, atk: 18, dsk: 7, arm: 1, shd: 0, chg: 16, mor: 22, disc: 0.5, val: 1.83 },
eagle: { key: 'eagle', label: 'Eagle Keepers', cls: 'inf', rad: 0.4, reach: 1.15, sp: 1.15, rk: 1.35, walk: 2.1, men: 52, files: 15, run: 4.2, atk: 10, dsk: 8, arm: 8, shd: 5, chg: 5, mor: 18, disc: 1, val: 1.58 },
flood: { key: 'flood', label: 'Flood Riders', cls: 'cav', mounted: true, rad: 0.95, reach: 1.9, sp: 2.4, rk: 3.2, walk: 3, men: 32, files: 10, run: 7.8, atk: 10, dsk: 6, arm: 6, shd: 4, chg: 10, mor: 15, disc: 0.85, val: 2.31 },
sixty: { key: 'sixty', label: 'Sixty Winters', cls: 'inf', rad: 0.4, reach: 1.15, sp: 1.15, rk: 1.35, walk: 2, men: 48, files: 16, run: 3.6, atk: 9, dsk: 8, arm: 5, shd: 4, chg: 3, mor: 19, disc: 1, special: 'phalanx', val: 1.41 },
farsh: { key: 'farsh', label: 'Far Shields', cls: 'inf', rad: 0.4, reach: 1.15, sp: 1.15, rk: 1.35, walk: 3, men: 48, files: 12, run: 7.5, atk: 9, dsk: 6, arm: 5, shd: 5, chg: 3, mor: 14, disc: 0.85, special: 'phalanx', val: 1.4 },
shadow: { key: 'shadow', label: 'Tall Shadows', cls: 'cav', mounted: true, rad: 1, reach: 2.1, sp: 2.4, rk: 3.2, walk: 3, weight: 'heavy', men: 22, files: 8, run: 6.4, atk: 9, dsk: 7, arm: 12, shd: 2, chg: 7, mor: 15, disc: 0.8, val: 2.5 },
tar: { key: 'tar', label: 'Tar Hands', cls: 'skirm', rad: 0.4, reach: 1.15, sp: 2.3, rk: 2.6, walk: 2.3, men: 40, files: 20, run: 4.8, atk: 6, dsk: 4, arm: 6, shd: 0, chg: 2, mor: 12, disc: 0.6, mis: { atk: 18, ap: true, range: 45, ammo: 4, reload: 5, hs: 16, kind: 1 }, val: 0.87 },
yew: { key: 'yew', label: 'Heartwood Bows', cls: 'archer', rad: 0.4, reach: 1.15, sp: 1.5, rk: 1.7, walk: 2.1, men: 44, files: 22, run: 4.6, atk: 6, dsk: 4, arm: 2, shd: 0, chg: 3, mor: 12, disc: 0.6, mis: { atk: 9, ap: true, range: 185, ammo: 24, reload: 7, hs: 36, kind: 0 }, val: 1.15 },
wheels: { key: 'wheels', label: 'Storm Wheels', cls: 'cav', mounted: true, rad: 1.4, reach: 2.3, sp: 4, rk: 5, walk: 3, weight: 'heavy', men: 16, files: 6, run: 9, atk: 11, dsk: 6, arm: 4, shd: 2, chg: 12, mor: 14, disc: 0.5, val: 2.37 },
```

## What I measured

In a scratch copy of the battle, with these types added in memory. The computer commands both sides, sides are swapped every other battle, flat ground, no arms or armor from #359. **A player is not the computer:** he will use them better, and he will also hunt them better.

**Whole armies.** One elite takes the place of one ordinary unit: Long Bolts for Archers, Whistling Bows for Dust Riders, Sealed Men for Sun Axes, the Mourned for Torcbearers. 32 battles in each field, the same 32 seeds for "without" and "with". Percent won, margin about 17 points.

| Without, then with | Aquilar | Tallas | Almadena | Morivik |
|---|---|---|---|---|
| **Aquilar** with Long Bolts, against | | 53, 34 | 41, 81 | 53, 53 |
| **Tallas** with Whistling Bows, against | 47, 41 | | 41, 75 | 41, 56 |
| **Almadena** with Sealed Men, against | 59, 63 | 59, 72 | | 38, 56 |
| **Morivik** with the Mourned, against | 47, 47 | 59, 69 | 63, 59 | |

- **How the numbers came about:** I set them in several rounds. In the last one I made Long Bolts, Sealed Men and the Mourned stronger, because a first run on these same seeds (24 to 32 battles in each field) showed no gain at all over the units they replace. The table is a new run with the final numbers, but it is not a blind test, so take the gains as a little flattering.
- The clear gains are Long Bolts and Whistling Bows against Almadena, the slow army. That fits what they are for.
- Long Bolts against Tallas, the horse people, may even hurt. That fits too.
- **The Mourned show no gain I can prove.** They kill 38 to 43 men and lose 41 to 50. The computer throws them at whatever is in front. Their worth is in the choice, and only you can try that.
- In a battle an elite kills 23 to 47 men, about as many as a good unit of today.

**Both sides with their elite,** 16 battles each, margin about 24 points: Tallas won 30 of 48, Aquilar and Morivik 24, Almadena 18.

**One against one,** 20 duels each, wins of the elite, in brackets the draws after ten minutes:

| Against | Long Bolts | Whistling Bows | Sealed Men | The Mourned |
|---|---|---|---|---|
| Heavy Infantry (Legion) | 0 | 0 | 3 (17) | 15 |
| River Marines | 19 | 5 | 17 (3) | 20 |
| Citizen Horse | 0 | 7 | 10 | 14 |
| Torcbearers | 12 | 8 | 20 | 19 |
| Warband | 8 (1) | 10 (1) | 15 (3) | 11 |
| Clan Riders | 0 | 5 | 16 | 16 |
| Ward Shields | 10 | 1 | 20 | 3 |
| Cornel Lances | 0 | 7 | 3 (1) | 12 |
| Hinge Guards | 17 (1) | 7 (1) | 18 (2) | 19 |
| Hide Shields | 20 | 13 | 20 | 19 |
| Dust Riders | 0 | 16 | 18 | 20 |
| Sun Axes | 15 | 10 (1) | 20 | 17 |
| Palm Shields | 17 | 12 (1) | 6 (14) | 19 |
| Quarry Swords | 17 | 11 | 20 | 20 |
| Kiln Riders | 2 (1) | 20 | 4 | 19 |
| Archers | 20 | 9 | 20 | 20 |
| Shade Bows | 20 | 3 | 20 | 20 |
| Skirmishers | 20 | 9 | 20 | 20 |

**Against two at once,** 20 duels each: Sealed Men lost all against Legion with Citizen Horse and all against Warband with Clan Riders, and won all against two Archers. The Mourned lost all against Legion with Archers, Clan Riders with Archers, and Palm Shields with Shade Bows, and won 19 against two Archers.

**Does an elite make a present unit useless?** I do not think so, as long as there is one for each general. It fills one place of twenty, one city can make it, and it takes a year. With no limit the answer is yes: see "How rare".

**What is rough or a guess**

- **Whistling Bows** ran on a rough rule of my own for shooting while riding. The Sim's real one will give other numbers.
- **Eagle Keepers** with a rough rule for courage nearby: 23 of 48 won against the three plain armies, no gain. **Tall Shadows** with a rough rule for shying horses, in place of Kiln Riders: 32 of 48 won, against 50 of 96 without, and 66 to 83 kills a battle. That is the strongest single unit on this page, and one more reason for caution.
- **Sixty Winters, Far Shields, Flood Riders, Heartwood Bows, Tar Hands:** 12 battles against each army only, no clear gain or loss. Storm Wheels: a few duels only. Fire, swimming and getting off a horse were not tested at all.
- Not tested: hills, woods, walls, rain, tired men, and the new arms and armor for present troops.
- How anything feels. That is yours to judge.

## One finding for the Sim agent

A missile is judged at the place where it falls below 1.8 m. A fast, flat one is still several meters short of its man there, and misses. The same unit of Long Bolts killed 5 men of a Legion in 90 seconds at a missile speed of 60, 6 at 40 and 21 at 30. All numbers here use 30. If the Sim repairs this, the bolts can fly as flat as they should, and their numbers have to be measured again.

## Build work

| Unit | Sim | Render and Art | Size |
|---|---|---|---|
| Long Bolts | The repair above | Machine on a post, winding, shooting, bolt | Medium |
| Whistling Bows | Shoot while riding, keep away, foot that does not chase, the computer's use of them | Riding bowman, shooting backward, whistle | Large |
| Sealed Men | None | One figure, stiff walk | Small |
| The Mourned | None | One figure with paint, club, two-handed swing | Small |
| All four | A flag for "elite", and the limit in an army if you want one | Unit card and banner mark | Small |

**A sensible order:** Sealed Men and the Mourned first, they need no rule and are each other's opposite. Then Long Bolts. The Whistling Bows last.

The contract would need, from the Lead: a mark that a type is an elite and needs a forge of level 2, and arms and armor in `UnitCost`. An elite should not take the extra arms or armor that present troops can get (#359, part A): it is already wearing the best there is.

## Sources

1. Caesar, *Gallic War* 7.25: [livius.org](https://www.livius.org/sources/content/caesar/caesar-on-the-siege-of-bourges)
2. The *gastraphetes*, after Heron of Alexandria: [Wikipedia](https://en.wikipedia.org/wiki/Gastraphetes). The later hand-held form: [Wikipedia](https://en.wikipedia.org/wiki/Carroballista). Vitruvius on their proportions, book 10: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Vitruvius/10*.html)
3. The dart shooter of Xanten-Wardt: [MDPI Engineering Proceedings](https://www.mdpi.com/2673-4591/96/1/9)
4. Finds of torsion engines and their washers: [Wikipedia](https://en.wikipedia.org/wiki/Torsion_siege_engine)
5. Caesar, *Gallic War* 4.25: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Caesar/Gallic_War/4*.html)
6. Tacitus, *Histories* 4.12: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Tacitus/Histories/4A*.html)
7. Cassius Dio 69.9: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Cassius_Dio/69*.html)
8. Modu, after Sima Qian, *Shiji* 110: [Wikipedia](https://en.wikipedia.org/wiki/Modu_Chanyu)
9. Parthian arrowhead: [Metropolitan Museum](https://www.metmuseum.org/art/collection/search/326487). I saw this only as a search result, the page itself did not open.
10. Plutarch, *Eumenes* 16: [Scaife/Perseus](https://cts.perseids.org/read/greekLit/tlg0007/tlg041/perseus-eng2/16.1-16.6)
11. Diodorus 19.41: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Diodorus_Siculus/19B*.html)
12. [Wikipedia, Dimachae](https://en.wikipedia.org/wiki/Dimachae)
13. Tacitus, *Annals* 3.43 to 3.46: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Tacitus/Annals/3C*.html)
14. Herodian 4.15: [livius.org](https://www.livius.org/sources/content/herodian-s-roman-history/herodian-4.15/)
15. [Cataphract camels, warhistory.org](https://warhistory.org/2015/11/08/cataphract-camels/)
16. Pliny, *Natural History* 2.108. Compare Cassius Dio 36.1 on naphtha at Tigranocerta: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Cassius_Dio/36*.html)
17. [University of California Museum of Paleontology](https://ucmp.berkeley.edu/quaternary/labrea.php)
18. Caesar, *Gallic War* 3.22: [LacusCurtius](https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Caesar/Gallic_War/3*.html)
19. Tacitus, *Germania* 43: [Pomona College](https://pages.pomona.edu/~cmc24747/sources/germania.htm)
20. Iron blades at Ozette: [University of Washington Libraries](https://content.lib.washington.edu/cmpweb/exhibits/makah/tools.html). That the iron drifted from Asia is probable, not proven.
21. [Wikipedia, Taxus brevifolia](https://en.wikipedia.org/wiki/Taxus_brevifolia)
22. [Wikipedia, Longbow](https://en.wikipedia.org/wiki/Longbow)
23. [Wikipedia, Bodkin point](https://en.wikipedia.org/wiki/Bodkin_point)
24. Caesar, *Gallic War* 4.33: same page as 5
