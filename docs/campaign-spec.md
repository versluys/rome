# Campaign spec

Owned by the Campaign agent. Every rule of the campaign in plain words. A rule changes here first, then in the tests (`tests/campaign/`), then in the code (`src/campaign/`).

The state, the orders and the engine's surface are the contract in `src/shared/campaign.ts`. The rules draw nothing: the map and the panels read the state and change it only by orders.

**What is built so far: spirals 0 to 2, a first slice of the tin road of spiral 3, and two slices of the ships of spiral 5: warships, and metal by ship** (see "The tin road", "Ships" and "Metal by ship"). A new game, marching, seasons, the fog of war, ground that armies hold, battles, whoever loses runs, capitals and towns with garrisons, splitting and joining armies, coin, grain and men, founded towns, buildings, cities that grow, paved roads, and stewards who run the other three factions, each with a war aim of its own. Nothing but copper, tin and bronze is traded. The campaign has no end, also not when a faction has nothing left.

## What holds for every rule

- **It repeats exactly.** The same seed and the same orders give the same campaign on every browser. The engine keeps nothing between calls, so a loaded save plays on as if the player had never left.
- **Whole numbers.** The state is plain JSON with whole numbers only. What an army has left of its march is kept in hundredths of a point.
- **Fixed order.** Factions go Aquilar, Tallas, Almadena, Morivik. Armies go by id, smallest first.
- **Random numbers** come from the campaign's own generator, whose state is the `rng` field. The seed of a battle on land or at sea, the storms of winter and the dates of new generals use it.
- **The fingerprint** (`hash`) sorts the keys of the state first, so it does not matter in what order a save lists them.
- **An order is obeyed or refused.** A refusal changes nothing and says why in a sentence the player can read.
- **Nothing gives a hidden army away,** nor a garrison, nor what a steward means to do. See "The fog of war".
- **No name of a town he has not found** is in any news or refusal (#291). The town's hex is then called by its region.
- **Old saves.** After a rebalance a save can hold units with more men than their type allows now. The battle cuts them to fit, so the campaign does the same whenever it reads a state (#265). A battle that was waiting in the save can then be fought and settled.
- **A save from before spiral 2** has no `economy`. It starts as in a new campaign, for the regions each faction holds now: the same coin for everybody, half-full granaries, half the men in every region, normal taxes, nobody in training.
- **A save of spiral 0** has no `garrisons`, so every capital and town stands empty. The player will notice that he can take any of them by marching in, that nobody has a second army, and that the other factions now come for him when he does. Almadena keeps the units it had. In the turn he loads, his first battle sets the others marching at once, because those saves gave them march to spend. If his army already stands on another faction's capital or town, it has to step out and in again to take it.

## A new campaign

- Turn 1 is the spring of year 1. A turn is one season (Eric, Dec 22).
- Every region belongs to the faction in `data/hex/regions-10mi.json`. Every town belongs to the faction that has its region.
- **The main army** of each faction stands at its seat, at full strength.
- **A second, smaller army** stands at the capital that borders the most regions of other factions, the bigger one of equals. The rule finds Tejon for Aquilar, Lassen for Tallas, Mammoth for Almadena and Deschutes for Morivik. It is two units of foot, one of skirmishers and one of archers, the first of each in the faction's list, with no general: 242 to 320 men. That is more than a third of any main army, so the two would fight.
- **A garrison** is in every capital, by its size in `data/hex/settlements-10mi.json`: one unit at size 3, two at 4, three at 5, and one more in a faction's seat. It is foot, archers, foot, archers in that order, the first foot and the first archers of the faction's list. That makes 82 units and 6,464 men in 54 capitals, and 27 of the garrisons have fewer than 100 men. Units are called after their capital ("Hood Foot").
- **Towns** start empty.
- The player's armies have a full march allowance. The others have none until he ends his turn.
- Whoever plays Aquilar picks an heir. The other three may not. Choices that are not allowed throw an error, because the contract gives a new game no other way to refuse.
- **Units.** Aquilar starts with the River Republic list and Morivik with the Highland Clans list, both from `ARMIES` in `src/data/units.ts`, and Almadena and Tallas with their own from `FACTION_LISTS` (#326). The table is `START_LIST` in `src/campaign/rules.ts`.
- **Names (Eric, #321).** An army is called after whoever leads it, its general or its captain (`src/campaign/commanders.ts`). On the map, in panels and on buttons that is the name alone, "General Aurelio". In sentences it is "the army of General Aurelio", and for another faction's "the Tallas army of General Theron". A general takes the next name of its faction's list and keeps it for life. The lists are the Lead's draft in `src/data/officers.ts`, for Eric to edit. An older save gets its names when it is opened; its scouting parties keep theirs.
- **The ground the player sees on turn 1** is noted as seen. See "The ground he knows".

### A divided Aquilar

#419, Phase 7. The civil war of the story (`lore/2026-12-28-chapter-one.md`) as a start of its own: `story` in the order for a new game, with an heir. The rules are in `src/campaign/story.ts`. Until it can be played to its end it is offered only at `/?story` (Eric, Dec 31). A game without it is not changed by any of this. **Every number here is the Lead's first guess.**

- **Seven sides.** Tallas, Almadena and Morivik as always. Tavian, Livara, Cassor and the council in place of Aquilar, with the regions in `docs/chapter-one-plan.md`. The player leads one heir, and the computer the other six sides.
- **Seats** are Yuba, Tejon and Moraga, and Gabriel for the council. A seat does not move to Gabriel when an heir takes it.
- **Armies.** Tavian has the whole list at 60 of 100 men. Livara has 7 units, full and in armor from a forge. Cassor has 12 full units and 4 Span Galleys. The second army is as in any start.
- **An heir leads the main army in person** (Eric, Dec 31, #427; `src/campaign/heirs.ts`), as the general of that name: "General Tavian", and in sentences "the army of General Tavian" whoever reads it. So does the heir picked for an undivided Aquilar. The other names of the list come after, for new generals.
- **An heir does not die in battle.** The guard is lost like any other, but the heir gets away to the nearest capital the side still holds, or the nearest town, with at most 4 of the guard (`HEIR_GUARD`), and can lead an army again from there. The news says so, and says where only to the player who leads that heir. With no city left the heir is gone from the map. This is the Lead's rule, because the story still needs a beaten heir. A side is out by the same rule as before. A save from before this keeps the general it had.
- **Grain.** An heir's stores are full at the start, where a faction's are half full.
- **War and peace.** The heirs are at war with each other and with the two factions that do not back them. They have a truce of 20 turns with their backer: Tallas for Tavian, Almadena for Livara, Morivik for Cassor. Everybody is at peace with the council.
- **The council** has 8 units in Gabriel. It sends nobody out, recruits no army and wants nothing.
- **What the computer leaves alone at first.** For a year the three factions take nothing in Aquilar and no heir goes for another's seat, unless an heir has fallen. For two years nobody goes for Gabriel. The player may do all of it.
- **Winning.** An heir wins by holding Gabriel, his own seat and 14 regions, all at the same time (Eric, Jan 1). Fourteen is what an undivided Aquilar starts with. There is no other way: 27 regions without Gabriel win nothing, and nobody has to be eliminated. Gabriel has to be his own, not an ally's. Before, an heir needed 27 regions and another faction out, and a scripted player won none of 90 campaigns in ten years (`reports/campaign/heirs.md`, #419). The regions of allies count for whoever holds the claim, and who has given it up cannot win (below).

**Giving up the throne** (Eric, Dec 31, #427: "The diplomacy should have the option to have the heir give up their rights to the throne for something. Could go both ways."). `src/campaign/throne.ts`, numbers in `THRONE` (`rules.ts`).

- **In an offer between two heirs** either may give up the throne, alone or for coin, metal or passage. It ends their war at once and needs no truce. Nobody gives it up twice, and nobody who holds the claim of another can give his own away.
- **They are allies then.** The one who yields stays a side of its own, with its cities, armies and coin. Neither attacks the other, and their armies may cross each other's land. Two who have yielded to the same heir are at peace with each other too. They see for each other only when intel is in a treaty ("War, peace and envoys").
- **An ally of the player joins his wars** when the next turn begins, except against somebody it has given its word or lives from by trade. It makes no truce of its own in a war of his.
- **He names the target** (Eric, Dec 31: "You pick a city, your ally's own generals march on it."), any city in reach but his own, its own and another ally's. The order is `call`. The generals drop what else they are after, gather as for a war aim of their own, and set out when they expect to win 70 battles in 100 (`sure`). Until then the window says that they wait. He can name another city, or none, at any time.
- **Treason** (Eric, Dec 31: "This allows for more backstabbing and treason."). He need not be at war with whoever holds the city, and the ally may have given them its word. It declares war when its army is ready, and breaks its word if it has to. His own word stays whole, also in a truce with them. But whoever he sets an ally on while he has no war with them himself holds it against him for three years (`goaded`). The window says beside the cities what they would cost.
- **When he has given up his own claim,** the other asks him to come to the city it marches on. An army of his within 2 hexes of it is enough. If none comes in 8 turns, they like him less for three years. That is all it costs.
- **Winning.** The regions of his allies count among his 27. Whoever has given up the throne cannot win until he claims it again.
- **Taking it back** is a declaration of war, and a broken word that everybody remembers for three years (Eric: "Yes"). There are two ways. Under Treaties he declares it, and no army of his may stand in their land then. Or he takes Gabriel, whoever holds it (Eric, Dec 31: "I keep the button, and taking Gabriel yourself also claims the throne"). War begins with the next turn, wherever his armies stand, and the city counts at once if it wins him the campaign. The window says so on the card of the sibling, before he declares war on whoever holds Gabriel, and in red before an army marches on it. Who holds Gabriel already and then gives up the throne keeps the city, and has only the first way left. The same holds when the player ends an alliance: the ally claims the throne again. A side that is beaten is no longer an ally. The computer never takes a claim back by itself, not even when an ally of the player takes Gabriel, and two heirs of the computer do not yet yield to each other.
- **What they answer.** An heir weighs the throne like a truce, with a heavy reason against it that is lighter when the player is twice as strong or their seat is lost. One who sees no way to win offers the claim. One who is twice as strong as the player offers coin for his.

Measured with `npx tsx tests/campaign/story/throne.ts` in campaigns of 40 turns, 6 with each heir, led by a simple player. A sibling would give up the throne for nothing in 1 of 36 cases, and for coin he had in 25, the first time between turn 4 and 36. None ever offered it unasked, and they asked for his in 12 of 18 campaigns. With both siblings his allies from turn 6 he named 155 cities and they took 54, most of them in 4 to 7 turns. The rest were mostly too strong for them, or winter came first. Before an ally was bound to stay in his wars, 30 of 79 calls ended because it had made a truce of its own. That was while he could name only cities of his enemies. With all cities open, in 9 campaigns of 32 turns, he named 67 with the nearest first, 18 of them by treason, and they took 22 and 5.

**Measured** with `npx tsx tests/campaign/story/run.ts`. In 120 campaigns of 6 turns nobody fell in the first year. The armies of heirs the computer leads last for seven years without copper or iron of their own: Livara's 656 men are 410 to 736 by then, Cassor's 996 are 701 to 740. The simple scripted player keeps about as much land as he began with, as he does with a whole Aquilar, so it does not show whether an heir can win.

#### The siblings

#420, Phase 7. `src/campaign/siblings.ts` (what is done and said) and `grudges.ts` (what an heir holds against the player), numbers in `GRUDGE`, `PARLEY`, `PROMISE` and `SIBLINGS` (`rules.ts`). It rests on the parts of the story Eric decided or agreed. **Every number is a first guess.** All of it is only in a campaign with the story. The two others are the heirs the player does not lead. One who is eliminated writes, speaks and holds nothing more.

**Grudges.** Each of the two has one whole number against the player, and more is worse. It changes only when he does something, without dice.

| What | Changes it by |
|---|---|
| Yuba, where it starts | 4 between Tavian and Cassor, 2 wherever Livara is one of the two |
| He beats the heir in person, in the open or behind a wall | 3 more |
| He beats an army of theirs without the heir | 1 more |
| He takes their seat, a city or a town that was theirs from the start | 4, 2 or 1 more |
| He takes a city from the faction behind them, which was its own from the start | 1 more |
| He breaks a promise, a truce, an alliance or a treaty with them | 6 more |
| He spares the beaten heir | 3 less |
| Their army gets a free way home with it | 1 less |
| They join him | 2 less |
| He keeps his promise | 6 less |
| A truce with them runs to its end | 2 less |

It stays between -4 and 18. A town that falls with its capital is not counted again, nor is a garrison that is beaten without an army or the heir, because the city counts. A battle he loses or draws changes nothing, and neither does one at sea. It does not fade with time.

**The player never sees the number** (Eric, Dec 28). It shows as one of four tones in how they write: warm (up to 0), plain (to 7), cold (to 11), silent. Nothing that leaves the engine depends on anything finer than the tone: in a treaty each tone has one weight (2, 0, -3, -8), because the number itself would give it away in what they refuse. A test compares everything he can see and be told for every number within a tone. The saved campaign does hold the number, so whoever opens the file can read it. What he then does moves it, and the tone may change with that.

**Letters.** After an order that touched them an heir writes one letter, about the gravest thing: a broken word, a sacked city, a lost battle, or only that the tone has changed (`turned`). They also write when they were spared, when they joined, when a promise was kept, once after 4 turns to remind him of one he cannot keep yet (`promised`), and when he can (`waiting`). **Who is silent** writes once that nothing more will come, and sends his envoys home from the gate. Only `waiting` still comes then. The engine says who, when, how and why, and the words are written in the screens. It keeps the last 12 letters of each, and always the one a promise is counted from.

**After a battle** he has won against an heir in person he can speak to them there, in that turn and the next, without an envoy (`parley`). One of two things, once:

- **Spare them.** It asks nothing and ends no war. When the heir still leads an army outside the land of their side it goes home, into the nearest capital it can reach.
- **Ask them to join,** against the promise that is theirs: to strike the ruling (Cassor), a treaty with Almadena instead of conquest (Livara), to free Boran (Tavian). They then give up the throne for him and are his ally, as in "Giving up the throne". They weigh all that weighs for it in a treaty, the promise for 12 and the lost battle for 3. So beating them is not enough: the window says beforehand what speaks against it. Whoever he has broken such a promise to takes no other.

**A promise** is open until he keeps it (`honor`) or breaks it.

- **Cassor's and Tavian's** can be kept only while the player holds Gabriel.
- **Livara's** can be kept while he has a truce with Almadena. It is broken when he declares war on Almadena or takes a city that was its own from the start, also after he has kept it.
- **Once one can be kept he has 8 turns,** from the letter that says so. After that it is broken. When he can no longer keep it the time stops, and it counts anew when he can again. While he cannot, it never runs out.
- **War on the heir he promised it to** breaks it too.
- **A broken promise** is a broken word that everybody remembers for three years. The ally claims the throne again and is no longer an ally. War does not come by itself.

**The two others.** An heir is the leader with 2 regions more than the next of the three, allies counted. Two heirs at war with the leader like each other better for it (3 in a treaty), and that counts for the player too when he is one of the two. When the two the computer leads are at war, one rule decides for both, the same sum of reasons as toward the player. If both lean to it they make a truce of 8 turns against the leader, in 40 turns of 100, and drop their plans against each other. The news says so. They do not give up the throne for each other, because then neither could join the player.

**Looked at** in 12 campaigns of 40 turns, 4 with each heir, led by the simple player of `tests/campaign/story/play.ts`, who asks every beaten heir to join. Where he keeps taking cities of one sibling, that one turned cold first and then silent, in 5 campaigns, between turn 5 and 17. A brother he leaves alone stays plain for ten years. He met an heir in person seldom: he could speak to one in 6 of the 12 campaigns, and 4 joined. In one of those he took a city of Almadena two turns later, and Livara was gone again.

### No scouting party

Until Dec 24, 2026 a small Morivik army stood near the player's capital, so that he could see a chase at once. It was a stand-in until recruiting, and Eric took it out. A campaign saved before that keeps it: its steward knows it by its name ("scouting party") and leaves it where it is.

## Marching

What a step costs comes from `src/shared/march.ts` and the movement file, the same rules the map uses today: ground, roads, rivers, seasons, faction traits, passes closed in winter. The allowance is 24 points a turn.

- **As far as it goes.** An army takes the cheapest way to where it is sent and walks until the next step costs more than it has left.
- **A step dearer than a whole turn** can be taken only by a rested army and uses the whole turn. No step on today's map is that dear: the worst costs 6.1 points, in winter.
- **Rounding.** What a march costs is rounded up to a hundredth of a point, once for each order. Marching in pieces therefore never gains anything, and costs at most a hundredth more for each extra order. Saving never changes what is left.
- **Enemies in the way.** See "The ground an army holds".
- **Two friendly armies** may stand in one hex or pass through each other. They stay two armies until they are joined.
- **Only your own armies** take orders, and only for them do `reach` and `plan` answer.

### A far goal

An army sent farther than one turn keeps its goal. It walks on **at the start of the new turn**, as part of the end-turn order, after the season has changed and it has been rested. So:

- It walks by the new season's costs, and picks its way again each time, as the map does today. A pass that has closed can send it a long way round.
- It has then used most of the new turn's allowance before the player gives any order.
- `halt` drops the goal. A new march replaces it. So does being stopped by an enemy.
- When snow leaves no way at all, the army waits where it is, keeps its goal and says so. It goes on when a way opens. (The map today forgets the goal.)
- An army sent off with too little left for its next step stays where it is and starts next turn.

## The ground an army holds

Eric, Dec 23: "an enemy army on the field blocks an advancing army, not just moves out of the way. Even if its a small group. The advancing army would then attack, and force a retreat."

- **An army holds its own hex and the six around it** against its enemies, whatever its size (the Lead's first guess). Of those six only the ones it could step into itself in this season. So it holds nothing across a river without a crossing, over a cliff, or on a pass that snow has closed.
- **A march ends in the first held hex it enters.** The army keeps what it has left of its march. **Its goal is gone.** It has arrived at a choice that only the player can make: attack, or turn away. With the goal kept it would run into the same refusal every turn, and after an attack he gives a new order anyway.
- **From there** it attacks by marching at the enemy's hex, in the same turn if it has march left. Or it turns away: leaving held ground costs what the step costs. After the enemy has run, the army marches on with what it has left (Eric's pick).
- **From held ground straight into held ground** it goes only when it is sent to exactly that hex, and then it has no march left this turn. Without that anybody could creep past a blocking army with three short orders. *This is stricter than the Lead's text, which only stops it again.*
- **A march ordered at the enemy himself** goes in and attacks in one order. On its way it enters no ground that somebody else holds.
- **The way round.** An army goes round held ground when that costs at most half a turn's allowance more than the straight way (the Lead's first guess), or when it still gets where it is going this turn. The second part is there so that every hex `reach` offers is one the march gets to. Otherwise the plan leads straight up to the ground that is held and ends there, with `blockedBy`.
- **A long way round can still be taken** by sending the army to a hex on it.
- **Beside him already** with a far goal behind him, the order is refused: "The Morivik army bars the way at Yuba. Attack it, or march another way."
- **It holds for every faction**, also between two that are not at war.
- **Only enemies in sight** count in `reach`, `plan` and `holds`. An army nobody had seen stops the march when it is met.
- **`holds`** lists armies only. A garrison holds the hex of its place and no other: see "Capitals and towns".
- **An army that runs** is not stopped by held ground, only by the hexes enemies stand in.

## The fog of war

Eric, Dec 23: "Enemy armies shouldn't have their full count revealed up front. The fog of war is real." `sight` says what the player sees of every army. An army that is not in it is hidden, and no screen may show or hint at it.

| Where another faction's army stands | What the player sees |
|---|---|
| Within 3 hexes of one of his armies | `full`: its units and men |
| Within 12 hexes of one of his armies | `rough`: the banner, whose it is, its name, a size in words |
| In his land or within 4 hexes of it | `rough` |
| Anywhere else | nothing |

- **The ground in sight** is every hex where an army would not be hidden, by this table and nothing else. `ground` and `sight` ask the same function.
- **Distances** are straight lines in hexes of 10 miles, whatever the ground. His land is every region he owns now, and every town he holds in a region that is not his.
- **His own armies** are always `full`. So are the two armies of a waiting battle.
- **The size** is in words with no number: "a handful of men" (under 25), "a few dozen men" (under 100), "one or two hundred men" (under 250), "a few hundred men" (under 500), "several hundred men" (under 900), "about a thousand men" (under 1,500), "well over a thousand men" (under 3,000), "thousands of men".
- **Why 12 hexes.** An army crosses 22 hexes in a summer turn on middling ground, and 31 at best. Of all the hexes an army could attack from in one turn, 12 hexes cover 58% in summer, 75% in spring and 89% in winter. So most attackers are seen a turn ahead, and a fast one down a road can still surprise him. Covering a whole summer's march would take about 25 hexes and leave little fog.
- **Why 4 hexes round his land.** The nearest any capital comes to another faction's land is 8 hexes (Aquilar's, from Tallas). So nobody sees another faction's main army on the first turn. The second armies at the border are seen roughly from the start by some.
- **Only the player lives in the fog.** The other factions know where everybody is until Phase 5.

### Marching through the fog

- **A hex with a hidden army in it is offered like any other.** `reach`, `plan` and the order do not change because of it.
- **A sighting does not end the march** (Eric, Dec 23: "Halting on sight interrupts"). The army looks about it in every hex on its way and walks on. Its goal stays.
- **When somebody new holds ground still ahead,** the army picks its way again from where it is, with what it has left of its march, by the rules of "The ground an army holds". So it goes round him, or walks up to him and stops, and the news says who is in the way.
- **It never attacks an army he had not seen there when he gave the order,** and never makes one run. Such a march stops in the hex before. A second order is the attack, in the same turn if there is march left. An attack he did order goes on whoever else comes into sight, unless a new enemy bars the way to it.
- **A capital or town of another faction is different.** Everybody knows it is there and whose it is, so sending an army into it is the order to take it, whoever turns out to be inside. A town he had not found when he gave the order is treated like a hidden army.
- **A goal several turns off** where such an enemy army now stands is moved to the hex before him as soon as he is in sight, at the end of that order. One `spotted` event says so. Otherwise the army would attack him at the start of a later turn, and nobody had told it to. A goal behind him stays: the army goes round him or stops at the ground he holds.
- **While the turn ends** the order is the end of the turn. So an army that marches into the goal while the turn ends is new, and one he saw there before he ended the turn is not.

### The ground he knows

Eric, Dec 23: the fog "should also reveal towns and resources (mines, etc), but regional capitals are known locations."

- **`sight`** is the ground in sight now. **`known`** is all he has ever seen, with what he sees now and the hex of every region's capital. The map shows a town, a village, a mine or a harbor only when its hex is in `known`.
- **It grows with every hex his armies walk through,** also when one runs or takes the ground after a battle. Nothing is ever forgotten.
- **`groundFrom`** is the same with one of his armies in another hex, for the map while an army walks. `known` is then what he knew in that state and what he sees from that hex. It does not hold what he saw from the hexes in between. For an army that is not his, it answers as `ground` does.
- **In the state** it is `explored`: runs of hexes along a row, by row and then from left to right, never touching each other. The same ground is the same text in whatever order it was found. The capitals are not in it.
- **An older save** without it starts from what he saw when he gave his next order.
- **Its size.** 0.6 to 1.2 KB in a new campaign and 1.8 KB (145 runs) with the whole map known.

### What he is told

- Another faction's march is cut to the part he saw, with his armies where they stood. A march that leaves and comes back into sight is told in parts. It never says where the army is going.
- **A march is told in pieces.** His own army's march is cut in every hex where somebody new comes into sight, and `spotted` stands between the pieces, so each sighting is told where it happens. Only the last piece has words. The `text` of the earlier ones is empty.
- `spotted` is told once in an order for each army that comes into sight, also after a battle or a flight has moved his own army.
- **An army that runs** is told as far as he saw it. `sheltered`, with the capital it went into, is told only when he saw it get there. Otherwise it "runs out of sight" as a `slipped`, and nothing says where to.
- **A capital or town that changes hands** is always told, because who holds a place is common knowledge.
- **The stewards'** calling out of men is never told. A new army is `spotted` when it comes into sight.
- Winter's losses are told only of armies in sight, with a number only at `full`.
- After a battle he knows the losses of both sides.
- Asked about an army he cannot see, the engine answers as if there were none: "That army is no more."
- **A battle between two others** is told in one line when he sees both armies: who beat whom and where. How many men it cost is told only when he sees both in full. That a general fell in it belongs to that line. A battle he does not see is not told.
- **What others take from each other** is told at the end of the order, in one line for each pair: "Morivik takes Lassen and Shasta from Tallas." Who holds a region is common knowledge. A town that fell by itself is told only when he has found it, and which army did it never is.
- **When one of them runs from another he does not see,** the line does not say from whom.

### Places in the fog

`places` lists every capital and every town he has found, by id, the capitals first.

- **Who holds it** is always there.
- **`garrison`** follows the table above: missing when the place's hex is not in sight, words for the size at `rough`, the units at `full`. An empty place is "nobody", at both. His own places and one whose garrison is in a waiting battle are `full`.
- **An unseen garrison counts as none** in `reach`, `plan` and `canTake`, like a hidden army. It comes to light on the march and bends it then.

## Uneven armies

Eric, Dec 23: "Small means the difference between the two armies. If the attacking army is much bigger than the defending, the defending army flees. If the attacking army is much smaller, then battle is not possible."

**Far bigger is 3 times the men or more.** The men counted are those who would fight: the attacker's army, and the largest army in the hex, or everybody inside when it is their own city. Other armies standing with either of them do not count, because they take no part in a battle either.

- **The attacker is far bigger:** no battle. The defender runs. The attacker takes the hex, pays for his march as for any other and keeps the rest of it.
- **The attacker is far smaller:** he cannot attack. `canAttack` says why. `reach` and `plan` leave the hex out, and a march at an enemy in sight is refused. The refusal gives numbers only at `full`. At `rough` it says that the army is far too small for a host that size, which does tell him it is three to one or worse.
- **Anything between:** a battle. Two armies of 35 may fight each other.
- It holds for every faction and on either side.
- **A garrison never runs** (Eric's pick: "It always fights"). But an attacker far smaller than it may not attack it either.
- **Nor does an army in a city of its own faction, or one that was ordered to make a stand.** See "A last stand". In a city everybody inside counts together, on both sides of the 3 to 1 rule that still applies there: an attacker far smaller than all of them may not attack.
- **Several armies in the hex, in the open:** if the largest is far smaller than the attacker, all run, by id, each its own way, except those that make a stand. If it is not, it fights, and the others are looked at after the battle.
- **Whoever is shut in fights,** however few they are. Before, nobody fought and the attacker halted, and then a handful of men in a dead end could have held a road for ever.

## A last stand

Eric, Dec 23: "My men hold their ground and take out as many invaders as possible. Thermopolae." A **stand** is a rule of the battle (`docs/sim-spec.md`, "A last stand"): no unit of that side breaks before half of all its men are dead. After that the usual morale rules apply, and whoever survives gets away as after any other defeat.

**Who makes one.** Only the defender, side 1, and only these:

- every garrison, the player's and the stewards';
- an army in a capital or town its own faction holds, with a garrison beside it or without;
- an army that was ordered to, wherever it is.

**The order `stand`** is for the player's own armies.

- **An army with the order never runs from one far bigger.** It fights. A small one in a pass can so be told to hold it.
- **It drops the army's far goal.** `stand: false` takes the order back. Saying again what is already so is refused.
- **It ends** with the first step the army marches, when it attacks, and when it loses a battle. It stays after a battle that was won or drawn, and over the end of a turn.
- **A march without a step** (too little left this turn) leaves it. The army holds until it sets out.
- **Splitting and joining:** it goes the way of a goal. The old army keeps it and the new one has none. When two join, the army that is joined says what holds. An army that sends some of its units into a garrison keeps it, and men who are called out of one have none.
- **The stewards never give it.** Their garrisons and the armies in their cities make a stand without it.

## The defense of a city

Eric, Dec 23: an army standing in a city and that city's garrison fight together, in one battle behind the gate. A city here is any capital or town.

- **One side.** Every army of the holder that stands in the hex takes part, and the garrison with them. `PendingBattle.defender` is the largest of these armies (0 when there is none), and `place` is the city. In `battleArmies` and in the outcomes side 1 lists the units of that army first, then those of the other armies by id, then the garrison's.
- **Losses** go back to the unit that had them.
- **They win or draw:** everybody stays where he was, and the garrison is still a garrison.
- **They lose:** the city falls in that one battle. Each army runs by itself and the garrison after them, all by the rule below. At home they end in the garrison of the next capital.
- **An army in its own city never runs before the battle,** also with nobody in the garrison and however few they are.
- **The wall** (`battleWalls`). Its gate stands open, except behind a wall of stone: see "Sieges". Six straight pieces make half a ring round the defenders. Its ends meet the northern edge of the field, so there is only one way in: a gate 30 m wide in the middle of the southern side, facing the attacker. The wall is 400 m across. It is the same for every place, a town with 20 men included. In the open there is none.
- **Inside it** rows are at most 240 m wide instead of 340, and the horse waits in rows behind the archers and not on the wings. The first row is 14 m behind the wall. 28 units fit. The attackers stand as in any battle.
- **An army of another faction than the holder's** is outside the walls. It is fought in the open, and before the city.
- **A save from before this rule** may wait at a battle with an army in its city. That one is fought as it was met: the army alone, in the open.

## Sieges

Issue #373. Eric, Dec 26, picked the gate, a trial hole and sappers, and "a season before the city to build". The rules are in `src/campaign/sieges.ts`. How such a battle goes is in `docs/sim-spec.md`.

- **Only a place with a wall of stone has a gate that is shut** (see "Buildings"). That is every faction's seat at the start, and any capital whose holder builds one. Every other city is fought for as before, gate open.
- **Camp.** An army that stands beside such a city and is at war with its holder can camp there. Its foot builds a ram, against the gate, or a roof under which sappers bring a piece of the wall down. That takes what is left of its march, costs nothing else, and is ready when the next turn begins. Both take one season (`SIEGE.turns`): in the measured battles the roof is no better than the ram, so nobody would wait longer for it.
- **Then it attacks** from there like any army, by the order `march`, and has with it what it built (`PendingBattle.siege`). It goes straight at the city, also when another way would cost a little less. An army that attacks without having camped, or before the engine is ready, has only axes. The gate has a strength of 600, that of a capital in `src/shared/battle.ts`.
- **Hunger** (`SIEGE.hunger`). No grain gets into a city that an enemy is camped before. When a turn begins, before anybody marches, everybody inside loses 10 men in a hundred, the garrison and the armies of its holder, each unit rounded to the nearest man and nobody his last. So the season is worth more than the ram alone, and whoever stays longer finds fewer men. It counts once however many armies are camped there. Those outside lose nothing. The stewards count on it when they weigh whether to go.
- **One thing at a time.** To build the other one he begins anew. The hunger goes on meanwhile.
- **What ends a camp:** the army leaves its hex, however that comes about, goes aboard, or has fought a battle, or the city is no enemy's any more or has lost its wall. What it built stays behind and is gone. An army that joins the one in the camp changes nothing, and neither does an order to make a stand.
- **An empty city** is simply taken, wall or not.
- **A city that is taken loses its wall,** as every building there loses a level. So whoever takes a seat holds it behind an open gate until he has built a new wall.
- **Refused** in words: not beside the city, no wall of stone there, at peace, no foot in the army, no march left, or it is built already. `camps` gives both engines with those words, and null for a place without such a wall or for one of his own.
- **What he is told:** how many men hunger costs, in a city of his and in one he besieges and sees in full. When an army camps before a city of his, and what it builds only when he can count it. When his own engine is ready, and when it is left behind. Of a camp before anybody else's city he hears nothing. Which cities have a wall everybody can see.
- **The other factions** do the same, always with a ram: their army stops beside a walled city that somebody defends, camps, and attacks the turn after if it still expects to win. They reckon with the odds of a ram wherever they weigh a battle for a walled city, as attackers and as those who guard their seat.

## Whoever loses runs

Eric, Dec 23: "yes it should run when losing as well. an attacking army that loses should also run back a safe number of tiles to disengage", and "fleeing armies in their home regions should flee to a capitol and join the garrison" (#292).

One rule for three cases: an army far smaller than its attacker, a beaten defender, and a beaten attacker. It replaces falling back one hex. A winning defender stays where he is, and a draw moves nobody.

**At home, in a region its own faction holds now,** it goes to a capital of its faction and joins the garrison there. It is no army any more, so a chase ends at the walls, and that capital is harder to take for it.

- **Which capital:** the nearest by the cost of the march, in this season and round the hexes enemies stand in. Not one with an enemy army in it or beside it. Of two equals the one of the region it is in.
- **How far:** any distance in one go, because it is its own land.
- **An army caught in the hex of its own capital** goes to another one, because the attacker stands beside this one.
- **The general goes with his army** and is first in the garrison's list.
- **The player's army does the same.** He can call the men out again: see "Splitting and joining".

**Anywhere else, or when no capital can be reached,** it runs 8 to 10 hexes from where it was caught (Eric, Dec 23), in a straight line, by at most 10 steps it could march in this season.

- **Where:** not beside another enemy and not onto a pass that snow closes, if it can help it. Then in its own land or as near to it as it can get, then as far from every enemy as it can. Of equals the lowest hex name, so it is always the same one. It never ends in a hex with another army in it, of its own faction either, nor in a capital or town of another faction.
- **Too little free ground:** as far as it can go. With no other way out it gets past the enemy it runs from.

**Shut in,** an army that was attacked by one far bigger stands and fights. A beaten defender scatters and is lost, because the winner takes his ground. A beaten attacker stays where he is.

**In every case** running costs no march and no men. The army loses its goal and keeps what it has left of its march. If it lost its march, an enemy who caught the player's army at the end of every turn would never let him move it. The player's army picks its way by the enemies he can see. A hidden one changes its way only by standing on it.

## Leaving a battle before it begins

Eric, Jan 1: "I want to have a way to flee a battle or surrender a city without having my troops mauled" (#439). He chose: only before the battle, and the price is ground and no men.

While a battle waits, the player can give the order `withdraw` instead of fighting or settling. `withdrawing` says beforehand what it brings. Only the player has it. The other factions already run when they are far outnumbered.

- **An army of his that is attacked** goes where a beaten one would: see "Whoever loses runs". Every other army of his in that hex goes too. All men live, and they keep what is left of their march. The attacker takes the ground. An army that was ordered to make a stand can leave as well.
- **A capital or town of his** is given up. Everybody marches out, the armies first and the garrison last, and the attacker takes the place as after a victory: the region with a capital, the stores, and the buildings a level lower.
- **An attack of his own** is called off. The army stays where it is, loses its goal and marches no more this turn. One that came from ships goes back aboard.
- **It is no battle.** It counts as neither won nor lost.
- **Who cannot leave.** An army that is shut in, and a garrison with no other capital of his to go to. They have to fight, and the card says why. *Why:* otherwise the button would quietly lose all those men.
- **At sea** there is no such order yet.

## Capitals and towns

- **A capital** brings its region with it, and every town there that nobody holds out in. A town holds out when it has a garrison, or when an army of its holder stands in it.
- **A town** brings only the town.
- **An empty place** is taken by marching into its hex, also in passing, and the march goes on. `taken` says so.
- **A garrison has to be fought,** however small: a `PendingBattle` with `defender: 0` and `place`. `battleArmies` gives the garrison as side 1.
- **An army of the holder in the same hex** fights together with it, in one battle: see "The defense of a city".
- **The garrison loses:** the place falls, the winner moves in, and the men who are left run to the nearest capital of their faction by the rule above. That holds for a town too, whoever has the region round it. With no capital to go to they are lost.
- **The garrison wins:** the attacker runs. **A draw** leaves everybody where he is.
- **Marching past.** A garrison holds only the hex of its place. A way goes round it by the same rule as round held ground, and otherwise ends in the hex before it. The plan then names the place in `blockedAt`.
- **Armies of its own side** come and go as they like.
- **No two places share a hex,** so the army's hex says which place a `garrison` order means. The engine refuses a map where two do.
- **`canTake`** is about an army and a place: it says no for his own place and for an attacker far too small for everybody inside, with numbers only at `full`. `canAttack` gives the same answer for an army that stands in its city.

## Splitting and joining

All of it happens in the army's own hex, costs nothing, and is refused while a battle waits. Nobody gets march out of it that he did not have.

| Order | March left | Goal, and the order to make a stand | General |
|---|---|---|---|
| `split` | both armies keep what the one had | the old army keeps it, the new one has none | goes where his unit goes |
| `join` | the smaller of the two | that of the army that is joined | the first general leads |
| `garrison` | the army keeps its own; the men inside have none | the army keeps it, if it is still there | goes in when his unit does |
| `gather` | as for a march, and as for `join` when they meet | the way to the army they join | as for `join` |
| `muster` | all of it, or none when one of the units went in this turn | none | comes out when his unit does |

- **At most 20 units in an army** (Eric, Dec 24: "for now", to be looked at again in the last phase). `join`, `gather` and `muster` are refused when it would be more, and the panel says so. `gather` counts whoever is on the way already. An army that finds no room when it arrives stands beside the other one, and the player is told. The stewards keep to the same limit.
  - A garrison has no limit, and neither has a hex. So a full army and a garrison can still defend a city together with more than 20.
  - An army of an older save that is bigger keeps its units and takes in nobody.
- **Names.** A new army is called after its leader (#321). When an order or a battle puts somebody else at the head of an army, the news says who leads it now.
- **The general** comes first in every list. An army or a garrison without him goes on without one.
- **At least one unit stays** when an army is split. When all go into a garrison, the army is gone from the field.
- **`ranks`** tells what was done.
- Two units of one name in a joined army are told apart in the battle: "Legion I" and "Legion I (2)".

## Coin, grain and men

Spiral 2 (#306). The question it has to answer is Eric's: is there a real choice every turn, or one right answer? What the three costs of a unit mean is in `docs/units/costs.md`: coin once, grain every turn, men from the region. The rules are the same for all four factions.

**Bronze** is the fourth cost of a few units: see "The tin road".

### What a place gives

Every capital and town gives coin and grain at the end of each turn to whoever holds it then.

- **Cities.** The people of a capital or town pay by its size.
- **Land.** Cattle, timber and wine, from the yields of the region in `data/hex/resources-10mi.json`.
- **Mines.** Gold and silver pay the most. Copper, iron and tin pay a little, and copper and tin also go into the stores. Tin pays twice what copper does, and only Almadena has it.
- **Farms.** Grain, from the same file, and so by the real soil.
- **A town takes its share** of the region's land and grain (`share` in the settlement file) and the mines it sits on. The capital has the rest. So a town that holds out, or was taken alone, costs the region exactly that.
- **The same in every season.** I tried on paper to let grain come in at the autumn harvest. I left it out: the one thing a player asks is "can I go on feeding this army?", and with a harvest the number for next turn no longer answers it. It can come back as a choice for Eric.

### Taxes

One setting for the whole realm (Eric, Dec 23). It counts when the turn ends, so changing it to and fro within a turn does nothing.

| | Coin | Men who come of age each turn | Most men a region holds |
|---|---|---|---|
| Low | 75 | 130 | 120 |
| Normal | 100 | 100 | 100 |
| High | 130 | 60 | 70 |

All in a hundred of what normal gives. High taxes therefore also drain a region that is full: men leave it until it holds no more than 70. Without that, high taxes would cost nothing as long as every region is full.

### Men

- **Each region has a pool** of men who can still be recruited. The most it holds follows from the size of its capital, its grain and its cattle. An empty pool fills in 7 turns of normal taxes.
- **They are counted as in the cost table:** a horseman draws 3, a noble 2.
- **A region that was just taken** has only a tenth of its men left, whoever takes it. It gives little for about two years.
- **They serve whoever holds the capital.** Somebody who holds only a town in the region recruits nobody there, and the city panel tells him nothing of the men.

### Recruiting

- **Who.** Each faction trains only the types of its own list (`START_LIST`). All eight types of Tallas are in its list. The general's guard is not recruited.
- **Where.**

| Place | Trains when a campaign begins | At a time |
|---|---|---|
| Capital of size 3 | archers, skirmishers, plain foot | 1 |
| Capital of size 4 | all | 2 |
| Capital of size 5 | all | 3 |
| Town of size 2 or 3 | plain foot | 1 |
| Town of size 1 | nobody | 0, and 1 once it has something to train in |

- **What a place trains** follows from its buildings since #352, see "Buildings". The table is what they allow at the start.
- **The best foot** is the foot with the highest fighting value a man (`val`): Heavy Infantry, Hinge Guards, Sun Axes, Torcbearers. It needs barracks of level 2.
- **How long.** Archers and skirmishers 1 turn, plain foot 2, the best foot and horse 3. The unit joins the garrison of the place when the turn begins, and marches when it is called out.
- **Coin and men are paid at once.** `cancel` in the same turn gives all of it back. Later the men come back and the coin does not.
- **Nobody trains there** while an army of another faction stands in the place or in the hex next to it. Training that has begun goes on.
- **A place that falls** takes everybody in training with it.
- **Losses** are made up with `refill`, at once, for the same price a man, in a place that can train the type. The guard is refilled free of coin and men in any capital. An army that takes in men marches no more this turn. When coin or men run short, the units are filled one after the other in the order they stand in. **A general's guard alone** costs nothing and takes nobody from the region, so its army marches on. What the city tells before is what will join and what that costs, not what is missing. Only when nobody can join does it tell what all would take.
- **Men from farther away** (Eric, Jan 1, #439: "Neighbors, but not only immediate neighbors. Farther regions send less."). A refill takes men from the region of the place first, as many as it has. Then the other regions of the same faction send some, nearest first, if an unbroken chain of its own regions leads there. In one turn a region next to it sends up to half of its men, one behind that a quarter, and so on, half as many with every region farther. `economy.sent` counts what each has sent, so that asking again in the same turn brings no more. A region whose capital has an enemy at its gate sends nobody. All factions refill by this rule. New units still come from the region alone.
- **`disband`** sends units home for good. In land of his own their men go back to the pool of the region they stand in, as far as it holds them. The coin is lost. The general does not go.

### Eating

- **Everybody eats,** in the field and in a garrison, by the men a unit has left: a unit at half strength eats half, rounded up.
- **The store.** Granaries stand in the capitals. Grain over what they hold at the end of a turn rots.
- **Buying.** 3 coin for 1 grain, as far as the granaries have room. Nobody sells grain for coin before there is trade.
- **Hunger.** When the store cannot feed everybody at the end of a turn, 40 of every 100 men who got nothing leave. The loss is spread evenly over all units in the field and in the garrisons. The generals and their guards eat first.
- **It is told a turn ahead,** as `hungry`: when a turn begins that will end without grain, and after any order that brings it about. `starving` in the accounts is the number of men, and it is exact as long as nothing else changes.

### A full treasury

Of the coin over 4,000 a quarter is spent by the court each turn, and the account says so. 4,000 is about what a main army costs, so saving for one is safe and hoarding is not. *This is a rule Eric has not seen: without it a player who builds nothing has 28,000 coin after ten years.*

### The accounts

`realm` and `city` work out the end of the turn with the same functions the end of the turn uses, as if no more orders were given. So the lines add up to exactly what then happens (`tests/campaign/economy.test.ts`). Every line is rounded down by itself. "Missing" in the grain account is what is not there, so that the store ends at 0 and not below.

### New generals and captains

Eric, Dec 24: "New generals show up every year or two at the main Capitol (timing is negotiable)", and men sent out of a garrison go "under the command of a captain (so not as much rally effect as a general)".

- **A new general comes of age** 4 to 8 turns after the last one (`GENERAL_TURNS`), drawn with the campaign's own random numbers. He appears in the garrison of the seat with a full guard, for no coin. When the seat is lost he appears in the largest capital the faction still holds. The rule is the same for all four factions, and each has its own dates (`generals` in the state). The player hears of his own, with the event `general`.
- **At most three living generals** (`GENERALS_MOST`, a first guess): each brings a guard of horse for nothing. A faction that has three gets the next one as soon as one has died.
- **An army without a general has a captain.** His name comes from the faction's list (`src/data/officers.ts`) and goes with the army (`CampaignArmy.captain`): the first name that no other army of the faction has. He steps back when a general joins (`leader`). In a battle he is the first of the officers and leads from the strongest foot (`ArmySpec.led`).
- **Gathering** (`gather`; Eric, Dec 24). One order sends several armies to one, and each joins it when it is there, this turn or later (`CampaignArmy.joins`). If that army moves on, they follow it. A march, a halt or an order to hold of its own ends it, and so does an enemy who stops the march for good. The army with the general keeps its name, whichever of the two did the walking.
- **Rested men march at once** when they are sent out. A unit that went into a place this turn, or fled there, marches next turn (`CampaignUnit.since`). Otherwise an army could rest in a city and march on in the same turn.

## The tin road

Spiral 3, first slice (#257). Eric, Dec 22: Tallas has to depend on Almadena for tin, through a supply network that travels over the desert. Copper, tin and bronze only. Since Dec 25 part of a way can be by sea: see "Metal by ship". **Not in it:** other goods, an order to buy a certain load, loot for a raid.

**Who trades.** A faction sends for metal only when a unit of its list has `bronze` in its cost (`src/data/units.ts`): Tallas for its Ward Shields (10) and Cornel Lances (8), Almadena for its Kiln Riders (10). Aquilar and Morivik need none.

### Metal and stores

- **Mines.** At the end of a turn a large copper mine gives 6 and a small one 2, a large tin mine 3 and a small one 1. It goes into the stores of the capital of the region. A town that sits on the mine keeps it when somebody else holds the capital.
- **Bronze.** A foundry makes 4 bronze of 3 copper and 1 tin (#359, see "Foundries, forges and better arms"). Before Dec 25 it was made wherever both lay together. Real bronze has nearer nine parts to one. With three, a load of tin is worth a raid and copper is not nine times the freight.
- **A place keeps at most 40** of each. Over that its mines stand still. What lies in a place goes to whoever takes it.
- **Start.** Three turns of metal lie at every mine, and 16 bronze in the seat of each faction that needs it. A save from before the tin road gets the same.

### Arming men

- **Recruiting** a type with `bronze` takes it when the training starts. A stop in the same turn gives it back, later it is lost with the coin. **Making up losses** takes the same share, rounded up, and goes as far as the bronze does. Other types never need any.
- **Which stores.** A city takes from its own stores first, and then from the nearest of its faction's cities that it is joined to through land of its own. *Why:* the alternative was that bronze has to lie in the very city. Then the player would have to push small loads between ten cities, and there is no order for it. The best units train for three turns, so the metal has time to travel. A city that is cut off draws on nothing but its own stores.

### Sending for metal

At the end of a turn each faction that needs bronze sends for one load, by the same rule for the player and the stewards.

- **When.** When it has less than 28 bronze, counting what its metal will make and what is on the road.
- **Which.** Tallas has copper and sends for tin. Almadena has tin and sends for copper, from Tallas or Aquilar. The load goes to a foundry that can draw on a mine of the other metal, and to the one that is cheapest to reach. A faction with both brings its own together, and pays only the freight. A load of its own, of iron too, goes before any that it would buy, also when its freight costs more than the whole load of another.
- **How much.** 2 to 4 batches: 2 to 4 tin, or 6 to 12 copper.
- **Price.** 12 coin a batch for the metal, and freight: the march cost of the road in this season, times the land freight of the movement file (52), over 100, for each metal carried. The buyer pays when the caravan sets out. The seller gets the 12 a batch when it is there.
- **Bread first.** Nobody sends for metal when it would leave him under 300 coin.
- **Who sells.** Everybody to everybody he can reach, unless he has shut a faction out (order `trade`). The same order with his own faction stops his cities from buying. A steward also sells nothing to anybody who holds a place that was his from the start. Caravans on the road go on.
- **A steward sells no metal from a mine he has taken,** nor from a place that has no such mine and only has some in store (#342). Otherwise Tallas would have its tin from whoever holds one of Almadena's mines, and not always over the desert (Eric, Dec 22: tin comes from Almadena). The player who takes a tin mine may still sell from it, as before.
- **The road outlives the wars.** Two stewards who trade metal never fight: see "Those who trade metal" under "War aims".
- **A faction that needs bronze itself** sells from its large mines only, and keeps 2 batches back there. *Why:* a cut between Mojave and Vegas would otherwise leave the small mine at Vegas feeding Tallas, and cutting both roads would not stop the tin.

### Caravans

- **By road, through land of the seller and the buyer only,** hex by hex, as far each turn as an army marches. A caravan stands in its first city for a turn before it leaves, so that it can be seen.
- **Two roads.** The Mojave road by Vegas and the Owens road by Inyo. They are found on the map, not written down: only their names are in `rules.ts`. With one cut the next caravan takes the other. With both cut none sets out.
- **An army takes a caravan** that is in the ground it holds (its hex and those round it) or comes into it, when it belongs to neither side, and either the army or the caravan is the player's. Two stewards leave each other's caravans alone, also when they fight. The load goes to the nearest place of the army's faction. The buyer has lost his coin and the seller gets none.
- **An escort.** Where an army of the seller or the buyer holds the same ground, the caravan passes. In a city of theirs it is safe.
- **Land stops it.** When a region on its way gets another holder, or snow closes a pass, it looks for another road from where it is. When there is none it turns back at once: the load is in its first city again, and the buyer has his coin.
- **It does not know what lies ahead.** A new caravan goes round armies that are known to stand on the road. One that is already on its way does not.

### Metal by ship

#316, second slice. Eric, Dec 25: finish the Phase 3 work. The rules are in `src/campaign/cargo.ts`, and `offers` in `caravans.ts` asks it.

- **A caravan may go by sea for part of its way:** by road to a harbor the seller holds, by ship to a harbor the buyer holds, and by road on from there. It is one caravan all the way, with one price. A faction that brings its own metal together may do the same. It can load at any harbor the seller holds and land at any the buyer holds, also one inside a river or a bay.
- **Nobody builds or commands these ships.** They belong to the people of the harbors, the freight pays for them, and no order is about them. Tallas has no navy, and its harbor Lewiston can still load and land.
- **Land or sea goes by the price alone,** metal and freight together, for the player and the stewards by the same rule. A tie goes to the road.
- **Freight by water is in the movement file** (`supply`), beside 52 for land: 1 for a hex at sea, 10 up a river, 5 down. That is for each metal, over 100, as on land. Loading and unloading cost 1 point of marching each (`board`, what an army pays in a harbor of its own), in time and in freight. With no price for water in the file nothing goes by water.
- **A harbor that no road reaches** can be used when it lies beside one. The last hex costs what it costs without a road. A city beside a harbor is reached from it in the same way, as Rosa from Bechers Bay.
- **The way and the time** are those of a fleet: the same chart, the same costs, at pace 40, that of the slowest warships. So a trade ship crosses the map in two seasons too (Eric, Dec 24). Road, loading and sea share the 24 points of a turn.
- **The mouths.** Into the Columbia or the Golden Gate goes only a ship whose seller or buyer holds the mouth, from either side. It asks `mayEnter`, the rule for fleets. There are no treaties. A river has no other gate: past the mouth nobody stops a ship but a fleet.
- **So tin for Tallas still crosses the desert** (Eric, Dec 22). Its one harbor is Lewiston, up the Columbia, and Morivik holds the mouth. The tests hold this for each player and for a mouth in Aquilar's hands. With the mouth its own, Tallas can have tin by Lewiston, which is what the war for it is about. Almadena, once it holds the mouth, could send tin through it too.
- **When its harbor or a mouth on the way is lost** it looks for the cheapest way from where it is, to another harbor of the buyer. When there is none it turns back at once, like a caravan: the load is in its first city again, and the buyer has his coin.
- **An enemy war fleet takes a trade ship** that is in the water it guards (its hex and those round it) or comes into it, by the rule for armies and caravans: when the fleet belongs to neither side, and either the fleet or the ship is the player's. The load goes to the nearest place of the fleet's faction, the buyer has lost his coin, and the seller gets none.
- **A war fleet of the seller or the buyer** that guards the same water sees the ship through, except in the very hex where an enemy fleet lies. In a harbor of theirs a ship is safe. An army on the shore does not touch a ship, and a fleet does not touch a caravan on land.
- **A new one goes round** water that fleets he sees guard, and with no way round none sets out. One that is on its way does not know.
- **Winter.** A ship leaves harbor only if winter will not find it out at sea, on the whole voyage. Else it waits, and sails in spring. A voyage in sheltered water or on a river goes on all year. So a ship is out in winter only when it lost its harbor on the way and had to look for another.
- **A storm** strikes one that is out in winter by the rule for fleets: 60 in 100 for a whole turn at sea, and less in step with the time. It meets a whole hull of 5, so about 1 in 10 of those that are struck sink. The others sail on, and no damage is kept. When it sinks, buyer and seller have lost what they lose to a raid.

### What the player is told

- **His own caravans,** bought or sold, always, with load, way and turns. By sea he also has the two harbors, whether it is aboard, and whether it waits for spring, and the turns count that wait. **Others** as armies are seen: from 12 hexes or near his land, and the load from 3.
- **Plans use only what he sees.** Every plan and price leaves out armies he cannot see, also when a steward buys from him or sells to him. So a caravan that does not come never gives a hidden army away. If one takes his caravan he hears where, and by whom only if he sees it.
- **The accounts** have "Metal bought" and "Metal sold". They are exact unless an army or a fleet he cannot see takes a caravan, or a storm sinks a ship. They never know the weather before he does.
- **News of ships** comes with that of caravans: from which harbor to which, that it waits for spring, that it was taken, turned back or sank. A fleet he does not see is not named.
- **`roads` lists roads only,** and none is in use between two factions whose cheapest way is by sea. The ways by sea are in `SeaApi.lanes`, so that the screens can take them in when they are ready.

## Stewards

Eric, Dec 23: the other factions "defend, and retake lost ground". Since #326 they also fight each other, and since #342 (Phase 5, Dec 25) each of them has a war aim. A steward runs each faction the player does not, by the same rules toward the player as toward the others. He pays the same coin, grain, men and bronze, and marches and fights by the same rules. One thing he has that the player has not: he knows where everybody is.

He moves each army once, when the player ends his turn, in the order of their ids together with the player's own armies that walk on. For each army he takes the first of these that applies:

1. **It is marching on the war aim:** it goes on as long as it still expects to win, see "Attacking" below. The seat is looked after before that, see "Defense comes first".
2. **Its post is in danger:** an enemy within 12 hexes of it that this army cannot beat. It stays at its post or goes back there. So no capital that is threatened loses its army. The player's armies count wherever they stand, those of others only in his land: two neighbors at their posts would otherwise keep each other there for ever.
3. **There is something to march at:** the nearest by march of
   - an enemy army in his faction's land (every region it holds or held at the start), at most 3 turns away, that this army can beat;
   - a capital somebody has taken from his faction, or a town in a region that is still its own, with nobody inside or a garrison this army can beat.

   Before a wall of stone it camps first, see "Sieges". What it is already marching at comes first as long as it is on this list, so an army never turns to and fro between two. An army that is called to a war aim leaves the place of that aim alone until all have met, and still defends its land otherwise. While the main force is away, the army that guards the seat goes no farther than one turn for either.
4. **It is called to the war aim:** it goes to where the armies meet, unless somebody has taken that city this turn.
5. **It goes back to its post.**

- **It can beat** those whom it would beat 55 times in a hundred by the rule that settles battles, the player's men like anybody's. For an army in its city he counts everybody inside and the wall, and for one that was ordered to make a stand the stand. An army that is near his post he judges in the open, because it would have to come to him. *Before (#342):* against the player he counted men, 80 for each 100. One attack in six on a player who plays was then hopeless.
- **The posts** are the faction's seat and then the border capital its second army started at. Each has one army: whoever stands there, or else whoever is on the way there, or else the first by id who has no post yet. So nobody changes places when an army marches out or comes home. All others belong at the seat. Armies that are out for the war aim hold no post, so whoever stays behind goes to the seat first. When a post is lost, the seat, and then any capital the faction still has.
- **Winter.** His armies do not walk onto a closed pass, do not end the autumn on one, and take another target or go home when the way is shut.
- **Men who fled into a capital** come out again as an army when they are at least 200 more than the garrison such a place has at the start, and no enemy near is too strong for them. That garrison never leaves. Fewer men stay inside for good, so a chased band ends as part of a garrison.
- **In the player's own turn nobody else marches.** An army that has had its turn has no march left, also when it stayed where it was.

### War aims

#342. A faction the computer runs has at most one war aim: a capital or town it wants. It is saved with the campaign (`aims`). He looks at it when a turn begins, before anybody marches (`src/campaign/aims.ts`), and an army on its way looks again before it marches. This took the place of the single army that now and then set out for a weak place.

**Choosing.** Without an aim he looks for one in some of the turns outside winter (`STEWARD_WAR.looks`), so there are pauses. He weighs every place at most `STEWARD_WAR.turns` turns of marching from his strongest army.

- **What it is worth,** in coin a turn. What it pays, its mines among that. For a capital its region counts besides, and so do the towns that fall with it: a region is what a campaign will be won by, so a capital is always worth clearly more than a town. A harbor adds something by its shelter. What was his from the start counts double. His own lost seat counts far more than anything else.
- **A faction's own goal** counts for much more. The one Eric has set is Tallas's: a sea port at the Columbia mouth. It is read off the map: a mouth that decides who passes, held by another, with a faction's own land on the water behind it. That is true of Tallas alone. The place is the town with the harbor, or the capital of its region when the town would fall with it. It is never forced: when he cannot win there, he wants something else. *What holding the mouth gives now (#316):* Almadena's tin may come to Lewiston by ship, for about three quarters of what the desert road costs, and still comes when that road is cut. Ships can be built there too.
- **How strong the holder is there:** the chance to win at the gate against everybody inside, and in the open against each of the holder's armies within 12 hexes, whichever is worst. He reckons with the best 20 units he could bring together now, leaving an army at home. Under 40 in a hundred the place is out of the question.
- **How far it is,** in turns.
- Of those nearly as good as the best, the lot decides. So two campaigns are not alike.

**Whom he leaves alone.** The partner he has his metal from or sells it to, as in "Those who trade metal" below, also in places a third has taken from the partner. So Tallas cannot come by Almadena's tin mines that way. A faction with less than 60 in a hundred of the regions it began with. A faction another steward has a war aim against at the moment, so nobody has all the others against him at once. Neither of the last two holds for a place that was his own from the start: that he may always take back.

**Gathering.** His strongest army takes part, and more of them, strongest first, until together they are sure enough. They meet in a capital of his on the way, as far forward as is safe from armies too strong for them. There they become one army of at most 20 units, the best of them, because one army attacks at a time. Men in that city who are not part of its garrison join too. Whoever finds no room stays behind.

**Defense comes first.** One army always stays, and stands at the seat before the others leave. It may only be missing when no enemy army within 24 hexes could take the seat from its garrison. When an enemy comes near the seat who would take it from those who stayed, the aim is given up and the army turns back.

**Attacking.** The army sets out when it expects to win at least `STEWARD_WAR.sure` battles in a hundred, by the rule that settles them, never in winter. Then it goes straight for the place. It asks again each time before it marches, because a battle may have come first or the place may have changed hands: it goes on only while it wins 55 in a hundred there and he may still want the place from whoever holds it now. When an enemy bars the way and there is no way round, it attacks him if it is as sure of that.

**Giving up.** The aim ends when the place is his. He drops it when the chance has fallen under 55 in a hundred on the march or 40 while gathering, when nobody is left to go, when somebody he cannot beat, or snow, bars every way, when he may no longer want the place, and after 10 turns in any case. Armies then go back to their posts, and he may choose again.

**Holding on.** An army in a capital it has won stays there while an enemy within 12 hexes could take it from the garrison, as long as another army guards the seat. In the place of his own goal it stays for nothing else either: elsewhere it may be called to the next aim.

**Raising men for it.** While he has an aim he trains more than in peace: another main army and a small one, first in the city where they meet. Then, and whenever he has more than 2,500 coin, he may spend a larger share of his income on their grain. Coin, grain, men and bronze set the limit as ever.

**Nothing tells the player.** No aim is in news, a refusal or anything the engine answers. He sees armies when he sees them.

**An older save** has no aims. Each faction chooses when its turn comes. An aim that does not fit, such as one on a place that is not on the map or with armies that are no more, is put right or dropped.

- **Those who trade metal** (`friends` and `trades`). A faction that arms its men with bronze and lacks copper or tin has it from the faction whose mines are nearest by road. This is read off the map once, so an empty store or a cut road changes nothing. Today it is one pair, Tallas and Almadena. Between two stewards of such a pair there is no war at all: their armies do not attack each other, garrisons let them through, and neither takes a place that was the other's from the start. So Tallas can never win tin mines by itself.
- **The player as one of the pair** decides for himself. His partner starts no war on him as long as both sell to each other. That ends when he shuts the trade, or holds a place that was the partner's. The partner defends itself against him in any case.
- **What he takes.** A steward's army takes a place that was its faction's from the start whenever it walks in, and otherwise only the place it set out for. Nobody loses a town to an army that was passing.
- **A garrison stays.** Before it leaves a capital that was never its faction's, the army leaves as many units of foot there as such a place has at the start, if at least two units go on. A capital he has taken back stands empty until he has trained a garrison for it.
- **The battle** is settled inside the turn, by the rule in "Settling a battle", with a seed of the campaign. All that follows is the same as after any battle. It never stops the player and is not in his count of battles. If the player is on either side, it waits for him as ever.
- **Not in it:** fleets that carry armies, battles at sea between others, levels of difficulty, and raids on each other's caravans.

### How a steward keeps house

Before the books are closed at the end of a turn (`src/campaign/treasurer.ts`), by the same rules and prices as the player. Nothing of it is told to the player.

1. **He feeds.** When the store would not last two turns he buys grain. When he cannot pay for it he sends units home, those first who eat most for what they are worth, until nobody starves.
2. **He sets taxes:** low when he has over 2,500 coin or less than a quarter of his men left, high when he has under 600 coin and more than half his men, otherwise normal.
3. **He makes up losses** of units in his cities.
4. **He fills the garrisons** of the capitals he holds up to what such a place starts with, those he has taken among them.
5. **He trains what his armies are short of:** first his two armies of the start, then a third as big as the main one, and with a war aim another small one and another main one. First in the city where the armies meet for the aim, then at his seat, at his border post and in his largest capitals. He stops when the grain he has to buy for all of them would cost more than 40 in 100 of the coin that comes in, or 75 with a war aim or over 2,500 coin. *Why more then:* Almadena, which buys most of its bread, otherwise sat on 6,000 coin and could not make good its losses.
6. **He repairs** what a capital lost when it was taken, with what coin is left: see "Buildings".
7. **Men over the garrison come out as an army** once there are 200, as before, and go to their post. Two armies of his in one of his cities become one, as long as it has no more units than his main army started with.

## The list of forces

#341. Eric, Dec 25: a window with the full state of his armies, with generals, places and troops, and what is in garrison. The rules side is `forces` in `src/campaign/forces.ts`: each man of the player's once, in an army, aboard a ship or inside a place. Armies under a general come first, then by men. Places come with nobody inside too, at the end. It tells only of his own.

**On the map:** a capital or town with a general inside flies a small star flag, one for each general, stacked on one pole. The same for another faction's place, when the player sees it fully. A general whose army stands in the city has his army's banner and no flag.

## Ships

Spiral 5, first slice (#316). Eric, Dec 24: "Set up subagents to start working on spiral 5 (naval)". The map, the harbor panel and the drawing came on later branches, and trade ships after them: "Metal by ship". Then new towns: "Founding a town". **Not in it:** naval supply, the lake fleet on Lake Pend Oreille.

**A campaign in which nobody builds a ship is exactly the campaign it was.** The state then has no `fleets` and no `shipyards`, and older saves load as they are.

### The types

Eric approved the kind of ship each navy has, Aquilar's on Dec 24: option A of `docs/units/warship-options.md`. **The numbers of all three are first guesses.** Nobody has played with them. They are plain data in `src/campaign/ships.ts`: one line a type, and one list that says who builds what. One line is one squadron, bought like a unit of soldiers. The four ratings run from 1, poor, to 10, best.

| Squadron | Who | Hull | Speed | Ram | Marines | Coin | Men | Grain a turn | Turns to build | Carries |
|---|---|---|---|---|---|---|---|---|---|---|
| Sunbeaks | Almadena: few and costly. They ram | 8 | 4 | 9 | 8 | 860 | 120 | 12 | 3 | 200 men |
| Fin Boats | Morivik: many, light, fast. They outrun | 3 | 8 | 3 | 3 | 460 | 60 | 6 | 1 | 160 men |
| Span Galleys | Aquilar: River Marines and a boarding bridge. They board | 5 | 4 | 2 | 9 | 540 | 140 | 14 | 2 | 200 men |

- **The designer proposed** the ratings, coin and men. Turns to build and men carried are the Campaign agent's.
- **The harbor decides the ship** (Eric, Dec 27: "Ship types are based on where they are built"). Whoever holds it builds the ships of the people who live there: Morivik in Avalon builds Sunbeaks, Tallas at the Columbia mouth Fin Boats. Nobody builds the ships of his own people in a harbor of others. So a fleet can have squadrons of several kinds, built or captured.
- **Crew and bronze for a harbor taken from others.** The Lead's rule, which Eric has not seen: what the region lacks comes over the water from his other harbors, the nearest first, one of each region, and none that an enemy shuts in. Without it nobody could ever build in Avalon, which has 100 men at most and no bronze. A harbor that was his from the start has to do with its own, as before.
- **Tallas has no shipwrights of its own.** At Lewiston nobody can build, whoever holds it. The computer's Tallas builds too once it has a harbor of others.
- **Whose colors:** every ship wears those of the faction that leads the fleet, never those of the people who build her (Eric, Dec 27).
- **Sunbeaks are stronger than their ratings** (Eric, Dec 28: stronger in the battle, at the same price). In a battle, fought or settled, their hull counts as 16 against rams, and their 8 marines hold like 14 when they are boarded, because the deck is high (`SEA_OWN`). Marines were 5 until then. A storm goes by the hull of 8.
- **Sunbeaks take bronze** (Eric, Dec 25): 12 for a squadron, for the rams. A first guess, a little more than a unit of Kiln Riders. It comes out of the stores of the capital of the harbor's region and those it can draw on, as for soldiers. The other ships need none. Mending a hull takes none either.
- **An island gets no bronze** by road, and never has the 120 men for a crew. So Almadena itself cannot build on its islands. A harbor names the men it lacks before the bronze.

### Harbors and building

- **The 35 harbors** are those of `data/hex/movement-10mi.json`. Whoever holds the town that sits on a harbor holds it. A harbor without a town belongs to whoever holds its region.
- **`build`** takes coin from the treasury and the crew from the men of the region at once. The ship is afloat at the start of the turn when its time is up. It joins the fleet that lies there, or is a fleet of its own.
- **At a time** a great harbor builds 3, a good one 2, a poor one 1.
- **Nobody builds** while an enemy army stands in or beside the harbor or an enemy fleet guards its water. Nor in a region whose capital somebody else holds.
- **A ship on the stocks** is lost when the harbor is no longer his when a turn begins.
- **Crews eat** 1 grain a turn for ten men, rounded up for each ship. It is a line of its own in the accounts. Crews never leave for hunger. An army aboard eats and goes hungry like any other.
- **Mending.** At the start of a turn a ship in a harbor of its own gets back 50 of its hull of 100, for nothing.

### Voyages

- **Where.** Every hex with `water` in the movement file and the rivers boats go up in `rivers-10mi.json`. On a river a ship goes only from hex to hex along it.
- **What it costs** comes from the movement file: 0.12 a hex at sea and along the coast, 0.10 in sheltered water, 0.36 up a river and 0.15 down. The faction's river trait counts (Aquilar pays 60 in 100). A fleet has the pace of its slowest squadron. At sea that is 40 in 100 at speed 4 and 60 at speed 8 (`SEA_PACE`), and on a river twice as much (`RIVER_PACE`). The cost is divided by it and rounded up to a hundredth for each step. A turn has the same 24 points as for an army.
- **The whole coast takes two seasons** (Eric, Dec 24: "2 seasons, end to end"). From Esquimalt to San Diego Bay is 16.8 points at pace 100: 28 for Fin Boats and 42 for the others, of 24 a turn. Before that every fleet crossed it in one. His words are about the coast, so the pace on rivers stayed.
- **`sail`** goes as far as the turn allows and keeps a far goal. It sails on when the next turn begins, before the armies march. To its own hex it means: stop.
- **A fleet of his own in the goal** is joined, unless both carry an army. With several there, the oldest. See "Splitting a fleet".
- **A fleet does not lie** in the hex of a capital or town that others hold. It may pass by.
- **The summer wind is Eric's question** ("Should summer wind slow ships going north?"). It is built and switched off: `SUMMER_WIND` in `src/campaign/rules.ts`. On, a step north on open or coastal water in summer costs half as much again.

### Splitting a fleet

#319. `detach`: some of a fleet's squadrons, not all, become a fleet of their own in the same hex. It has what the old fleet has left of the season. The old one keeps its goal and the army aboard, and has to have room for all its men. The order is refused in words: nothing picked, a squadron that is not in the fleet, nobody left in it, no room for the army.

**Two fleets of his in one hex** are two fleets for orders and one for everything that happens to them there:

- **Sailing out:** each has its own movement and its own orders. The slowest squadron no longer holds the others back.
- **Joining again:** `sail` at a hex with a fleet of his joins it. In the same hex too, so the order to sail where it lies means "join" for a fleet without a goal. Together they have what the more tired of the two has left.
- **A new squadron** in that harbor joins the oldest fleet there that is not under way to a goal.
- **A battle there** is fought by all of them, as one. The one worth most leads, and its name is in the report, which counts the squadrons, the losses and the men aboard of all. The news names the others. The dice are the same as if they were one fleet, and so is the result. Together they slip away or do not, and beaten they run to the same harbor. Each loses the men who were on its own squadrons. *This also holds for the stewards' fleets, and changes what was: two fleets in one hex could not be attacked at all.*
- **The mouths:** leave to pass belongs to the faction, so each has it or none has. A part that leaves a mouth he has lost cannot go back.
- **Sight and fog:** two in one hex see what one sees. A part sent away is one more lookout, like any fleet.
- **Storms:** fleets that lie out in one hex have one weather. One throw decides for all of them, against the danger each is in. On a voyage each has its own luck.

**No trick comes of it.** The tests hold each of these:

- **No movement:** a part has what the whole had, and joined fleets have the smaller of the two.
- **No storm dodged:** joining a fleet that has less of the season left means having waited for it. Out at sea in winter the other fleet throws the dice for that time as it joins, and may be lost before it does. Without this, one squadron could sail the season away for all and 2 fleets in 100 would meet a storm where 60 should. Single squadrons lose as much hull as the whole fleet does.
- **No fleet that cannot be caught:** parts in one hex fight as one. Parts in several hexes guard each other's water, so an attack may now start from water that another hex of theirs guards when there is no other way. In every one of the random ways the tests split and spread a fleet, whoever could attack the whole can attack a part. It does take one attack for each hex, and an attack ends the attacker's turn.
- **No more blows:** 5 Sunbeaks that attack 8 Span Galleys together destroy 0.93 coin for each they lose, as 3 and 2 it is 0.42, one by one 0.21.

**The stewards never split.** They keep one fleet in one harbor and hunt only what it can beat. In parts it could beat less, and the numbers above say it would lose more. They do judge a player's hex by all the squadrons in it, so single squadrons are no bait.

**What is still weak:** one squadron guards as much water as a great fleet and shuts a harbor just as well. That was so before, but splitting makes it cheap to shut several. And two older ways to spend the season at once cost no danger: an attack, and taking a tired army aboard on an open winter shore. Neither needs a split fleet.

### Winter at sea

Eric, Dec 24: "winter is more dangerous on the ocean. Work out what that looks like and how it works." He has not seen the numbers yet: they are `STORM` in `src/campaign/rules.ts`, and first guesses.

- **The danger is time.** In winter every point of the season that a fleet spends on open or coastal water brings a storm nearer. A whole winter turn out there means a storm 60 times in 100, a quarter of it 15 times. Lying still at sea until the turn ends counts like sailing. The dice are never rounded, so many short orders are as dangerous as one long one. Only the number he reads is.
- **Where it is safe:** in any harbor, whoever holds it, in sheltered water such as the bays and Puget Sound, and on rivers. So a winter voyage is best made in short legs from harbor to harbor, and harbors on the way are worth holding.
- **A storm damages every squadron** by 10 to 110 in 100 of its hull at hull rating 5, times 8 over the rating plus 3. Whole Sunbeaks always live through one, Span Galleys sink about 1 time in 10, Fin Boats about 1 in 3. A damaged squadron sinks sooner, and only a harbor of its own mends it.
- **An army aboard** loses the men on the squadrons that sink, as in a sea battle.
- **It strikes on the way:** before the fleet arrives or attacks. A fleet that is lost does neither.
- **He is told before he sails.** `plan` gives the chance for each turn of the voyage (`storms`), so an autumn voyage that runs into winter says so. `storm` gives it for a fleet that stays where it is.
- **Running for harbor** (`refuge`, #319). For a fleet out on open or coastal water the engine names the harbor, the sheltered water or the river with the least chance of a storm on the whole way there, by the way `sail` would take. It counts time out at sea and not distance, so a longer way through a bay beats a shorter one along the coast. Of places that are equally safe he gets the one he reaches in the fewest turns, then a harbor of his own, then any harbor, then the nearest. So outside winter it is the nearest harbor of his own that he reaches this turn, if there is one. The voyage may take more than one turn. It offers only harbors he has found, goes round enemy fleets he sees, and says nothing of those he does not. A fleet that lies safe, or has no way to a safe place, gets no answer.
- **It is the same for everybody.** A steward hunts nobody in winter and brings his ships home.

### An army aboard

- **`embark`:** an army goes aboard a fleet if the fleet has room for its men. With `units` only those go, and the others stay as an army. Men who come later join the army that is aboard, by the rules for joining (at most 20 units, and the one with the general keeps its name), so a fleet always carries one army.
- **From another hex** the army marches to the fleet first (Eric, Dec 25). It remembers the fleet in `boards`, goes aboard when it is there, this turn or later, and follows the fleet to another shore. When the fleet sails to where no army can walk, or the army is halted, marches elsewhere or is told to hold, that ends. A fleet at sea cannot be boarded.
- **With too little of the season left** it waits beside the fleet and goes aboard at the start of the next turn.
- **`land`:** it goes ashore in the fleet's hex or one beside it that ships can reach, on ground an army can stand on.
- **The price** is in the movement file: 1 point in a harbor of its own, 3 on any other shore, each time.
- **The season is spent once for both.** Going aboard leaves army and fleet with what the more tired of the two has, less the price. A voyage costs the army what it costs the fleet. So nobody marches, sails and marches again on three allowances.
- **At sea it is in no list of armies:** nobody meets it, it holds no ground and guards nothing. Its far goal, its order to stand and its way to join another end.
- **An empty town or capital** can be taken straight from the sea. One with a garrison cannot, nor a hex with an enemy army in it: the army goes ashore beside it and attacks by land.
- **Storming from the ships** (#316) is only for a hex that nobody can walk to in any season. Of all harbors and places on the map that is Cuyler Harbor alone. There `land` on whoever holds it is an attack.
  - It takes the same price as going ashore, and the rest of the army's season. At peace it is refused, and so it is for an army far smaller than the defenders.
  - The battle is one for a town, with its gate, played or settled like any other. The one who storms gets no worse odds for it. Until it is settled the army stands in the hex of its fleet, or on the water beside it when the fleet lies in that harbor.
  - **If it wins,** it stands ashore and the town is its own. **If it is beaten or nobody wins,** those who are left are aboard again and can try once more next turn. Without its ships it scatters.
  - Only the player does this. The others never put an army on ships, so a town at Cuyler Harbor is safe from them while somebody is inside.

### Passage

Eric, Dec 22: whoever holds the mouth of a river or bay decides what passes ("The tin road" in `ROADMAP.md`).

- **There are two mouths,** `PASSAGES` in `src/campaign/rules.ts`: the Columbia, held with the harbor Columbia Mouth, which is the town of Astoria, and the Golden Gate, held with San Francisco Bay, which is the capital Moraga. At the start Morivik holds the first and Aquilar the second.
- **Only its holder sails into a mouth,** from either side, and whoever has leave by a treaty (#378, see "War, peace and envoys").
- **There is no way round it.** Hexes are 10 miles wide, so the bay and the sea touch across land in the data. Every such step is closed. The tests close each mouth and find no other way in.
- **Taking the harbor by land opens it** at once. A fleet that lies in the mouth when it changes hands may still leave to either side: it had leave when it went in.
- **It is one function,** `mayEnter` in `src/campaign/water.ts`. Metal by ship asks it for the seller and for the buyer.
- **Tin still comes from Almadena.** Fleets carry no goods, and trade ships ask the same rule. With the mouth in Morivik's hands no water leads from any harbor outside the river to a hex of Tallas's, for Almadena, Tallas or Aquilar. The tests hold this.

### Enemy fleets

- **A fleet guards** its own hex and the water hexes beside it. An enemy's voyage goes round guarded water. With no other way it stops before it and loses its goal.
- **A battle comes only of an attack:** the order to sail at an enemy fleet in sight. It has to have enough of the season left to reach it.
- **The fog** is that of the armies, with fleets as lookouts too: he counts ships within 3 hexes, sees a banner within 12 hexes or near his land, and nothing else. A fleet that is not in sight is in no answer. It is noticed on the way, and the voyage then picks its way again. It is never attacked by surprise.
- **At sea** two factions of the computer do not fight each other, also when their armies do.

### Sea battles

One between two others is settled at once. One of the player's waits until he fights it or has it settled (#379, see "A battle that waits" below). Settled, it goes by `clash` in `src/campaign/seabattle.ts`, as follows. The seed comes from the campaign's own random numbers, so the same campaign has the same battle.

1. **Slipping away.** A fleet that is attacked by a slower one and is worth less coin than it does not fight. It runs to its nearest harbor, and the attacker's turn at sea is over all the same. A fleet that lies in a harbor of its own is caught there.
2. **In each round** every squadron strikes one of the other side, picked at random, all at the same moment. 32 strokes in 100 reach the enemy, 5 more or fewer for each point of speed between the two, and up to 12 more for the side with more squadrons (12 times the difference over the sum of both, rounded down: 1 more at 4 against 3, 4 more at 4 against 2). The other side has as many fewer.
3. **The first round is the charge.** A stroke takes 50 in 100 times ram over hull. From the second round on the ram has half that weight, and the men on deck fight too: 64 in 100 times the third power of the squadron's own marines, over the enemy's marines. So Span Galleys take nearly a whole squadron of Fin Boats with one good stroke and about a third of one of Sunbeaks, and Fin Boats hardly board at all. Luck makes it 0.1 to 1.5 of that. Half of a stroke is as weak as the hull it comes from is worn, the other half is not.
4. **A side breaks off** when what it has left is worth under 30 in 100 of what it came with, and less than the other side has. If the winner is faster it strikes once more. After 30 rounds it is a draw. With 20, one in four between 4 Sunbeaks and 8 Fin Boats ended so, and none of 200 that were fought.
5. **Men aboard** do not fight. As many drown as were on the squadrons of their fleet that were lost, spread evenly over all units, the general's guard too.
6. **The beaten fleet runs** to the nearest harbor of its own with no enemy before it, at any distance, through no mouth that is shut to it. With none it stays in the harbor it lies in, or is lost with all aboard.
7. **The attacker** sails no more that turn. The defender stays where it is if it wins.
8. **The report** is on the event `seaBattle`. `won` and `lost` count sea battles too. A fleet that slips away is no battle.
9. **The film** (`film` in the report, #319) is what the rounds did, for the map to show: the hull of every squadron before the first round and after each one, in the order the fleet had when the battle began. When a faster winner strikes once more, that is one picture more than there were rounds. It only writes down what the dice did and throws none.
10. **Taken, not sunk:** a squadron counts as taken when the rams alone would have left it afloat in the round it was lost, and one of the squadrons that boarded it in that round is still afloat after it. Span Galleys take most of what they beat, Sunbeaks sink more than half of the Span Galleys they beat. 
11. **The winner keeps what he has taken** (Eric, Dec 27). Those squadrons join his fleet, with 30 of their hull of 100 at most (`PRIZE_HULL`), and a harbor of his own mends them in two turns. After a draw nobody keeps any, and what the loser took goes down with the battle. With several fleets of the winner in the hex, the first that is still afloat gets them. The crew is not paid for: it is the winner's own marines and whoever stays aboard. The report counts them (`prizes`), and the card says "2 squadrons captured".

**No report is in the state or in a save.** It is in the events of the one order that brought the battle and nowhere else, so the film adds 0 bytes to a save. In the events it is about 450 bytes for a usual battle and under 2,000 with 20 squadrons on each side.

#### A battle that waits

#379, step 3. What the player can choose is the same as on land: fight it or settle it.

- **When.** Two fleets fight and one side is his, whoever attacks. The state then has `seaBattle`, with who fights, where, and the seed. The attacker has sailed, with the weather on its way. Nothing else has happened yet, and no news tells of the battle. A fleet that slips away does so at once and never waits.
- **While it waits** every other order is refused. The order `seaBattle` ends it.
- **When a turn begins** it stops everything. `waiting` lists the fleets that have not sailed. After the battle they sail on, which may bring the next one, and only then do the armies march. Fleets that are gone by then are skipped. A battle by his own order has no such list, and sets nobody going.
- **Settled,** it has the result, the report and the film that its seed always gives.
- **The offer** (`SeaApi.settling`) fights 100 battles between the same fleets (`SEA_ODDS_RUNS`), with seeds that come from its own and never from the campaign's. The real one is among them, so the result is never outside what the offer says. The odds are in whole tens, and what is missing to a hundred are draws. A side has 0 only if it never won, and 100 only if it won every time.
- **What a stop changes.** The campaign goes on exactly as if the battle had been settled inside the turn. Only two things differ. The news is told in two parts, so a fleet that comes into sight may be told of before the battle, or once more after it. And he keeps the ground he saw while he waited, a hex or two in some campaigns.

#### How a played battle is read

A squadron is drawn as 3 ships (`SQUADRON_SHIPS`). **Eric's (Dec 27):** the winner keeps a squadron if he holds 2 of its 3 ships, boarded or stuck, and gets back his own. **Still the Lead's assumptions, for Eric to judge:** the hull of 30 at most, that the third ship of a captured squadron is lost, that nobody keeps anything after a draw, and how hulls are added up.

1. **Hull.** What is left of a squadron is the hulls of the ships it still has, added up, divided by 3 and rounded up. With none left it is gone.
2. **The winner holds the water.** He gets back his own ships that were taken and are afloat. He holds every ship of the beaten side that is afloat and was taken or cannot get away (`stuck`). All others that are afloat have escaped.
3. **Prizes.** He keeps a beaten squadron when he holds at least 2 of its 3 ships (`PRIZE_SHIPS`), with the hull of those, by the same division, and at most 30 (`PRIZE_HULL`). One of it that escaped is lost. With fewer the squadron stays with the beaten side, and is what escaped.
4. **A draw.** Both fleets are gone, or they part: nobody lost a hull point, a marine or a ship for 4 minutes (`QUIET`), or the battle has lasted 30 (`DUSK`). Nobody keeps anything. Ships that were taken are lost to both, and `stuck` ones get away.
5. **All that follows** is the same code as after a settled battle: who drowns, whom the prizes join, where the beaten run. The report says `played`, has 0 rounds and no film. A winner whose own ships are all sunk sails on in those he took, and an army that was aboard has drowned.
6. **Refused** is a result with squadrons that did not fight, with another number of ships than 3 for each, with a hull that is no whole number from 0 to 100, or with a winner that is none.

The 3 to 1 rule of the armies does not hold at sea: a small fleet may attack a big one.

**What each navy does.** Coin destroyed in a round for each 100 coin of ships, by the rule with average luck and as many squadrons on both sides:

| | In the charge | In each round after it |
|---|---|---|
| Sunbeaks against Span Galleys | 13 and 3 | 13 and 15 |
| Sunbeaks against Fin Boats | 5 and 7 | 6 and 5 |
| Span Galleys against Fin Boats | 3 and 15 | 9 and 8 |

- **Almadena rams:** it does over four times Aquilar's damage in the charge. Squadron for squadron it beats both others nearly always.
- **Aquilar boards:** for the same coin it does a little more than Almadena in every round after the charge, and takes what it beats. It needs more ships than Almadena has.
- **Morivik comes in numbers:** its strokes land more often, and with a third more squadrons than Aquilar it wins more often than not.

**The same coin is about even again.** The Sunbeak was too dear for what it did: 3 of them won 0 of 100 against 5 Span Galleys. Eric made her stronger at the same price (Dec 28). Fought with the computer on both sides, 200 battles for each line and 100 for the last, and settled 2,000 times, won by the first in a hundred:

| | Price | Fought | Settled |
|---|---|---|---|
| 3 Sunbeaks against 5 Span Galleys | 2,580 and 2,700 | 30 | 38 |
| 5 against 8 | 4,300 and 4,320 | 63 | 43 |
| 3 Sunbeaks against 6 Fin Boats | 2,580 and 2,760 | 40 | 60 |
| 4 against 8 | 3,440 and 3,680 | 54 | 60 |
| 6 Span Galleys against 7 Fin Boats | 3,240 and 3,220 | 45 | 58 |

Damaged squadrons are mended for nothing, so a long war still favors whoever loses hull and not squadrons.

### Settling at sea: the measured battles

#379. The player chooses between fighting a sea battle and settling it, so both have to come to about the same. Until then they did not: 4 Span Galleys won against 4 Sunbeaks 69 times in 100 when it was fought, and once when it was settled.

**How it was measured.** `tests/campaign/settling/sea.ts` makes 243 battles: 138 between whole fleets of one kind, 45 between worn fleets of one kind (hull 20 to 100), and 60 between mixed fleets, with 1 to 8 squadrons a side. In the last two neither side is worth over two and a half times the other. Each is fought in `src/naval` with the computer on both sides, which change places every second time, and is read into the campaign as a played battle is. 77 of the 243 were kept back. Which ones was in the script before the first battle was fought, and they were scored after the numbers were committed. The other 166 were fought 60 times each and the numbers judged by them. The 77 were fought 100 times each.

**Three sets of battles.** The first was fought on Dec 27, the second and the third on Dec 28, each after a change of the ships, and each with dice of its own and other sizes kept back. The numbers below are of the third. The form of the rule was found on the second set, all of it, and its numbers were then fitted to the third.

**What the rule is,** in `clash` and `SEA_STROKE`:

- **The hull and the men of a squadron are counted apart.** Rams wear the hull, boarding wears the men. Without a hull a squadron sinks, without men it is captured. Before, one number stood for both, and Sunbeaks captured Span Galleys that they sink when it is fought.
- **Many fast boats get around an enemy.** A point of speed counts for more with every other squadron of the own side, up to 8. This closed the largest gap, as many Fin Boats against as many Span Galleys. The side with more squadrons no longer gets anything beside that.
- **Boarding goes by the third power of a squadron's own marines,** over the marines and the deck of the enemy (`SEA_OWN`: the Sunbeak's hull, marines and high deck as they are in the battle).
- **28 in 100 of a ram do not depend on the worn hull** it comes from. The marines of a worn ship are whole.
- **30 rounds at most,** so that few battles end in a draw.

**The battles kept back,** settled 400 times each. Each column has its own battles and its own ships, so they compare only roughly:

| | Before Dec 27 | Dec 27 | Dec 28, morning | Now | Aim |
|---|---|---|---|---|---|
| Battles kept back | 56 | 56 | 77 | 77 | |
| Mean gap in battles won, in 100 | 20.8 | 7.4 | 5.0 | 3.3 | 8 |
| of one kind, worn, mixed | 18.4, 28.8, 17.4 | 5.3, 10.3, 7.4 | 4.5, 6.8, 4.7 | 2.9, 3.3, 4.2 | |
| Wrong winner, where one side won by 20 or more | 9 | 2 | 3 | 1 | 0 |
| Settled over 99.5, and lost in more than 3 of 100 when fought | 11 | 3 | 1 | 0 | 0 |
| Squadrons lost, off by, for each side | 0.90 | 0.52 | 0.45 | 0.39 | about 0.5 |
| Squadrons captured, off by | 0.66 | 0.40 | 0.36 | 0.21 | |

**Pairings,** won by the first in a hundred, 200 battles fought for each:

| | Fought | Settled |
|---|---|---|
| 3 Sunbeaks against 5 Span Galleys | 53 | 48 |
| 5 Sunbeaks against 8 Span Galleys | 69 | 57 |
| 3 Sunbeaks against 6 Fin Boats | 52 | 64 |
| 4 Sunbeaks against 8 Fin Boats | 64 | 57 |
| 4 Span Galleys against 4 Sunbeaks | 0 | 1 |
| 4 Span Galleys against 3 Sunbeaks | 11 | 18 |
| 3 Span Galleys against 2 Sunbeaks | 21 | 34 |
| 4 Span Galleys against 2 Sunbeaks | 92 | 73 |
| 4 Fin Boats against 4 Span Galleys | 36 | 32 |
| 6 Fin Boats against 6 Span Galleys | 52 | 36 |
| 7 Fin Boats against 7 Span Galleys | 42 | 48 |

The Lead of Phases 4 and 5 fought the first four 200 times as well, with other dice: 44, 69, 56 and 59.

**What is still off:**

- **One of the kept battles has the wrong winner:** 4 worn squadrons, 3 of Sunbeaks and 1 of Fin Boats, against 6 worn ones of all three kinds. The first won 38 of 100 fought, and 71 settled.
- **A few close pairings lie 10 to 20 apart,** as 4 Span Galleys against 2 Sunbeaks and 6 Fin Boats against 6 Span Galleys above.
- **Settled Sunbeaks sink too many Span Galleys when they are far stronger.** 8 against 6 sink 2.4 squadrons settled and 0.9 fought. The Span Galleys flee when their marines are spent, and settling does not know that.
- **Sunbeaks take too few Fin Boats.** 8 against 6 take 3.9 squadrons fought and 2.5 settled.

**Above 8 squadrons** nothing is fought, so nothing can be compared. Settled, nothing jumps between 8 and 9, and a bigger or a fresher fleet never did worse in any of the pairings tried.

**In whole campaigns.** 80 of ten years with a player who only builds warships (`navy` in `tests/campaign/wars/`), 20 for each faction, always the same seeds. Without a player's fleet the stewards build none, so there is no war at sea.

| | Before Dec 27 | Dec 28, morning | Now |
|---|---|---|---|
| Sea battles in a campaign | 4.7 | 5.7 | 6.1 |
| Almadena's player against Aquilar, won | 25 of 54 | 35 of 47 | 17 of 31 |
| Aquilar's player against Almadena, won | 23 of 109 | 21 of 110 | 16 of 104 |
| Aquilar's player against Tallas, won | 3 of 11 | 3 of 7 | 5 of 7 |
| Morivik's player against Tallas, won | 23 of 152 | 31 of 224 | 53 of 277 |
| Morivik's player against Aquilar, won | 0 of 47 | 0 of 69 | 1 of 68 |
| Almadena's squadrons at the end | 1.9 | 2.5 | 2.2 |
| Regions at the end: Aquilar, Tallas, Almadena, Morivik | 13.6, 14.3, 14.8, 11.3 | 13.6, 14.5, 14.7, 11.2 | 13.6, 14.3, 14.8, 11.3 |
| Tin sent to Tallas | 54 | 54 | 53 |

In the 31 battles of Almadena's player there were 2.7 squadrons of theirs against 5.0 on average. The land and the tin road stay as they were. This player never sails out, so it says little about a player who does.

**To measure again,** after a change in `src/naval` or in the ships, with a folder of your own:

```
npx tsx tests/campaign/settling/sea.ts fight <folder> fit 60 600
npx tsx tests/campaign/settling/sea.ts score <folder> fit all
npx tsx tests/campaign/settling/sea.ts pair 4 span 4 sunbeak 200
```

`fight` goes on where it stopped, and can be split over several processes with a part and the number of parts at the end. With `kept` in place of `fit` it does the battles kept back. They have been seen now, so whoever fits again should draw others, with another seed in `cases`.

### The stewards' ships

- **None before the player has some.** A steward with ships of his own builds up to the worth of the player's fleet, and never beyond 3,000 coin. He keeps 600 coin and two turns' grain money.
- **They lie** in the mouth he holds, or else in his best harbor nearest the seat: Morivik at the Columbia, Aquilar in San Francisco Bay, Almadena in San Diego Bay.
- **They go for** a player's fleet within 12 hexes of one of his harbors that they can beat (80 in 100 of its worth), and go home after it.
- **They never** carry an army or attack a harbor. Tallas's steward has no ships.

### What the ship numbers rest on

Guesses, all of them: everything in the table of types, the pace by speed, how many a harbor builds, 50 hull a turn, 3,000 coin, 12 hexes, the wind's 150 in 100. Fitted to fought battles: the numbers of the sea battle that is settled. Not guesses: the costs of sailing, boarding and landing, the harbors, the rivers and who holds what, which come from the map data.

## End of turn

In this order:

1. Metal: every faction that is short of bronze sends for a load, and one whose forges want iron or arms for another, the player first. Caravans already on the road or at sea go on, and storms strike trade ships. Then the mines give, the foundries work, and then the forges (see "The tin road" and "Foundries, forges and better arms").
2. Winter storms strike ships at sea, and the stewards spend: see "How a steward keeps house".
3. Good turns are counted for every region, and an enemy in a region holds up what grows there (see "How a city grows").
4. The books are closed for everybody: coin and grain come in, everybody eats, men leave where there is no grain, men come of age, and whoever has trained long enough joins the garrison.
5. The next season begins. Founded towns stand, places that are done have grown, and roads that are done are paved. A capital may take its new name. Engines that armies have built before a city are ready. New generals come of age. Fleets are rested and mended, and ships that are ready are afloat.
6. If it is winter, every army standing on a closed pass loses 15% of each unit, rounded to the nearest man (`snowLoss` in the movement file; Eric, Dec 22). This happens once a winter, to every faction, and the army may then march out.
7. Every army gets a full allowance back. Nothing is carried over.
8. Men come out of the other factions' capitals (see "Stewards"), and each steward looks at his war aim (see "War aims").
9. Fleets sail, by id: the player's toward their goals, the others as their steward says. A battle of the player's stops the turn here until it is over, and then the others sail on (#379). One between two others is settled at once.
10. By id, the player's armies with a goal walk on and the others do what their steward says. A battle between two others is settled at once and the walking goes on. If the player is in it, the walking stops there.

**Battles met while walking on.** The turn has already changed, and the battle has to be settled first. Then the armies that were still waiting go on, as part of the `battle` order. The engine knows them by their full allowance, because an army that has had its turn never has a full one. Nothing extra is stored, so a save made before the battle loses nothing. If a second army meets an enemy, there is a second battle, and so on. Each army attacks at most once a turn.

## Meeting an enemy

Whether an army of another faction is an enemy is said under "War, peace and envoys".

- Marching into an enemy's hex ends the march in the hex before it. The attacker waits there and the enemy stays where he is, so two enemies never share a hex, not even while a battle waits.
- Attacking uses up the rest of the attacker's march for this turn and drops his goal, however the battle ends.
- With several enemy armies in one hex in the open, the one with the most men fights, the oldest of equals. The others take no part. In their own city all of them fight.
- Until the battle is settled no other order is accepted, end of turn included.

## The two armies in battle

`battleArmies` gives the attacker as side 0, in the south and facing north, and the defenders as side 1. `ArmySpec.stand` is set for side 1 when it makes a stand and never for side 0. Units come in the order the army lists them, each with the men it has left, and the outcomes of the `battle` order must come back in the same order.

- **Where they stand** follows the shape of `ARMIES`, for any number of units: skirmishers ahead and spread to screen the line, foot in one or more lines, horse on the wings (right first), archers behind, the general at the back. More than two units of horse on a wing wait in rows behind the archers. A very deep army closes up its rows so that everybody is on the field.
- **A worn unit** gets only the width its men take up, by the Sim's own rule for how many stand in front (`startFiles`), so a worn army keeps the same gaps in a shorter line (#265).
- **The generals** are called "Aquilar General" and "Morivik General" in the battle, after their armies, so the log tells them apart. A general with a name of his own keeps it.
- **A dead general is not replaced in his army** (Eric, Dec 5). A captain leads it on: `led` is then `captain` and `captain` is empty (Eric, Dec 24).
- **The general is dead when his unit has no men left.** The contract does not say whether the man himself fell.

## The ground of a battle

From issue #229 (Phase 4). `battleSite` in `src/campaign/fields.ts` says where the pending battle is fought. The rules for slope and high ground are the battle's, in `docs/sim-spec.md`.

- **A real battlefield in the hex** (eleven hexes have one) is where the battle is fought.
- **Any other hex** has one to three kinds of country, the likeliest first. The battle is fought on one of the average maps of one of them (Eric, Dec 10: a fixed set of average maps, a few for each hex). Six ways in ten lead to the first kind. A mountain pass is always fought in a pass.
- **The step decides, not chance.** The same attack, from the same hex into the same hex, always meets the same ground. From another side it may be another.
- **Two passes are narrow: Sonora and Tioga** (Eric, Dec 31, after all passes inside the map were measured). `NARROW_PASSES` in `src/shared/hexmap.ts` names the one hex of each that carries its name. Every battle in it, from whichever side the attacker comes, is fought on the made-up ground of #410: a gap 25 m wide in a wall of rock, with a ledge on each side. Every other pass keeps the average maps of a pass.
  - **Whoever is attacked holds the gap** and makes a stand there without an order, as in a city. In the first test battles the computer otherwise left the gap and did worse than in the open.
  - **Where his men stand** (`holdNarrows`, `PASS_POSTS`): up to four units of foot in the gap, the strongest in front, up to eight of missile troops on the ledges, everybody else behind.
  - **On the ledges they have four times their missiles** (`PASS_SUPPLY`), as in the sandbox battle of #410.
  - **No compass,** because the ground is no real place. The attacker is in the south on the card.
- **At a capital or town** the battle keeps the level field with the wall.
- **Settling** takes the ground into account (Eric, Dec 25): see `SETTLE_GROUND` under "Settling a battle".
- **The map of the battle** has the first army's front at the top, not north. On real ground a compass rose shows where north is (Eric, Dec 25), and the card says where each side stands by the same compass. The open field has no compass, because it is no place in the world. The card then has the attacker in the south.

## The result of a battle

- Every unit's `left`, `killed` and `fled` must add up to the men it brought. Otherwise the result is refused and the battle still waits.
- **Men still running when the battle is decided** have fled if they are on the beaten side. On the winning side they are back in the ranks and count as left. After a draw everybody still running has fled. Render counts them (`src/render/campaign/outcome.ts`) on the tick the battle is decided.
- The killed are gone. **Half of the men who fled come back**, rounded down for each unit, on both sides. The other half are lost for good.
- A unit with no men is gone. An army with no units is gone.
- **Whoever loses runs,** and the winner takes the ground of a beaten defender: see "Whoever loses runs".
- **If another enemy army still holds the hex,** the winner stays outside it, unless he is far bigger than the largest army there. Then they all run, except those that make a stand.
- **A draw** moves nobody.
- **No battle starts again by itself.** The attacker has no march left and no goal, so another attack needs another order in another turn.
- `won` and `lost` count the player's battles. A draw counts as neither.

## Founding a town

Spiral 5 (#316). Eric, Dec 25: "Found new towns. Land men at a harbor without a town and pay coin; a small town starts there." `sites` in `src/shared/campaign.ts`, the order `found`.

- **Where.** At a harbor that no town holds and whose hex has no capital or town. There are 13 on the map. Three lie two or more hexes from any place: Bodega Harbor, Cuyler Harbor and Grays Harbor.
- **In anybody's region.** The region can be another faction's. The town is then a foothold there, like a town that holds out when its capital falls.
- **What it takes.** An army in the harbor's hex, by sea or on foot, with no army of another faction in it. Whole units of it stay as settlers, 60 to 160 men together. No general and no guard settles. They leave the army for good, and an army that settles whole is gone. 400 coin, paid at once. All numbers are first guesses (`FOUND` in `src/campaign/rules.ts`). An army aboard a fleet has to land first. Of two armies in the hex one settles, so men of both have to join first.
- **It stands four turns later,** at the start of the turn, as a town of size 1 with nobody inside. The books of the old turn are closed before, so it pays from the end of its first turn on.
- **Its name** is the harbor's without "Harbor", "Bay", "Mouth" or "Inlet". Not when a single word with an s at its end would be left (Grays, Bechers), nor when a place is called that already (Humboldt, Umpqua, Willapa). Multnomah is the name of a capital too, so its harbor's town is Multnomah Harbor.
- **While it is being built** it is no place yet: nothing is held, paid or built there. An army of another faction that ends a step in the hex destroys it, and coin and settlers are lost. That goes for a march through it, a flight, a battle won there and a landing. Men of a fallen garrison who run past are no army, and two factions that trade metal and never fight leave each other's alone. Whoever sees it is told who it was. The founder is told in any case. An army of the founder can stand there and guard it.
- **What it gives.** What any town of size 1 does: a little coin, and the harbor with its yard. It takes 15 in a hundred of what the region's land gives, from whoever has the capital's part. What it has comes off that part exactly, so the region gives as much as before. Mines and the men of the region stay with the capital. At size 1 it trains nobody.
- **On an island** (#316, ROADMAP "Island and coast cities") it grows, builds, trains and feeds whoever is inside like any other. What differs:
  - **Its forge counts for itself.** Each shore, the mainland or an island, counts only the arms, armor and iron that lie on it or are on the way to it. So ships bring iron to the forge of an island also while arms lie ready on the mainland. The iron can come from his own mines or be bought, by the rules in "Metal by ship".
  - **Iron that ships brought stays.** An island with a forge and without an iron mine of his sends none away again.
  - **Its harbor is its own** in a region that others hold. His ships load and land there, and a founder can supply the town that way.
  - **Finished arms, armor and bronze are not sent over** from his own mainland. Units of the island are fitted out from what its forge makes.
  - **It is attacked from the ground beside it,** like every place: an army lands first. Only Cuyler Harbor has no ground beside it, so an army storms it straight from its ships. See "An army aboard".
- **Its harbor** belongs to whoever holds the town. Ships others were building there are lost when it stands. It builds ships only while its holder has the region too, as in every town, and it builds those of the people whose harbor it was.
- **Tin still comes over the desert** (Eric, Dec 22). A town of Tallas at San Diego or San Pedro opens a way that is partly by sea, but it goes on by road through Vegas or Inyo and costs more than the road. Whoever holds those two still shuts it. The tests hold this for all 13.
- **From then on it is a town like any other:** it is garrisoned, taken, seen and lost by the same rules.
- **Who.** Only the player founds towns for now. A steward defends one he holds. He takes back what his faction founded or began with. One that the player founded in his land he goes for only as he goes for any weak place next door, now and then.
- **How the rules know it.** `Land` in `src/campaign/land.ts` is the map and its places as the files have them, and never changes. `Land.of(state)` gives the same with the founded towns that stand among the places, the harbors and the shares, and with every place of the size it has now. Every rule is handed that one, so none has to ask whether a town was founded. It is made once for each set of towns.
- **Old saves** have none, and load as before.

## Buildings

The rules are in `src/campaign/built.ts` (what stands, and what a capture leaves) and `src/campaign/buildings.ts` (who trains what, the orders, the panel). Issue #352. Eric, Dec 25: "in RTW the cities would build features like barracks, foundries, etc to improve the capabilities", and to the proposal: "All three parts, buildings first, and knock them down one if captured". This is the first part. City growth is the next section. Better troops follow.

- **A building decides who trains what,** and no longer the size of a city.

| Building | Levels | What it does |
|---|---|---|
| Barracks | 2 | 1: plain foot. 2: also the best foot of the faction |
| Range | 1 | Archers and skirmishers |
| Stables | 2 | 1: light horse, or heavy horse for a faction that has no light one. 2: also heavy horse |
| Market | 2 | More coin from the place: a share of all it gives, so it is worth most where a city is rich |
| Granary | 2 | More grain can be stored |
| Shipyard | 1 | One more squadron at a time in each harbor the place holds |
| Foundry | 2 | Bronze of copper and tin, 16 and 32 a turn |
| Forge | 2 | 1: arms of iron, 6 a turn. 2: also armor of iron and bronze, 10 pieces a turn |
| Wall | 1 | Of stone, with a gate that can be shut. Only a capital can have one |

- **At the start** every place has what it needs to train what it trained before this rule: a capital of size 3 barracks 1 and a range, one of size 4 or 5 barracks 2, a range and stables 2, a town of size 2 or 3 barracks 1. Towns of size 1 and founded towns have nothing. An older save counts as this.
- **Room.** A place has room for so many levels, by its size, and a town goes no higher than level 1. So a small capital can become a place that trains the best foot or horse, but not one that does everything. That is the choice.
- **How many it trains at a time** stays with the size, except that a town of size 1 with barracks, a range or stables trains one.
- **Whose troops.** Which types a level trains is asked for the faction that holds the place now. Aquilar and Morivik have no heavy horse, so they need no stables of level 2. Almadena has nothing but heavy horse, so her stables train it at level 1. Otherwise she would pay for a level that does nothing.
- **No level is offered that would do nothing** for the holder: no second level of stables for Aquilar, Morivik and Almadena, and no shipyard without a harbor. The panel then shows no next level. Barracks of level 2 stay with the capitals, because a town stops at level 1.
- **The shipyard** goes with the harbor. A town holds the one that belongs to it, and the capital every other harbor of its region: Carquinez and Bodega are both Solano's. When a town is founded at the capital's harbor, the capital's shipyard has nothing left to do.
- **One at a time** in each place. Coin is paid when it begins. It stands at the start of a turn, after the books of the old one are closed, so a market pays from the end of its first turn on. `abandon` in the same turn gives it back, later not. Nobody builds with an enemy at the gate, but what has begun goes on.
- **Captured.** Whoever takes a place finds every building one level lower, and a building of level 1 is gone (Eric, Dec 25). What was going up is lost, and its coin. This holds for every way a place changes hands, also for towns that fall with their capital, and for a place that is taken back. It is done where training is lost too (`fallen` in `src/campaign/economy.ts`), which looks at who held what before and after, so no way can be forgotten.
- **What he is told** of it is one line, after the one that says who took the place: "The sack of Yuba destroys its range and leaves its barracks and stables a level lower. Empire lost buildings too." Work that a capture ends he is told of only when it was his own. Of places that two others take from each other he hears nothing about buildings.
- **The other factions** build nothing new but smithies (#359) until Phase 5 gives them reasons. They do rebuild what a capital began the campaign with, or one that was taken twice would never train a man again: one work a turn for each faction, in the order in which it trains its men, first levels first, and only with 600 coin left over after its men and two turns of bread (`rebuild` in `src/campaign/buildings.ts`). They leave their towns alone, because they train nobody there.
- **In the state** (`built`, `works`) are only places that are no longer as they began, so a campaign in which nobody builds and nothing is taken is the same as before.
- **A wall of stone** (#373, #397) costs 800 coin and 4 turns. It goes round the city, so it takes none of its room, and a capital that is full can still have one. A town cannot: Eric's picks for sieges are about gates by the size of the town, and only the capitals have the men behind them to make a siege worth a season. **Each faction's seat has one** when a campaign begins, and in every older save as long as its faction still holds it. Everybody can see it (`PlaceView.walled`). A place without one keeps the wall and the open gate every battle at a city has had. "Your cities where nothing goes up" does not count a wall that could be built, or every full city would be on that list for good.
- **The other factions** build a wall only where the campaign began with one: `rebuild` gives a seat its wall back like its barracks.

### A capital that takes a new name

Issue #202. Eric, Dec 21: "Name doesn't change back. It stays." The rule is `rename` in `src/campaign/names.ts`. Which capital, its new name and what it takes are in the regions file (`renames`), and the rules name no place.

- **When.** As soon as the capital has everything the file asks for, at this time men inside and a wall of stone, whoever holds it. It is looked at after every order and at the start of every turn.
- **For good.** The state remembers it (`renamed`), so nothing that is lost later takes the name away, and neither does a new holder.
- **Never told beforehand.** No panel, plan or refusal says that a wall could do such a thing. The news gives the new name and no reason, and only to him who holds the city or has it in sight. Everybody else reads the new name on the map.
- **Every name follows,** because `Land.of(state)` has it: the place, its region ("the X region"), the roads to it, all news from then on, and the units that were raised there and are called after it.

## How a city grows

Issue #352, the second part. Eric, Dec 25: "how do cities grow and improve?", then "All three parts, buildings first".

The rules are in `src/campaign/growth.ts`, the numbers in `src/campaign/rules.ts` (`GROW`, `GROW_FULL`, `GROW_TURNS`).

- **Three things have to go well in its region,** all at once, for 4 turns in a row: it has men enough to recruit, everybody of the faction is fed this turn, and no army of an enemy stands in the region. One bad turn starts the count again.
- **Men enough** is 90 in a hundred of what the region holds at normal taxes. At low taxes 60 are enough, because people come of themselves. At high taxes a region never holds more than 70, so nothing grows. So low taxes are the way to grow soon, and to raise men in the same region meanwhile. High taxes are the way to pay for a war now. The tax that counts is the one when a turn ends, so low taxes only for the moment of the order bring nothing.
- **When it is counted:** at the end of the turn, as the books are about to be closed. What the panel shows as fulfilled then is what counts. The count is kept for every region of every faction by whoever holds its capital, up to 4 and no further, and starts again when the capital changes hands. It is not used up: with coin for it, several places of a region grow side by side.
- **Then he pays,** and the place grows by one size some turns later, at the start of a turn. All three have to be there when he gives the order too. It takes the place's one work, so nothing else goes up in it meanwhile. `abandon` stops it, and the coin comes back only in the same turn.
- **An enemy in the region** when a turn ends stops the work for that turn and does not end it. Only in the turn in which it begins he does not. Hunger and empty regions no longer stop what has begun.

| To size | Coin | Turns |
|---|---|---|
| Town, 2 and 3 | 150, 300 | 3, 4 |
| Capital, 4 and 5 | 800, 2,500 | 4, 6 |

- **How far.** A town to size 3, a capital to size 5. A town never becomes a capital.
- **What it brings** is what size brings everywhere: coin from its people, men, room for buildings and grain, training places, a larger garrison in a steward's hands. The panel asks the same functions for the next size, so it promises what then comes. The men a capital holds rise with it, so at normal taxes its region has to fill again before the next size.
- **It begins with no new building.** What a place began the campaign with goes by the size it had then (`born` of a `Place`), also for a steward who rebuilds. So a town of size 1 that grows still has nothing to train in, and its panel does not say otherwise.
- **Taken.** A place that is taken loses the work and its coin, and keeps its size. Its buildings drop as ever.
- **New towns** (#316) grow by the same rule.
- **A town in the land of others,** where somebody else holds the capital, has no men of its own, and the count of the region is not its holder's. It needs only bread and peace, both when he gives the order, and no turns in a row: the state has a count for each region and none for such a town. Peace there means no enemy army within 4 hexes of the town, which is as far as it sees. So he is never told of an army he cannot see.
- **The other factions** do not grow their cities yet. That is #353. The rule is written for any faction, and the count is kept for all.
- **How the rules know it.** `Land.of(state)` gives every place the size it has now, as it gives the founded towns, so whoever reads a size gets the new one and nobody has to ask. What does not depend on sizes, such as roads and sea lanes, is shared (`ground`) and not read again.
- **In the state** are only sizes that have changed, what grows, and the count of good turns where there are any. Older saves have none of it and load as before.

## Paved roads

Issue #306, "Road building is its own small step". Eric, Dec 21: "Each region can upgrade its major roads (dirt to paved)". The rules are in `src/campaign/paving.ts`, the numbers in `src/campaign/rules.ts` (`PAVE`).

- **All 98 roads begin as dirt.** Each joins two capitals. Whoever holds both can have it paved, from the panel of either.
- **What it costs:** 3 coin for each mile, paid at once, and a turn of work for each 100 miles begun, at least 2.
- **What it gives.** The movement file decides, by the season: a step on dirt costs 0.8, 0.6, 0.65 and 0.9 of the ground's price from spring to winter, on a paved road 0.45, 0.42, 0.45 and 0.5. So a way of its own length saves about four tenths in spring and winter and three tenths in summer and autumn. What a river, a ferry or a ford adds stays.
- **Who has it.** Everybody who comes along: armies of any faction, caravans, envoys. A caravan pays freight by what the road costs to march, so freight falls in step. Who trades metal with whom (`partners.ts`) goes by the roads as the files have them, or a road that somebody paves would choose Tallas a new supplier.
- **For good.** A paved road stays paved whoever takes the land. Work that is not done ends when one of the two capitals is lost, and the coin with it.
- **Refused** when an end is not his, with an enemy at the gate of either end, or without the coin. As many roads at a time as he can pay for.
- **`stop`** gives it up. The coin comes back only in the turn in which it began.
- **What he is told:** one line when a road of his is paved, and one when a capital is lost and the work with it. That another faction paves he hears nothing of. Roads are common knowledge, so the map draws every paved one (`paved`).
- **What the panel says it gives** (`RoadView.saves`) is worked out along the road itself, for his own people: "From end to end an army uses 81% of a turn's march in summer, not 112%, and 95% in winter, not 163%." When a pass on it closes in winter, it speaks of spring.
- **How the rules know it.** `Land.of(state)` has the marching map with the state's paved roads in it, so whoever asks what a step costs gets the new price and nobody has to ask for roads. It is built once for each set of paved roads and kept.
- **In the state** (`paving`) are only roads that are paved or being paved.
- **The other factions** pave the shortest way over their own roads from their seat to their border post, one road at a time, and only with coin they have too much of: 2,500 and two turns of bread are left after the price (`pavesOn`, `STEWARD_PAVES`).

## Foundries, forges and better arms

Issue #359. Eric, Dec 25: "We could use foundries and forges to combine mined metals into new objects for towns to be able to create more advanced units", and "forges: both, arms first": better arms and armor for the present troops first, then one new elite type for each faction.

The rules are in `src/campaign/metal.ts` (mines, foundries, forges), `caravans.ts` (what is sent for), `kit.ts` (arming men) and `armory.ts` (what a steward does). All numbers are in `rules.ts` and are first guesses.

### Iron, foundries and forges

- **Iron is mined and stored** like copper and tin, 6 a turn from a large mine and 2 from a small one. All four factions have some: Almadena 16 a turn, Tallas 14, Aquilar 6, Morivik 2.
- **A foundry** makes bronze of copper and tin, up to 16 a turn at level 1 and 32 at level 2. Without one the metals lie still.
- **A forge** makes 1 arms of 1 iron, up to 6 a turn. At level 2 it makes 10 pieces a turn, and also armor, 1 of 1 iron and 1 bronze.
- **Morivik forges slower and gets 2 pieces out of each iron** (`SMITH_WAYS`): 4 arms a turn at level 1 and 7 pieces at level 2. An odd piece costs a whole iron. Smiths of its age twisted and welded strips of little and poor iron into good blades, which took them longer. It digs 2 iron a turn and has the rest over land and sea from others, so with everybody's forge smithing was a mistake for it, not only a weak side. Cheaper freight for iron alone would be a rule nobody could explain, and iron out of its bogs a mine that is not on the map.
- **Arms or armor?** One piece after the other, each time the one its city has less of, and arms when it has as many of both. When only one can be made, because there is no bronze or no room, it makes that one.
- **Bronze for men comes first.** Where a faction has men who need bronze, a forge leaves the last 16 it can draw on. Aquilar's ordinary men need none and its elite does, so there it leaves the 4 of one unit, and sends for a load when it has fewer.
- **Smiths take metal as cities take arms:** from their own store first, then from the nearest cities of the faction they are joined to through land of its own. So a forge need not stand at the mine, and one forge can work the iron of a whole country. Each foundry first uses what lies in its own city, so that no city loses its metal to a neighbor who could have used his own. Then foundries, and after them forges, go in the order of the places.
- **At most 40 of each good in a place,** as ever. A forge with 40 arms in its city stops.
- **At the start** a foundry of level 1 stands in every capital with a copper or tin mine in its region that belongs to a people whose men need bronze. That is read off the map and the unit list: six for Tallas and four for Almadena. Those are all the cities where metal was made into bronze or could be sent, so nobody makes less than before, whatever road is cut. Almadena's seat has a forge besides (see "What each faction begins with"). A steward builds them up again like the rest of the start.
- **An old save** counts as having them. In a save where something was built before there were foundries, the buildings of such a city are listed, and the list lacks its foundry. It is added once, together with three turns of iron at every iron mine, as in a new campaign: when copper or tin lie at half of their mines or more, and no iron, arms or armor anywhere, because every campaign since then has some. Such a city may then have more levels than room, and simply builds nothing more.

### Arming men

- **How many.** 1 arms for 10 men on foot or 5 riders, rounded up, and 1 armor the same. Armor counts twice for a unit whose horses wear it, which is read off its bronze: Kiln Riders. Fitting costs 3 coin for an arms and 5 for an armor.
- **Any unit standing in a place** of his can be given what it lacks (`equip`), if the place can draw on enough: all of the units named, or none. Units that have a piece already are not counted for it. Not with an enemy at the gate, as with recruiting. An army that is armed can still march this turn.
- **It keeps them.** Making up its losses takes the same share of arms and armor for the new men, and goes only as far as those last. When not one man can join for want of them, it says how many all would take: "It takes 10 armor, and Gabriel can draw on none." A unit that is gone, sent home or settled in a new town takes them with it.
- **A new unit** can be trained with arms, armor or both in one order (`recruit` with `kit`). The pieces and the coin for them leave the stores when the training starts, and the unit joins with them. A stop in the same turn gives them back. Later they are lost with the coin, like bronze.
- **All at once.** A city also says, for each piece, who stands there without it and what it takes to arm all of them (`equipAll`). When it does not reach for all, it names those it reaches, one after the other, and why not all. The most valuable units come first, and generals with their guards after all others. The supply chain counts the same units, guards too.

### What they are worth

- **In a battle on the field** the kit goes with the unit (`ArmySlot.kit`), and the Sim's rule says what it does (`docs/sim-spec.md`).
- **Where the campaign compares armies** men count for 111 in a hundred with arms, 111 with armor and 124 with both (`KIT_WORTH`). Types that wear much armor already, 8 points or more (`KIT_PLATED`), count for 104 with armor and 115 with both. The type list says who they are: Sun Axes, Kiln Riders and Noon Guard. One function says it (`kitPercent`), for a battle that is settled, for what a steward dares, for who is far too big to be attacked, who runs, who comes out of a hex to fight, and the order in the armies window. Nobody's kit changes anything as long as nobody has one.
- **Where the numbers come from:** "Settling: arms and armor". They are a little below what the Sim measured between equal armies, because a small army with better arms does not hold out against a large one as well as that says.
- **This is a lot.** Settled battles go by the tenth power of the strengths, so an army with one piece on every unit wins 3 of 4 against its equal, and one with both 9 of 10.
- **The words for the size** of an army in the fog go by men alone. Kits of others he sees only where he sees their units one by one. When a march is refused because an army is far too big and only the kits make it so, the reason says so.

### Iron, arms and armor on the road

- **A second load.** Besides the load for bronze each faction with a forge sends for one load a turn for its forges, by the same price rule, over the same roads and ships, open to the same raids.
- **When.** When it has fewer than 16 of a piece its forges make, on the way included, the scarcest first. So whoever arms nobody soon stops paying.
- **Iron** comes in batches of 3 for 12 coin, when his forges would work up more in two turns than he has and digs. His own iron needs no caravan where a forge can draw on it. Whoever has a forge sells iron from any of his mines, over 2 batches he keeps in each. With large mines only, as for tin, the desert's forge emptied Eagle while 40 iron lay in each of its small mines, and Morivik could buy none.
- **Finished arms and armor** come when they cost less a piece than the iron, or when nobody sells iron. Armor also when his forge has no bronze to spare. In batches of 4, for 32 and 56 coin. A city sells only what it has over 24.
- **Bronze for armor.** A faction with a forge of level 2 sends for metal until it has 16 bronze more than before, while it has fewer than 16 armor. So Aquilar and Morivik, whose men need no bronze, begin to trade in tin once they want armor.
- **Tin in armor is still tin** (Eric, Dec 22). A steward sells armor only from a city that can draw on a tin mine that was his from the start. So Tallas has it from Almadena, over the same desert, and from nobody else.
- **A caravan whose foundry or forge is gone** when it is still on the road goes to another that can use the load, and when there is none it goes where it was sent.
- **To shut a faction out** stops all of it, metal and arms, and so does the order to buy nothing.

### The other factions

- **A steward builds** a forge in his seat, or in the first of his other capitals that can draw on an iron mine, then a foundry if he has none, then the forge's second level. One building a turn in all, after his men and his repairs, with one turn of bread and 300 coin left over. With what he keeps for repairs, two turns of bread and 600 coin, Morivik had no forge before the seventh year in the run we looked at.
- **He arms** what stands in his cities, the best units first, arms before armor, with the same coin left over.

### What he is told

- **The first arms and the first armor** that his smiths make, when nobody of his has any yet. After that no news of smiths.
- **A place that changes hands** says in its own line what goes with it: mines with what they give a turn, and what lies in its stores. "A mine of 6 iron a turn is lost with it. In its stores you lose 34 iron."

### The elites

Eric, Dec 26: "All four picks: A, D, G and J, one per general. Horse archers come last, they need a new rule." The designs are in `docs/units/elite-options.md`, their numbers and prices in `src/data/units.ts`, and the rules here in `src/campaign/elites.ts`.

| Faction | Elite | Metal for a unit |
|---|---|---|
| Aquilar | Long Bolts | 4 bronze, 8 arms |
| Tallas | Whistling Bows | 8 bronze. They shoot as they ride, by the rule in docs/sim-spec.md (`HORSE_ARCHERS`) |
| Almadena | Sealed Men | 4 arms, 8 armor |
| Morivik | The Mourned | 3 arms |

- **Training** takes a forge of level 2, coin, grain, men and the metal, and four turns. One at a time in a city. The metal comes out of the stores as bronze does, and goes back with a stop in the same turn.
- **Making up losses** takes the same share of the metal, each good rounded up, and the same forge.
- **No kit on top.** Arms and armor are in its price and in its own numbers. "Arm all" passes it over. The supply chain counts it as armed.
- **An army has room for one for each general in it,** so under a captain for none.
- **A city has room for one,** and one more for each general inside. While that room is taken it trains no other.
- **It leaves its city only with a general:** one who comes out with it, or one with room whose army stands at the gate. That army takes it in, and has no march left if the elite went inside in the same turn.
- **Every order that puts men together asks this,** by land and by sea: `split`, `join`, `gather`, `garrison`, `muster` and `embark`. An army goes ashore whole, so `land` changes nothing. An order is refused when it leaves more elites without a general than before, and the reason is one sentence. A captain who still has an elite takes in nobody at all, by land or by sea, until he has brought it to a general or a city. An army that finds no room when it arrives stands beside the other one.
- **What nobody ordered is never undone.** When a general falls, his elite stays with the captain, and the news says so. The captain can march with it, bring it into a city with room, or to a general with room. A beaten army that runs into a city stays there whole, also when that is one elite too many.
- **The other factions** train one for each general they have, after the men and repairs they need, and lay aside the arms and armor for it. For its bread they spend the larger share they spend for a war aim. A general who stands in the city takes it along. It is never left behind as a garrison, and goes to war only with a general.
- **In the supply chain,** when all of it lies ready and a general has none: "8 armor and 4 arms make one unit of Sealed Men, and they lie ready in Coronado."
- **Settling** counts an elite by its value in the unit list times its number in `SETTLE_WORTH`, which the Sim measured on Dec 26: Long Bolts 97, Whistling Bows 73, Sealed Men 186, the Mourned 114. Each is uncertain by 23 to 37.
- **An old save** has none, and everything else in it stays as it was.

### What each faction begins with

`SEAT_STARTS` in `rules.ts`. Almadena begins with a forge at its seat, because its army is called The Forge and it digs the most iron. The others have to build one.

### The supply chain at a glance

Eric, Dec 25: "I want to have a panel to be able to view the entire known supply chain and where I have capabilities and gaps."

- **It shows the whole chain:** the mines he has and those he knows of, his foundries and forges, what lies in store and what is on the road, and how many of his men carry arms and armor.
- **It names the gaps,** the worst first and at most six, each with what would mend it: a metal nobody brings him, metal without a foundry or forge, one that stands still, a good that hangs on one road, one seller or one mine, men who could be armed and are not reached.
- **It tells no secret.** Mines of others show only where he has seen the land, and nobody's stores but his own.

The rules are in `src/campaign/chain.ts` (`TradeApi.chain`). It changes nothing, and asks the same functions as the end of the turn.

- **Only what matters to his army.** Copper and tin count only for a faction whose men need bronze or that has a forge of level 2. So Aquilar reads nothing of tin until it wants armor, and nobody is told of copper that lies unused.
- **Whatever stands still for want of something is a gap, and comes first,** also when somebody could sell it to him. "You lost your only iron mine, and the forge in Gabriel stands still." What mends it names the place to retake, and what his cities do by themselves at the end of the turn: which load sets out and for how much, what they have to save first, or who sells for how much and when they will send for it. A smithy is not a gap when it is full, or when what it lacks is on the road to it.
- **What he only has to wait for** is told apart (`waits`), the soonest first: a foundry or forge that goes up, and each caravan with the turns it still takes. "6 copper reaches Antelope in 2 turns." A foundry that waits for one says so too.
- **Whole** (`whole`) only when his forges can make both arms and armor next turn, or have a full store of them. For each of bronze, arms and armor that he cannot make, `takes` says what it takes.
- **What finds no room** (`spilt`) is counted apart from what is mined, so nobody reads of 14 copper more when nothing is added. A smithy whose city is full is `full`.
- **How long a store lasts** is told only when it holds for a turn or more. With less the smiths live on what comes in.
- **In this order:** what stands still, a metal he neither mines nor can buy, no foundry, no forge, one road left and the other cut, men who could be armed, one mine and no seller, more iron than his only level of forge works up, one seller.
- **What mends it can be done now.** A building is named with a city that has room, no enemy at the gate, and the coin for it, or with what he has to save. A cut road is named with the first region that closes it, or the army he sees on it. A metal nobody sells him is named with the nearest mine he knows of.
- **What is no gap:** full stores.
- **Not in it:** a city of his own that is cut off from his smiths, and arms and armor he could buy.
- **Others' goods and buildings are never asked,** so a seller is one whose land has a mine that could sell, not one who has a load ready today. Whether a load is ready is what `idle` and `partners` say.

What each faction reads in its first turn:

| | Gap | What mends it |
|---|---|---|
| Aquilar | You dig 6 iron a turn and have no forge to make arms of it. | Build a forge in Gabriel for 400 coin. |
| Tallas | You dig 14 iron a turn and have no forge to make arms of it. | Build a forge in Payette for 400 coin. |
| | All your tin comes from Almadena, by the Mojave road or the Owens road. | Take none of Almadena's places, or it sells you nothing more. |
| Almadena | You dig 16 iron a turn, and your forge works up only 6. | Raise the forge in Coronado to level 2 for 600 coin. |
| Morivik | You dig 2 iron a turn and have no forge to make arms of it. | Build a forge in Adriatica for 400 coin. |

## Settling a battle

Eric, Dec 24, wanted to settle hopeless battles without playing them. Since #326 every battle on land can be settled. The aim: a settled battle is won as often, and costs as many men, as the same battle fought in the real battle rules with the computer on both sides. The rule and its numbers are read off such battles: "Settling: the measured battles".

- **It is his choice each time.** Fight stays. `settling` says how the pending battle can be settled, or null when none is pending. It is the same whichever side he is on.
- **The game saves right before it is settled** (Eric, Dec 24), in the same slot as before a battle he plays: "Just before a battle". The save stands at the battle with both choices open.
- **Strength** (`strength` in `src/campaign/settle.ts`) is what decides. It is the men of a side, each by the battle value of his unit (`val` in `src/data/units.ts`), with these corrections:
  - **Its type** (`SETTLE_WORTH`, 100 being its value). That value comes from single units, and among many a type can be worth more or less. Foot with little armor counts for about three quarters, and so do Hide Shields. Heavy horse counts for more: Kiln Riders 179, Cornel Lances 138. So do Skirmishers, 152. A type without a number counts as 100. Rules for which kind beats which made the odds no better, so there are none.
  - **Losses.** A worn unit fights better than the men it has left: each man it lacks still counts for 10 in a hundred in the field, a stand included, and for 7 at the gate of a city (`SETTLE_WORN`). In a gate only two or three units a side fight at a time, so many small ones are no help there. Before Dec 26 it was 7 everywhere.
  - **Shooters without cover.** Archers and skirmishers beyond two for every other man count for 58 in a hundred (`SETTLE_SHOOTERS`). An army of nothing but archers is weak.
  - **A general** makes an army count 14 in a hundred more (`SETTLE_GENERAL`). His guard is not counted besides, unless it is all there is.
  - **A stand** counts 15 in a hundred more (`SETTLE_HOLDS`).
  - **A narrow pass** (#229) counts 85 in a hundred more for whoever holds it, the stand included: see "Settling: a narrow pass".
  - **An open gate** (`SETTLE_GATE`) counts 17 in a hundred more, up to 1,000 men on the field, both sides counted. With more it rises, to 32 with 2,400. Only so many can fight in it at once, and the rest stand and wait: see "Settling: how many men meet at a gate". In a city they make a stand too, so the wall itself hardly changes who wins: the computer's attackers know how to storm a gate. It makes them pay more.
  - **A shut gate** (#373) counts 33 in a hundred more against a ram, 52 against sappers and 54 against axes alone, however many men meet there, and what the winner pays is measured for each (`SETTLE_SHUT`): see "Settling: a shut gate". In everything else it counts as any gate.
  - **Horse at a gate** counts for 58 in a hundred of what it is worth elsewhere, on both sides (`SETTLE_GATE_HORSE`). There is no room to charge.
  - **The ground** (`SETTLE_GROUND`; Eric, Dec 25). On each piece of real ground the defenders count for a little more or less, from 97 to 103 for 100 on the open field. That moves an even battle by at most 7 in a hundred. A gate keeps the level field. The generals of the other factions do not look at the ground when they weigh a battle.
- **The odds** of the two sides are as their strengths, multiplied by themselves 10 times over (`SETTLE_POWER`). With equal strengths each wins about half the battles. A side a tenth stronger wins 72 in a hundred, one half as strong again 98. In a narrow pass it is 5 times (`SETTLE_NARROWS_POWER`).
- **What he is told** is `odds`, in whole tens: of a hundred battles like this one, so many are won by the attackers. At a gate, open or shut, the card says "either side can win" for 20 to 80, and the number stands in the tooltip: for two given armies it can be far off there. The luck itself is drawn by the exact chance.
- **0 and 100 are only for a battle that one side cannot win:** one side has 2.5 times the strength of the other or more (`SETTLE_SURE`). In the measured battles nobody lost with more than 2.1 times. Below 2.5 he is told 10 to 90, though at twice the strength the weaker side really wins about 1 battle in a hundred. This takes the place of the older rule for hopeless battles, which asked for three times the men and 3.5 times their worth.
- **What the winner pays** is a share of as many of his own men as are worth what the beaten side is worth (`SETTLE_PRICE`). So the same enemy costs him the same, however many more he brings, and a hopeless battle costs him by the same rule as a close one. He never loses more than 72 in a hundred.
- **The beaten side:** a share is killed (`SETTLE_KILLED`). The others run, and half of them come back, as after any battle.
- **Who dies** goes by the size of a unit, by its kind (horse and foot most, archers least, `SETTLE_BLEEDS`) and by luck. No unit of the winner loses more than half of its men, or twice the share his whole side loses, whichever is more.
- **Generals.** The rule after a battle is the same as ever: a general is dead when nobody of his guard is left. A general who wins lives. A beaten one falls 3 times in a hundred when his guard was whole before the battle, and 2 times more for each man it lacked (`SETTLE_GENERAL_FALLS`). When he lives, at least one man of the guard comes home with him.
- **It never ends in a draw.** A played battle has no time limit. It ends in a draw only when both sides break in the same moment, which happened in 4 of the 4,264 measured battles.
- **He is told a range beforehand** for each side: the men it loses for good, at least and at most. The result is always inside it. When both sides can win, he is told two: what it costs if he wins and what it costs if he loses (`byWinner`).
- **It repeats.** The luck comes from the seed of the battle, not from the campaign's own numbers. Asking changes nothing, and a loaded save gives the same result.
- **What follows is the same as after a played battle,** because it is the same `battle` order: the place falls, survivors run, generals, news, and the count of battles won and lost.
- **Between two other factions** the same rule settles every battle at once (#326), and nobody is asked.
- **Not settled this way:** battles at sea, which have their own rule.

## War, peace and envoys

Eric, Dec 26, 2026 (#378). `src/campaign/peace.ts` and `envoys.ts`, numbers in `TREATY` (`rules.ts`). First guesses, to be tuned.

- **A new campaign begins at peace.** War has to be declared, and it begins with the next turn. A campaign saved before this has no `relations`: everybody in it is at war, as ever, and it has no window for treaties.
- **At peace and in a truce** nobody attacks the other, takes his places, ships or caravans, or enters his land. Two armies may pass each other: at peace one holds only the hex it stands in.
- **An army that is in closed land** when peace comes may only leave. Without an order it goes by itself at the end of the turn. **Nobody can declare war while an army of his stands in that land,** so nobody waits in safety before a wall.
- **A truce** is for 4 to 20 turns, this one included. When it is over the two are at peace. Declaring war in a truce breaks a word: everybody remembers it for 12 turns.
- **An envoy** walks from the nearest capital to the nearest capital of the other, as far in a turn as an army, also through closed land. He makes one offer there and goes home. An army at war with his faction that he meets sends him home, unless it belongs to those he is sent to. When the city has changed hands he turns back.
- **What they answer** is a sum of reasons, and the player sees every reason but no number: who is stronger, how long the war has lasted, cities lost and won, other wars, whether they need his metal, a broken word, how near he is to winning, that his truces with others leave his armies free for them, and for an heir how they write to him ("The siblings"). So he gets one truce at peace for the asking, and not one with everybody.
- **The others** choose a war aim as before. At peace they declare war for it and set out when it has begun, never in a truce. The metal partners Tallas and Almadena never go to war while a computer runs both. Two of them end a war after 8 turns by a truce of 8 when neither is after a place of the other.
- **An offer** holds a truce, coin, passage at a mouth, or several of them together (`src/campaign/terms.ts`). In a war a truce has to be part of it. **It has one length** (Eric, Dec 31, #427): 4, 8 or 12 turns in the window, for everything in it that is not done at once, and it is said once: "For 12 turns: a truce, you pay 100 coin a turn and they sell you metal." What runs already is listed under how long it still does. The engine still takes a length for each part, so an offer in an older save stays as it was.
- **Coin** is paid at once, or at the end of every turn for 4 to 20 turns. A quarter of what a faction takes in each turn moves it by one step, up to 12 steps, so a rich one is not bought for little and not everything can be bought. Whoever cannot pay what he promised has broken his word, and a truce he paid for is over.
- **Passage** opens a mouth to the ships of the other, trade ships among them, for 4 to 20 turns. It costs more the longer it lasts, and twice as much for whoever wants the mouth for his own goal. When it is over, ships inside have 2 turns to leave. It ends at once with a war or when the mouth has a new holder.
- **A price.** When coin would change their mind they name what they want, once. The player may take it or make one more offer. Then his envoy goes home.
- **War against somebody he has promised something** breaks his word too, not only war in a truce.
- **Their envoys come to him:** when a war goes badly or they have another one, for quiet at his border while they are at war elsewhere or need his metal, and to pass a mouth he holds. They wait 3 turns for an answer, and the same faction comes again after 12 turns at the soonest. Who is after a place of his sends nobody, and nobody is told of that, with one exception: for passage it would rather pay than fight, and drops the plan when he agrees.
- **Near the end,** 5 regions before he wins, nobody makes a new truce with him or comes to him, the others end their own wars, and whoever can go for a place of his does.
- **Metal** can be part of an offer, for 4 to 20 turns. **Opened:** one side promises to sell the other metal, also while the other holds a place of theirs or had been shut out. **Closed:** one side promises to sell a third faction none. Tallas and Almadena never give up each other. When the player acts against such a promise in the Trade window he is asked first, and then it is a broken word like any other.
  - **A promise to sell is no delivery.** His cities still send only when they run short, pay for the load, and take the cheapest. At peace everybody sells to him anyway. So before he pays for the promise the window says when they sell already and why no load would come now, and while it lasts it says why none is on the way (`note` in `MetalView` and `PactView`).
- **Intel** (Eric, Dec 31, #427: "Intel should be a term of agreement in diplomacy.") can be part of an offer, for 4 to 20 turns. The other side shows him what it sees: its own armies and garrisons in full, and whoever its land, armies and fleets see, by the rule of the fog (`sharers` in `sight.ts`). It ends with the treaty, and at once with a war. It weighs 4 against an offer (`INTEL`), or 2 with an enemy in common, and one more for every year. An ally gives it for the asking. He cannot offer his own: the computer's sides know where everybody is, so it would be worth nothing to them.
- **In a war only smugglers carry metal** between the two (`SMUGGLERS`): 2 batches every fifth turn, at one and a half times the price. A buyer who always wants more got 10 batches in 24 turns that way, against 36 in peace. A faction that needs his metal and gets none, or little, sends an envoy who offers coin for it. The news says that smugglers carry it. Campaigns from before treaties trade as they did.

Measured in 24 campaigns of 60 turns that begin at peace: 7 wars declared and 4 truces in each, the first war in turn 2 (the middle one), the first on the player in turn 4, and no attack on him in the first year. Land and battles stay close to those of campaigns that begin at war. This was before a second truce had a price.

## The news of the campaign

Eric, Dec 26 (#382): a continuous log of the game, with the season, the year and the colors of the faction.

- `state.log` keeps the lines from the first turn on, so every save has them. `log.ts` makes them from the events of an order after the fog of war has been over them: **the log never says more than the player was told at the time.**
- **What gets in: every line the map tells him** (Eric, Dec 27, on PR 389: "All the little notifications ... need to be on the news stream. Even (especially) mine."). So also marches, armies and fleets coming into sight, what his own armies and ships did on his orders, the line of a new season, and why an order was refused ("Keep it all in there"). A refused order changes nothing else in the campaign (`refused` in the API). Its reason stands in red, once a turn.
- A line that is told again in the same turn stands once, and leads to where the army was last.
- Each line has its turn, its kind (war, movements, treaty, realm, trade), the faction it is about and, where there is one, the hex.
- A log keeps at most `LOG_MOST` lines. When it is full, the marches of long ago go first, then old lines about cities and trade, then the oldest of the rest. Measured in four campaigns with wars: about 15 lines a turn, 720 to 910 in 60 turns, 100 to 130 KB of the 512 KB a save may have. So the log is whole for about 130 turns.
- A save from before this begins its log with the next news.
- **The window:** "News" on the bar of the map. The newest season is on top, and each season reads in the order it happened. It can be narrowed to a kind and to a faction, and a line with a place leads there on the map.

## How a campaign ends

Eric, Dec 26 (#344). `src/campaign/ending.ts` looks after every order, as soon as no battle waits.

- **Won by regions:** the player holds 27 of the 54 regions, his own seat is among them, and at least one other faction is eliminated.
- **Won by the faction's own goal:** he holds the place his faction is after, his seat and 14 regions, all at the same time. Nobody has to be eliminated for it. Tallas has a goal, the port at the mouth of the Columbia, and so has an heir in the civil war: Gabriel, and that is his only way to win. Aquilar undivided, Almadena and Morivik have none yet.
- **He may play on after a win.** The win is told once and stays in the save, whatever he loses later.
- **Another faction is eliminated** when its seat is held by somebody else and it has no general left in the field. A general at sea counts as in the field, one inside a city does not. Without a general the steward gets no new one, because a general comes out of the seat only.
- **The cities of an eliminated faction stand alone.** They keep their garrisons and their colors, pay nobody, build, train and trade nothing, send out no army, and anybody may take them. An army of that faction that stands in a city of its own goes inside. All others scatter. Its fleets, caravans and unfinished towns are gone.
- **Lost:** the player holds no capital and has no army left, on land or at sea. Men inside a town of his still count, because they can march out. After that every order is refused, and he can load an earlier save or look at the map.
- **The seat alone does not end it.** He is told when he loses it and when he has it back, because he cannot win without it. He is also told when his last capital falls.
- **Computer factions do not win,** and there is no last turn.
- **An older save** goes on as it is. If something of this is true in it already, he is told after his next order.

Events are of the kind `end`. `standing` in the engine says how near the player is, for the page of his realm.

## Numbers that are first guesses

All in `src/campaign/rules.ts`, except the six hexes round an army, which are in `src/campaign/blocks.ts`.

| What | Value | Why |
|---|---|---|
| Grudges, promises and terms between the heirs | see "The siblings" | The Campaign agent's guesses, looked at in 12 campaigns |
| Ground an army holds | its hex and the six around it | The Lead's guess. One army closes a gap three hexes wide |
| The longest way round | half a turn's allowance more | The Lead's guess |
| Men who fled and come back | 50% | Nothing to measure it by yet. At 100% a rout costs little, at 0% every defeat ends an army |
| Far bigger | 3 to 1 in men | The Lead's guess |
| Units in an army | at most 20 | Eric, Dec 24, for now |
| Settling: one side cannot win | from 2.5 times the strength | Above every measured battle that the stronger side lost, with some room |
| Settling: the luck of one unit | 10 to 190 in a hundred for the winner, 50 to 150 for the beaten | By eye. The other numbers of the rule are measured |
| Garrisons | 1, 2 and 3 units at sizes 3, 4 and 5, and one more in the seat | The Lead's guess. He can settle every one of them since #326 |
| The second army | 2 foot, 1 skirmishers, 1 archers | Big enough that a main army has to fight it |
| Founding a town | 400 coin, 60 to 160 settlers, 4 turns, size 1, 15 in a hundred of the land | The Lead's guesses. In land of his own it brings about 3 coin a turn more, in the land of others 3 to 9 |
| Buildings: coin and turns, level 1 | barracks 250, 2. Range 200, 2. Stables 300, 2. Market 350, 3. Granary 250, 2. Shipyard 400, 3 | Dearer ones (300 to 500, and 700 for level 2) cost land in the first runs and brought too little: see "What buildings are worth" |
| Buildings: level 2 | barracks 500, 3. Stables 500, 3. Market 600, 4. Granary 450, 3 | The same |
| Buildings: room | towns of size 1 to 3: 2, 3, 4 levels. Capitals of size 3 to 5: 5, 8, 10 | The Lead's guess. At the start 2 of 5, 5 of 8 and 5 of 10 are taken |
| A market | 35 and 75 in a hundred of all the coin its place gives | The best pays for itself in 5 turns, half of the capitals in about 19, most towns hardly ever |
| A granary | 150 and 350 more grain | As much as one and a half and three and a half capitals of size 4 store by themselves |
| A shipyard | 1 squadron more at a time | |
| A wall of stone | 800 coin, 4 turns | A third more than a second market, and about a fifth of a main army |
| Hunger behind the wall | 10 men in a hundred each season | The first number tried. It brought the fall of seats back, see "Walls and sieges" |
| A camp before a walled city | 1 turn for the ram and for the roof, no coin | Eric picked a season. A sappers' roof has measured no better than the ram, so it takes no longer |
| Paving a road | 3 coin a mile, a turn for 100 miles, at least 2 turns | The shortest costs 132 coin, the middle one 351, as much as a market, and the longest inside one people's land 972. All of Morivik's own 14 roads are 5,010 coin, a main army and a half, and Tallas's 27 are 14,448, so nobody paves everything |
| Growing: men enough | 90 in a hundred of what the region holds at normal taxes, 60 at low ones | With 90 for both, low taxes brought a city only one or two turns sooner |
| Growing: good turns | 4 in a row | The first capital of size 3 can have grown in turn 10 at low taxes, in turn 12 at normal ones |
| Growing: coin and turns | towns 150, 3 and 300, 4. Capitals 800, 4 and 2,500, 6 | At 1,500 for size 5 between half and nine tenths of a keen grower's capitals had it after ten years. Towns at 300 and 500 hardly ever paid: see "What growing is worth" |
| Stewards: how far they go for an army | 3 turns of marching | Beyond that he is gone before they arrive |
| Stewards: near a post | 12 hexes | The distance at which the player sees an army |
| Stewards: men who come out of a capital | 200 more than the garrison | So that a chased band stays inside |
| Stewards: how often one without a war aim chooses one | 50 turns in a hundred outside winter | 35, 50 and 60 were measured: see "Wars between the others". This row and the next are the one place to turn the stewards up or down (`WARLIKE`) |
| Stewards: how sure before the army sets out | 90 battles in a hundred, at most 3 turns away | As before #342 |
| War aims: how long | 10 turns | Two and a half years. A guess |
| War aims: hopeless | under 40 in a hundred with all he could bring | Low, because he raises more men while they gather. A guess |
| War aims: what a place is worth besides what it pays | 100 for a region, 60, 30 and 10 for a harbor by its shelter, 400 for the faction's own goal, twice as much for what was his, six times for his seat | In coin a turn. A region pays about as much again. All guesses |
| War aims: distance | as if every place were 2 turns farther | Or the next village would always win. A guess |
| War aims: left to the lot | places worth 75 in a hundred of the best | So that campaigns differ. A guess |
| War aims: a seat without a guard | no enemy within 24 hexes who could take it | About a summer's march on fair ground |
| War aims: bread | 75 in 100 of the coin that comes in | See "How a steward keeps house" |
| Stewards: whom they spare | under 60 in a hundred of the land it began with | So that nobody is finished off by them. Kept from #326 |
| Stewards: an army can beat | 55 battles in a hundred | A little better than even. The same against the player since #342, where it was 80 men for each 100 |
| Where an army is seen in full, and roughly | 3 and 12 hexes | See "The fog of war" |
| Round his land | 4 hexes | The same |
| The city wall | 400 m across, gate 30 m, 14 m in front of the first row, rows of at most 240 m | The Sim measured that the shape and a gate of 25 to 40 m hardly matter |
| Coin from a capital, sizes 1 to 5 | 5, 10, 38, 48, 120 a turn | Brings Almadena, with little land, to where it can buy its grain. From a town 3, 6, 15 |
| Coin from the land | cattle 4, timber 4, wine 6 a point, 1,000 to the coin | Wine fetches more. The land is a fifth to a quarter of an income, and little for Almadena |
| Coin from a mine | gold 45 and 18, silver 32 and 14, tin 20 and 12, copper and iron 10 and 5 (large and small) | Gold and silver are why the poor desert can pay for bread |
| Farms | 60 points of grain feed ten men | Aquilar starts even, Tallas with grain to spare, Morivik a little short, Almadena far short |
| Price of grain | 3 coin | A main army then costs about 225 coin a turn to feed from the market: a fifth of what Almadena earns |
| Granaries, sizes 3 to 5 | 60, 100, 250 | Three and a half to five turns of eating at the start |
| Men of a region | 100, 180, 400 at sizes 3 to 5, and 1 for 100 points of grain and cattle | A region of size 3 has one unit of foot in it, the seat an army's core |
| Turns to fill a region | 7 | At normal taxes the men who grow up take about as much coin to train as comes in, so neither is always short |
| Taxes | see "Taxes" | Set so that no level is best for all |
| Men left in a region just taken | 10 in 100 | |
| Hunger | 40 of 100 men not fed | Two turns are a warning, a year is a disaster |
| Start | 1,000 coin, half the grain and half the men | So that the first turns have a choice and not all at once |
| Training | 1, 2 and 3 turns | With one turn less a player with savings had his army back after 2 turns |
| The court | a quarter of what is over 4,000 | See "A full treasury" |
| Stewards: coin and food | 600, 2,500, 40 in 100 | So that they neither starve nor grow into an opponent |
| A mine in a turn | copper 6 and 2, tin 3 and 1 | Large to small is 3 to 1, as in the data. Groom's copper then keeps one bronze unit a turn supplied |
| Bronze | 3 copper and 1 tin make 4 | See "The tin road" |
| Iron from a mine in a turn | 6 and 2 | As copper. Tallas and Almadena have plenty, Aquilar enough for one forge of level 1, and Morivik has to buy |
| Foundry | 300 and 450 coin, 16 and 32 bronze a turn | Less than any mine country needs at once, so it is a cost and not a brake |
| Forge | 400 and 600 coin, 6 and 10 pieces a turn; Morivik 4 and 7, two from each iron | Pays for itself after 8 or 9 units with arms. Armor needs the second level and about 18 units |
| Arms, armor | 1 iron; 1 iron and 1 bronze | One iron a piece, so that a player can count it |
| Men to a piece | 10 on foot, 5 riders | A unit of infantry takes one turn or two of a forge |
| Fitting | 3 coin for arms, 5 for armor | Arms for Heavy Infantry are then 24 coin and 8 iron, on a unit of 595 coin |
| What a kit is worth | 111 with arms, 111 with armor, 124 with both; 104 and 115 for types with 8 armor or more | Between what the Sim measured for equal armies and what armies out of campaigns won against larger ones ("Settling: arms and armor") |
| Bronze a forge leaves for men | 16 | Two units |
| Finished pieces | batches of 4, 32 coin for arms and 56 for armor, sold over 24 | Dearer than the iron, so a forge of his own pays |
| Pieces a faction aims at | 16 of each | Two units. Whoever arms nobody stops paying soon |
| Stores | 40 of each in a place | So that a hoard does not outlast a cut road |
| Bronze a faction aims at | 28, and 16 at the start | Three units and two. How long a cut takes to hurt depends on how fast those are lost |
| Training an elite | 4 turns | One more than the best troops |
| Elites in a city besides those of its generals | 1 | The one it trained |
| A load | 2 to 4 batches, one a turn, and one more for forges | |
| Metal kept when selling | 2 batches, and all of the small mines | So that cutting both roads stops the tin |
| Price | 12 coin a batch, and 1 coin for 100 of freight | In summer bronze then adds about an eighth to the price of Cornel Lances and a fifth to that of Kiln Riders |
| Trade ships | pace 40, hull 5 | The slowest warships, so two seasons for the whole coast, and the middle hull for a storm. The freight is no guess |
| Coin kept | 300 | So that metal never takes the money for bread |
| The words for a size | 8 steps | So that a full starting army is "several hundred men" |
| Widest line of foot, horse on each wing | 340 m, 2 units | So that the horse fits inside the field |

The gaps between units and rows are read off the armies Eric has already played. The march's numbers, the 15% in the snow among them, belong to the Data Pipeline's movement file.

## What the runs show

### Campaigns

Dec 23, on the real map: 20 campaigns of 24 turns, each faction against each of its neighbours, with two seeds. A scripted player sends every army of at least 180 men at the nearest capital of the neighbour, and at any enemy he may attack on the way. The battles were fought by the Sim with the AI on both sides. The script is simpler than any player: it never joins its armies and leaves no garrisons.

| | 20 campaigns |
|---|---|
| Battles | 124: he attacked in 85 and was attacked in 39 |
| Regions he took | 66, so 1.9 battles for each |
| Regions the stewards took back | 54 |
| Regions he held at the end | 12 |
| Battles against his enemies' garrisons, and his own | 71 in all, 21 of them against fewer than 100 men |
| Armies and garrisons that ran to a capital | 95 |
| Armies that ran 8 to 10 hexes | 47 |
| Last battle | between turn 3 and turn 14, mostly turn 5 to 7 |
| Steward's armies that walked to and fro | none |

- **A war is short.** The neighbour's main army comes within two or three turns. The two main armies meet once or twice, and whoever loses has no army that can attack. He could not recruit then, so nothing happened after that. These runs are from before spiral 2.
- **The stewards do take ground back.** Most of what they take back stands empty, so they march in without a battle.
- **It comes to rest.** When the player stops, every other army is back at its post within 32 turns (24 before buildings: a sacked capital is built up before it trains again) and stays there (`tests/campaign/stewards.test.ts`), as long as no war aim calls it.

The table is from before the last stand (#301). The next one is from after it.

### Coin, grain and men

Dec 24, on the real map: campaigns of 40 turns (ten years), each faction as the player, two seeds for each plan. **The battles in these tables are a stand-in, not the 3D rules:** the side with more battle value wins (men times `val`, one and a half times that behind a gate, 15% luck either way), the loser is left with about a quarter of his men, and the winner loses less the more uneven it was. The script that plays is simpler than any player.

| Plan | Regions at turn 40: Aquilar, Tallas, Almadena, Morivik (start 14, 15, 14, 11) |
|---|---|
| Army first: attacks from turn 1, high taxes | 18.5, 18, 14.5, 11 |
| Army first, normal taxes | 18.5, 23, 14.5, 12 |
| Army first, low taxes | 20, 17.5, 14, 11 |
| Army first, sets taxes by what is short each turn | 25, 22, 14.5, 12 |
| Growth first: low taxes, attacks from turn 8 with normal ones | 21.5, 24.5, 14, 12 |
| Growth first, high taxes all along | 24, 21, 14, 13 |
| Careless: normal taxes, buys any unit anywhere, never buys grain | 14, 15, 14, 11 |

- **An early army and growth first end within reach of each other.** Which one is ahead depends on the taxes: for Aquilar the best army plan has 25 regions and the best growth plan 24, for Tallas 23 and 24.5. Two campaigns of the same plan differ by up to 5, so neither is a lead.
- **No tax level is best for everybody.** Always high leaves Tallas with 10,000 coin and no men to spend it on. Always low leaves Almadena and Morivik with the men and no coin. Watching which of the two is short was the best of the army plans for Aquilar by 5 regions, and one behind the best for Tallas. For the other two the level made no difference in land.
- **Careless is punished and not ended.** It goes hungry in 22 to 38 of the 40 turns and never gains a region, but loses none either, because the stewards started no wars yet when this was played.
- **Almadena and Morivik hardly grow under any plan.** That is the weak point of these runs. Their armies cannot stay strong enough against the neighbour the script picks. How much of it is the economy and how much the script, only play can tell.

| At normal taxes | Aquilar | Tallas | Almadena | Morivik |
|---|---|---|---|---|
| Coin a turn | 1,298 | 1,922 | 1,091 | 878 |
| Grain from the farms, a turn | 269 | 457 | 45 | 235 |
| Eaten by what it starts with | 257 | 295 | 231 | 280 |
| Main armies it can feed beside its garrisons, with 60% of its coin going into grain | 5.0 | 8.6 | 1.8 | 2.9 |
| Coin in the treasury at turns 10, 20, 40, army first with normal taxes | 1,700, 1,700, 2,300 | 1,900, 2,200, 2,600 | 1,800, 1,800, 1,900 | 1,200, 1,400, 900 |
| Grain in store at the same turns | 270, 180, 250 | 1,320, 170, 280 | 230, 240, 270 | 120, 140, 90 |
| Men in the field at the same turns | 1,640, 2,000, 2,540 | 2,150, 3,280, 4,840 | 1,150, 1,090, 1,640 | 1,250, 650, 1,090 |

- **No treasury runs away or stays empty.** The most in any campaign was 10,900 coin (Tallas, high taxes), where the court holds it. No turn of a careful player ended under 100 coin.
- **A steward's treasury fills up** when nobody attacks him, to 7,000 to 10,000 for Aquilar and Tallas, because he stops raising men at three armies. The player never sees it.

**A main army lost on turn 5**, with nothing else happening. Trained again is when the last unit is ready. Gathered is when 600 men of it stand together as one army.

| | Aquilar | Tallas | Almadena | Morivik |
|---|---|---|---|---|
| Trained again, high taxes, with his savings and without | 3, 4 | 3, 4 | 3, 4 | 3, 4 |
| Gathered, high taxes | 4 | 3 | 5 | 4 |
| Gathered, normal taxes | 4 | 3 | 7 | 6 |

**Is there one unit that is always right?** On paper Heavy Infantry gives the most battle value for its coin, its grain and its men, and horse the least. In the 3D rules an army of nothing else loses. Ten battles each, the computer on both sides:

| Army | Against | Won |
|---|---|---|
| Six Heavy Infantry and a general | Morivik's main army | 0 |
| Six Warbands and a general | Aquilar's main army | 0 |
| Eight Quarry Swords and a general | Aquilar's main army | 0 |
| Fifteen Archers and a general | Morivik's main army | 0 |
| Aquilar's main army | Morivik's main army | 8 |
| Almadena's main army | Aquilar's main army | 4 |

The armies of one kind cost about as much as the main armies they met. So the choice of units is not decided by the price list.

**With real battles.** Seven campaigns of 14 turns with all 73 battles fought by the Sim, the computer on both sides. Regions at the end with army first (normal taxes) and growth first: Aquilar 15 and 14, Tallas 17 and 18, Morivik 11 and 13, Almadena with growth first 15 (its other campaign did not finish in the time I had). Nobody went hungry, and treasuries stayed between 800 and 3,700 coin. So the stand-in does not tell a different story, but seven campaigns are few.

**Time.** An end of turn took at most 183 ms in four campaigns of 40 turns with nothing else running. A save of a new campaign is about 14 KB, one after 40 turns up to 32 KB. The server takes 512 KB.

### What buildings are worth

Dec 25, on the real map (`tests/campaign/plans/`, `npx tsx tests/campaign/plans/run.ts <folder>`). A stand-in player with the same rules for his army in every plan, who puts at most half of his coin into buildings in a turn. Every battle is settled by the engine's rule and none is fought in 3D. He is not the script of the older tables, which is not in the repo, so the two cannot be compared.

- **None** builds nothing. **Repair** gives his large capitals and those at the front their barracks and range back when a capture broke them. The others do that too, and besides: **markets** builds those that pay for themselves in 20 turns, **troops** barracks, ranges and stables in the three capitals nearest to somebody else's, **mixed** the quickest markets, then the front, then other markets, and **granary** nothing but granaries.

Ten years, 18 seeds for each. Regions as the mean, and the least and most. The last two columns are what the plan has more or less than none with the same seed, and how uncertain that mean is (one standard error).

| | Plan | Regions after 5 years | After 10 years | Regions beside none | Coin a turn beside none |
|---|---|---|---|---|---|
| Aquilar | none | 16.9 (14-23) | 17.6 (14-25) | | 1,590 in all |
| | repair | 16.3 (14-20) | 17.2 (14-25) | -0.3 ± 1.0 | -46 ± 96 |
| | markets | 15.9 (13-20) | 17.2 (14-24) | -0.4 ± 1.0 | +309 ± 92 |
| | troops | 16.8 (13-22) | 18.6 (14-26) | +1.0 ± 1.0 | +56 ± 88 |
| | mixed | 17.3 (14-22) | 18.8 (14-25) | +1.2 ± 0.7 | +452 ± 74 |
| | granary | 15.3 (14-19) | 17.9 (14-25) | +0.4 ± 1.0 | -1 ± 76 |
| Tallas | none | 18.6 (15-22) | 21.9 (15-29) | | 2,492 in all |
| | repair | 17.7 (15-22) | 20.7 (15-28) | -1.3 ± 1.0 | -122 ± 79 |
| | markets | 16.8 (15-20) | 21.0 (16-26) | -0.9 ± 1.0 | +619 ± 89 |
| | troops | 17.8 (16-22) | 20.6 (15-27) | -1.3 ± 1.2 | -138 ± 100 |
| | mixed | 17.2 (15-20) | 21.3 (17-25) | -0.7 ± 1.0 | +640 ± 79 |
| | granary | 16.1 (15-17) | 19.7 (16-26) | -2.2 ± 1.0 | -206 ± 79 |
| Morivik | none | 11.6 (10-14) | 12.0 (11-13) | | 945 in all |
| | repair | 11.6 (10-12) | 12.1 (11-15) | +0.1 ± 0.3 | +26 ± 27 |
| | markets | 11.8 (11-13) | 11.9 (11-13) | -0.1 ± 0.3 | +172 ± 21 |
| | troops | 11.8 (11-13) | 11.8 (11-13) | -0.2 ± 0.2 | -12 ± 17 |
| | mixed | 11.9 (11-14) | 11.9 (11-14) | -0.1 ± 0.4 | +201 ± 35 |
| | granary | 11.7 (11-14) | 11.2 (11-13) | -0.8 ± 0.2 | -53 ± 17 |

Twenty years, 8 seeds, regions at the end: Aquilar none 17.4, markets 17.0, troops 18.4, mixed 21.1 (+3.8 ± 1.8 beside none). Tallas none 26.9, markets 26.0, troops 25.8, mixed 23.4 (-3.5 ± 1.3).

- **No plan always wins, and markets first does not.** Which one is ahead changes with the faction and the seed.
- **In land these runs do not show that building pays.** Nearly every difference is within its own uncertainty. Four stand out by two errors or more, of 21 compared: for the worse the granaries of Tallas and of Morivik over ten years, and Tallas mixed over twenty, and for the better Aquilar mixed over twenty.
- **In coin markets pay clearly:** 18 to 25 in a hundred more each turn after ten years. For Tallas they cost land first, 1.7 ± 0.4 regions after five years.
- **Why more coin brings no land here.** The stand-in cannot spend it. After twenty years he has 3,000 to 7,000 coin lying idle, because the men of his regions and the grain hold him back. A player who buys what he needs may do better.
- **Better troops are hardly measured.** He trains foot by its price, and the rule that settles battles sees little between plain and best foot. In the 3D battles it may be more.
- **Granaries are the weakest building.** Grain is always for sale at the same price, so a store is worth little. Nobody in these runs needed one.
- **Almadena says nothing:** it ends with its 14 regions under every plan (6 seeds, without granaries).
- **Where a market stands matters most.** Groom pays for it in 5 turns, Gabriel in 6, Yuba and Payette in 7, a middling capital in 19, and of 84 towns only 6 in 20 turns or less.
- **The other factions** hold as much land after ten years as before buildings, take as many places from each other (14.3 in a campaign, 14.2 before), and Tallas gets as much tin (18.3, 18.8 before). 12 campaigns each, the player idle.
- **Time.** On the same campaigns, without wars, an end of turn takes 0.4 to 0.5 ms longer on average (1.4 to 4.7 ms before) and the longest is the same, about 105 ms. `realm` takes 0.2 to 0.4 ms, 0.15 before.

### What growing is worth

Dec 25, on the real map, the same stand-in player as in "What buildings are worth" (`tests/campaign/plans/`). Three more plans. **Grow** lays 40 in a hundred of what comes in aside for growing, spends it on the city that pays for itself soonest, and raises men in the three regions he wants to grow next only as far as enough are left. **Grow, low taxes** does the same with low taxes all along. **Both** builds the quickest markets first and then grows. He is keener on growing than most players would be. "Low" is repair with low taxes.

Mean, and the least and most. Beside repair: the same seed, and one standard error. Ten years with 10 seeds, twenty with 6.

| Ten years | Plan | First city grown, turn | Capitals grown by year 5 | By year 10 | Towns by year 10 | Capitals of size 5 at the end (1 at the start) | Regions | Regions beside repair | Coin a turn beside repair |
|---|---|---|---|---|---|---|---|---|---|
| Aquilar | repair | | | | | | 16.5 (14-21) | | 1,475 in all |
| | mixed | | | | | | 18.5 (14-24) | +2.0 ± 1.2 | +518 ± 115 |
| | low | | | | | | 18.0 (14-24) | +1.5 ± 1.4 | +152 ± 152 |
| | grow | 13 | 1.9 (1-2) | 10.1 (9-12) | 2.2 (0-5) | 5.3 (4-7) | 14.6 (14-16) | -1.9 ± 0.6 | +233 ± 71 |
| | grow, low taxes | 13 | 1.9 (1-3) | 7.1 (5-9) | 0 | 5.7 (5-6) | 14.4 (12-16) | -2.1 ± 0.7 | +212 ± 81 |
| | both | 13-16 | 2.0 (2-2) | 10.4 (9-12) | 1.4 (0-6) | 6.3 (5-7) | 15.4 (13-21) | -1.1 ± 0.9 | +739 ± 93 |
| Tallas | repair | | | | | | 20.6 (16-28) | | 2,373 in all |
| | mixed | | | | | | 21.6 (17-25) | +1.0 ± 1.6 | +779 ± 128 |
| | low | | | | | | 18.4 (15-25) | -2.2 ± 1.9 | -192 ± 157 |
| | grow | 12 | 3.0 (3-3) | 10.8 (8-12) | 1.3 (0-6) | 9.4 (8-10) | 17.1 (15-22) | -3.5 ± 1.7 | +342 ± 136 |
| | grow, low taxes | 12 | 2.7 (2-3) | 8.6 (6-11) | 0 | 8.9 (8-10) | 15.5 (14-17) | -5.1 ± 1.3 | +158 ± 104 |
| | both | 9-13 | 3.0 (3-3) | 12.4 (11-14) | 1.9 (0-4) | 10.1 (9-11) | 18.2 (16-21) | -2.4 ± 1.5 | +1,039 ± 124 |
| Morivik | repair | | | | | | 12.2 (11-14) | | 989 in all |
| | mixed | | | | | | 11.4 (11-13) | -0.8 ± 0.4 | +110 ± 41 |
| | low | | | | | | 11.3 (10-12) | -0.9 ± 0.4 | -75 ± 48 |
| | grow | 14-15 | 1.2 (1-3) | 8.0 (5-9) | 2.0 (0-5) | 4.0 (4-4) | 11.3 (11-13) | -0.9 ± 0.4 | +188 ± 34 |
| | grow, low taxes | 16 | 1.0 (1-1) | 4.9 (3-6) | 0 | 4.0 (4-4) | 11.4 (11-12) | -0.8 ± 0.3 | +152 ± 31 |
| | both | 14 | 1.0 (1-1) | 8.4 (6-10) | 3.2 (0-7) | 4.0 (4-4) | 11.6 (10-13) | -0.6 ± 0.5 | +409 ± 37 |

A step is one size, so a capital that goes from 3 to 5 counts twice.

| Twenty years | Plan | Steps of capitals by year 20 | Of towns | Capitals of size 5 | Regions | Regions beside repair | Coin a turn beside repair |
|---|---|---|---|---|---|---|---|
| Aquilar | repair | | | | 20.0 (14-26) | | 1,776 in all |
| | grow | 19.2 (16-20) | 11.8 (5-17) | 11.8 (10-13) | 15.0 (12-20) | -5.0 ± 2.3 | +452 ± 238 |
| | grow, low taxes | 18.8 (18-20) | 5.5 (4-8) | 11.3 (10-12) | 15.3 (14-16) | -4.7 ± 1.9 | +476 ± 155 |
| | both | 25.3 (20-30) | 14.0 (8-20) | 13.8 (12-15) | 17.7 (16-19) | -2.3 ± 2.0 | +1,545 ± 98 |
| Tallas | repair | | | | 25.7 (16-41) | | 2,796 in all |
| | grow | 24.5 (19-32) | 18.5 (12-21) | 18.3 (14-24) | 21.0 (16-26) | -4.7 ± 3.0 | +1,049 ± 280 |
| | grow, low taxes | 21.2 (18-27) | 18.7 (17-22) | 16.0 (14-20) | 20.5 (15-25) | -5.2 ± 2.7 | +801 ± 224 |
| | both | 24.0 (19-31) | 20.5 (18-22) | 18.2 (15-22) | 20.3 (15-25) | -5.3 ± 3.1 | +1,664 ± 316 |
| Morivik | repair | | | | 11.7 (11-14) | | 920 in all |
| | grow | 15.0 (14-16) | 5.2 (0-12) | 9.2 (8-10) | 11.0 (11-11) | -0.7 ± 0.5 | +649 ± 64 |
| | grow, low taxes | 12.3 (10-14) | 0.2 (0-1) | 8.0 (7-9) | 11.2 (11-12) | -0.5 ± 0.6 | +513 ± 41 |
| | both | 15.5 (15-16) | 11.8 (2-20) | 10.2 (10-11) | 12.0 (11-13) | +0.3 ± 0.7 | +1,246 ± 69 |

- **The pace.** The first city has grown in the third or fourth year, one to three by year 5. After ten years a third to somewhat over half of his capitals have size 5, and after twenty most of them, for a player who puts 40 in a hundred of his coin into it.
- **Growing costs land.** That coin is missing in the army. In all three factions the growers hold fewer regions after ten years than a player who only repairs. In coin they are ahead, most with markets too. After twenty years the land has not come back in these runs.
- **Low taxes for the whole realm do not grow more cities.** Coin is what this player is short of, and low taxes take a quarter of it. Over ten years he takes fewer steps with them, not more.
- **For one city they are much quicker,** when the coin for it is there. The turn in which a city reaches its size, with coin and bread given and no enemy near:

| | Low taxes | Normal | High |
|---|---|---|---|
| Fresno (3), nobody recruited there: size 4, 5 | 10, 16 | 12, 24 | never |
| Fresno, a unit recruited there every fourth turn | 13, 24 | not within 40 turns | never |
| Fresno just taken, a tenth of its men left | 12, 18 | 15, 27 | never |
| Yuba (4), nobody recruited: size 5 | 12 | 14 | never |
| Yuba, a unit every fourth turn | 12 | not within 40 turns | never |

- **So low taxes are a choice** for a player who has the coin and wants a certain city soon, or wants men from the region meanwhile. They are not a better way for the whole realm.
- **A founded town** of size 1, 2 and 3 brings the realm 2 to 3, 5 to 6 and 14 to 15 coin a turn in land of his own, and 3 to 9, 6 to 12 and 15 to 21 in the land of others. With growing it has cost 850 coin, so size 3 pays that back in 40 to 60 turns, and without growing the 400 come back in 45 to 200. As a way to earn coin it is still weak. What is left is the harbor, a foothold, and a place that can train men once it has barracks.
- **Time.** With nobody growing anything, 12 campaigns of 40 turns are the same state for state and word for word as before this rule, apart from the count. An end of turn takes as long as before (25 and 28 ms on average, at most 124 and 128), and `realm` too (2.0 and 2.3 ms). In the campaigns in which cities grow it takes 30 to 39 ms with all his battles, and the longest was 237.

### What paving is worth

Dec 26, on the real map. The stand-in player of "What buildings are worth" with one more plan, **roads**: he gives his cities their barracks and ranges back like **repair**, and paves his own roads that lead to the three capitals nearest to somebody else's, the shortest first, with at most half of his coin in a turn. Ten years, 10 seeds each. What the plan has more or less than repair with the same seed, with one standard error.

| | Roads paved | Coin for them | Regions after 5 years | After 10 | Coin a turn |
|---|---|---|---|---|---|
| Aquilar | 20.7 | 5,400 | +0.7 ± 0.7 | +0.8 ± 1.0 | +97 ± 82 |
| Tallas | 22.2 | 9,700 | -0.5 ± 0.5 | +0.6 ± 1.5 | +9 ± 148 |
| Morivik | 12.7 | 3,900 | -1.1 ± 0.5 | -0.9 ± 0.5 | -81 ± 44 |

- **The price is not too low:** nobody gains land by paving all he can, and Morivik, the smallest, is worse off. For Aquilar and Tallas the runs show no difference.
- **What they do not show** is what a player does with it who paves the one road he is about to march on. The stand-in marches at whatever is near, and does not plan by his roads.
- **What it saves in freight is little:** a load of tin on the desert road costs about 32 coin less when all of it is paved, and there are one or two loads a year.
- **The other factions,** 96 campaigns of 15 years with an idle player, beside the same campaigns in which nobody paves: they pave 0 to 4 roads each, the first after about five years. Regions, seats held, places taken and tin are the same within the noise (places taken 22.4 and 23.5 from a war at the start, 17.3 and 17.4 from peace). So the rule stays: it makes nobody worse, and a full treasury has a use.

### What better arms are worth

Dec 26, on the real map, the same stand-in player as in "What buildings are worth" (`tests/campaign/plans/`), 8 seeds of ten years for each faction and plan. Three plans beside each other, all of which rebuild what he takes. **Repair** makes no arms. **Arms** builds one forge as soon as he can and gives arms to his best units. **Smithy** adds a foundry where he has none and the forge's second level, for armor. All three pay for it out of the same coin.

Mean, beside repair the same seed, and one standard error. "Army" is what all his men are worth in battle, arms and armor counted. The numbers in brackets are from before Dec 26, when a kit counted for 112, 115 and 128 and Morivik forged like the others.

| | Plan | First unit with arms marches, turn | Units with arms and armor after 5 years | After 10 | Army beside repair after 5 years | After 10 | Regions beside repair after 10 |
|---|---|---|---|---|---|---|---|
| Aquilar | arms | 8.4 (6-15) | 20 and 0 of 68 | 34 and 0 of 81 | +177 ± 159 of 2,746 (+256) | +69 ± 239 of 2,857 (+198) | +0.4 ± 1.0 (+0.2) |
| | smithy | 8.1 (6-13) | 18 and 7 of 63 | 27 and 17 of 74 | +73 ± 141 (+201) | -166 ± 257 (-11) | -0.6 ± 1.5 (-1.0) |
| Tallas | arms | 10.2 (8-12) | 19 and 0 of 97 | 39 and 0 of 130 | +93 ± 162 of 3,315 (+126) | +136 ± 236 of 3,637 (+263) | -0.1 ± 1.8 (+0.8) |
| | smithy | 9.2 (8-10) | 23 and 4 of 100 | 48 and 6 of 135 | +159 ± 111 (+287) | +539 ± 386 (+348) | +1.2 ± 1.9 (+2.4) |
| Almadena | arms | 6.9 (5-10) | 15 and 0 of 28 | 21 and 0 of 27 | +92 ± 79 of 1,609 (+99) | +97 ± 64 of 1,441 (+86) | -0.4 ± 0.4 (-0.2) |
| | smithy | 6.9 (5-10) | 16 and 10 of 29 | 22 and 19 of 28 | +162 ± 81 (+189) | +320 ± 76 (+386) | +0.0 ± 0.5 (+0.1) |
| Morivik, 24 seeds | arms | 8.4 (7-10) | 12 and 0 of 48 | 22 and 0 of 57 | -63 ± 71 of 2,227 (-223) | +88 ± 60 of 2,316 (-264) | +0.1 ± 0.2 (-0.4) |
| | smithy | 8.4 (7-10) | 12 and 5 of 46 | 19 and 12 of 55 | -44 ± 76 (-192) | -105 ± 90 (-55) | -0.3 ± 0.2 (+0.0) |

- **Only Almadena clearly gains.** Its first forge is free, its iron is its own, and it has few men and much coin, so a better unit is worth more to it than one more unit.
- **For Aquilar and Tallas it is close.** Most differences are within two standard errors, so these runs do not say which plan is better.
- **Morivik breaks even with arms, and armor costs it a little.** With everybody's forge the same 24 seeds gave an army 210 ± 89 behind repair after ten years with arms, and its own forge is 298 ± 76 better there. With armor too the two forges are about the same. It hardly buys iron any more. It is still the worst smith of the four: over the second five years its army is 47 ± 37 behind repair with arms and 66 ± 44 with armor.
- **No plan wins more land for certain.** The largest difference in regions is 1.5 standard errors.
- **Rebuilding costs more than arming.** A fourth player who builds nothing at all and spends it all on men ends with 4.2 ± 0.9 more regions than repair as Tallas, and within 0.8 of it as the others.
- **The stand-in arms men who already stand in a city.** He does not train them with arms at once, which these numbers leave out.

**Armies with arms and armor on every unit** are rare. Of all armies of 5 units or more in the field, in 128 campaigns:

| | Smithy, after 5 years | After 10 | Campaigns with one at any time | The computer, after 5 years | After 10 | Campaigns with one |
|---|---|---|---|---|---|---|
| Aquilar | 0 of 2.1 | 0 of 2.8 | 2 of 8 | 0 of 3.2 | 0.01 of 3.6 | 1 of 96 |
| Tallas | 0 of 2.8 | 0 of 5.4 | 0 of 8 | 0 of 3.4 | 0 of 3.9 | 0 of 96 |
| Almadena | 0 of 1.0 | 0.25 of 1.0 | 4 of 8 | 0.02 of 1.7 | 0.08 of 1.8 | 19 of 96 |
| Morivik | 0 of 1.5 | 0 of 2.1 | 0 of 8 | 0 of 2.1 | 0 of 2.5 | 0 of 96 |

- **When and against whom.** The first comes about the thirtieth turn and has 12 to 13 units at most. It is nearly always Almadena's, and it meets Aquilar first, then Tallas.
- **What holds them back** is time: a forge of level 2 makes 10 pieces a turn, a unit of infantry takes 16 for both, units fall, and only those who stand in a city are armed. So metal did not become dearer.

**The other factions** in the same campaigns, where the computer runs them:

| | First unit with arms marches, turn | Units with arms and armor after 5 years | After 10 |
|---|---|---|---|
| Aquilar | 16.6 (8-36) | 11 and 2 of 63 | 26 and 14 of 68 |
| Tallas | 14.1 (8-39) | 12 and 3 of 73 | 27 and 11 of 78 |
| Almadena | 5.9 (3-18) | 17 and 11 of 40 | 24 and 19 of 43 |
| Morivik | 18.0 (10-41), in 88 campaigns of 96 | 7 and 1 of 49 | 15 and 5 of 49 |

**The wars among them** are about the same as before (`tests/campaign/wars/`, 48 campaigns of ten years for each kind of player, middle setting). First without metals and arms, then with them as they first went in, then with the measured worth of a kit and the elites:

| | Idle: without | Metals | Elites | Playing: without | Metals | Elites |
|---|---|---|---|---|---|---|
| Land at the end, Aquilar | 13.9 | 13.7 | 13.6 | 13.6 | 14.0 | 13.9 |
| Tallas | 14.3 | 14.3 | 14.6 | 14.6 | 14.9 | 14.7 |
| Almadena | 14.8 | 14.6 | 14.8 | 14.4 | 14.1 | 14.2 |
| Morivik | 11.0 | 11.4 | 11.0 | 11.4 | 11.0 | 11.2 |
| Places taken from each other | 14.5 | 14.6 | 14.3 | 14.5 | 14.3 | 14.1 |
| Tin sent to Tallas | 33.5 | 51.1 | 50.4 | 40.2 | 54.2 | 53.5 |
| Of it from others than Almadena | 0.0 | 0.0 | 0.0 | 0.4 | 0.8 | 0.9 |
| Turns Tallas is short of bronze | 7.1 | 6.2 | 6.0 | 4.7 | 3.6 | 3.3 |

Tallas has no elite in these runs, and does not fall behind in them.

**The elites** (Dec 26, `smithmix` as the stand-in player, 32 campaigns of 60 turns, 24 for each faction the computer runs). First turns are the middle ones, with the earliest in brackets:

| | Campaigns with one | First trained | A general leads one outside his cities |
|---|---|---|---|
| Aquilar | 24 of 24 | 25 (13) | 19 of 24, turn 37 (23) |
| Almadena | 23 of 24 | 15 (7) | 20 of 24, turn 23 (13) |
| Morivik | 18 of 24 | 37 (19) | 15 of 24, turn 44 (25) |

- **The player fought against one** in 23 of 32 campaigns, for the first time in turn 35 (14), and in 139 of his 1,923 battles.
- **Bread decides it.** With no more for an elite than for other men, Almadena's computer had one in 5 of 24 campaigns.

### The tin road

Dec 24, on the real map (`tests/campaign/tin.test.ts` prints it). Aquilar or Morivik is the player and does nothing. Tallas has a stand-in list with two units of Cornel Lances, and the bronze of `docs/units/roster.md` is put in. **The war is a stand-in:** every few turns each steward's army loses its bronze horse and half the men of its other units. The roads are cut by two armies of 1,600 men that no steward attacks. The stewards roll no dice, so a seed changes only when the losses fall.

24 turns, losses every sixth, three seeds:

| Roads | Lances begun | Tin sent | Coin for one tin, freight included |
|---|---|---|---|
| Open | 16, 17, 17 | 33, 37, 37 | 35.6 |
| Mojave road cut | 15, 17, 15 | 33, 35, 33 | 38.7 |
| Owens road cut | 16, 17, 17 | 33, 37, 37 | 35.6 |
| Both cut from the start | 2, 2, 2 | 0 | none |

- **One cut costs little.** The Owens road is 9 to 11 in 100 dearer than the Mojave road in freight, and 31 in 100 in summer. Cutting the Owens road alone changes nothing. Whether that is worth a player's army is Eric's to judge.
- **Both cut on turn 13:** the stores and what was on the road arm three more units. The last begin at the end of turn 19, and none in the 13 turns after.
- **It binds Almadena too.** Played with coin to spare, it trains 15 units of Kiln Riders in 24 turns with copper and 1 without.
- **Almadena's steward trains no Kiln Riders** with these rules or without them: his grain does not allow it. So he hardly feels a shut road.

40 turns, losses every fifth, for #246. The figures are the same whether Aquilar or Morivik is played, except for the one who is. Coin, then men in the field and in garrisons:

| | Seed | These rules | Freight free | No bronze rule |
|---|---|---|---|---|
| Tallas | 1 | 6,676, 3,197 | 6,770, 3,197 | 6,900, 3,253 |
| Tallas | 2 | 6,678, 3,140 | 6,784, 3,140 | 6,428, 3,384 |
| Almadena | 1 | 2,168, 2,072 | 2,276, 2,072 | 2,074, 2,068 |
| Almadena | 2 | 2,565, 2,068 | 2,675, 2,068 | 2,525, 2,064 |
| Aquilar | 1 | 5,576, 2,382 | 5,578, 2,382 | 5,576, 2,382 |
| Aquilar | 2 | 5,315, 2,566 | 5,316, 2,566 | 5,315, 2,566 |
| Morivik | 1 | 2,835, 2,225 | 2,835, 2,225 | 2,835, 2,225 |
| Morivik | 2 | 2,696, 2,418 | 2,696, 2,418 | 2,696, 2,418 |

- **Nobody collapses,** and everybody keeps all regions, because stewards started no wars yet when this was played.
- **The price of freight does not hold Tallas back.** It has the most coin and men either way, and free freight brings it about 100 coin in ten years. What holds it is a cut road, and that takes its best horse, not its coin.

A turn takes 13 ms at most with these rules, and `realm` about 9 ms.

### Metal by ship

Dec 25, on the real map. The player does nothing. 24 campaigns of 40 turns, six seeds for each faction he can play.

**Sunbeaks give the trade ships work** (Dec 25, later the same day). Ten years, six seeds each, and nobody makes war. Loads for Almadena that go by sea, and squadrons it lays down:

| Who plays, and what he builds | No bronze: loads, squadrons | 12 bronze: loads, squadrons |
|---|---|---|
| Aquilar, no ships | 1, 0 | 1, 0 |
| Aquilar, a squadron a year | 1, 4 | 5 or 6, 4 |
| Aquilar, two a year, and half of everybody's ships are lost every second year | 1, 6 | 7 or 8, 6 |
| Almadena, a squadron a year | 1, 10 | 20, 10 |
| Almadena, two a year where it can | 1, 19 | 21, 11 |

- **The computer builds as many as before.** A player of Almadena who wants two squadrons a year gets about one: a load is three turns on its way, and the stores aim at 28.
- **With 8 bronze** he gets 16 of 19, with 16 only 6. Twelve makes the navy live by its trade and does not stop it.
- **With the sea shut to her** (Morivik and Aquilar sell her nothing) Almadena buys Tallas's copper by road, 5 to 17 loads. So the road binds both sides again, but only when the sea is closed.

**Before that, hardly any metal went by sea when all were run by stewards:** 1 to 4 loads in ten years, 2 on average, all of them copper from Morivik's small mine in Rainier to Almadena, from Elliott Bay to San Pedro Bay. They save Almadena 41 coin in ten years on average, and 91 at most. Almadena's steward trains no Kiln Riders, so he needs copper only to fill his stores.

What the freight for 6 copper to Almadena costs, in coin. The metal itself is 24 more:

| | Spring | Summer | Autumn | Winter |
|---|---|---|---|---|
| Tallas, Groom to Vegas by road | 72 | 55 | 59 | 82 |
| Morivik, Rainier to Bernardino by sea | 49 | 43 | 45 | 55 |
| Aquilar, Gabriel to Bernardino by sea | 58 | 50 | 52 | 64 |
| Aquilar, Gabriel to Antelope by road | 128 | 101 | 107 | 144 |

- **A player of Almadena who arms Kiln Riders has a use for it.** With coin to spare he sent for 27 loads in 40 turns, all by sea: 14 from Morivik and 13 from Aquilar by the Golden Gate. They cost him 480 to 1,200 coin less than by road. The larger figure is from a game in which Tallas sold him nothing from turn 25 on.
- **It takes away Tallas's hold on Almadena.** Before, a Tallas that sold no copper left it with Aquilar's, at twice the freight. Now two others sell it for less than Tallas does.
- **Tallas's tin did not move.** In 8 campaigns of 30 turns, two seeds for each player, every load of tin set out in the same turn, by the same road, at the same price as before. The land everybody held and the men in the field were the same to a man. Treasuries differed by 0 to 7 coin, but for three: 24, 41 and 67.
- **Without the water prices in the movement file** 8 campaigns of 40 turns are the same to the last bit as before trade ships.
- **With losses every sixth turn,** as in "The tin road" above, Tallas has a little more: its copper stays at Groom. Over 24 turns with open roads the three seeds sent for 44, 42 and 45 tin, where it was 35, 42 and 45, and began 17, 18 and 18 units of lances, where it was 16, 18 and 18. A tin still costs 37.3 coin. With the Mojave road cut, or both roads, nothing changed.
- **With the Columbia mouth in its hands** Tallas's tin would leave the desert. It would sail from San Pedro Bay to Lewiston, for Palouse: 81 coin for 3 tin in spring, metal included, against 114 to Groom by the Mojave road. In winter 84 against 125.
- **Time.** An end of turn takes 1.5 to 2 ms longer on average (26 to 28 ms, and 21 to 23), and the longest is the same, 85 ms.

### Wars between the others

**With war aims (#342), Dec 25.** On the real map, 48 campaigns of 60 turns (15 years) for each kind of player: 12 seeds for each of the four factions as the player, at the middle setting. The same seeds were played with the rules from before #342. The columns "now" are with trade ships (#316) in the game, and since stewards ask the odds before every attack. The idle player only ends his turns. The other one is a script, simpler than any player: he feeds and trains, joins his armies, takes back what he lost and goes for weak capitals.

| | Idle, before | Idle, now | Playing, before | Playing, now |
|---|---|---|---|---|
| Land of a player's Aquilar after 5, 10 and 15 years (starts with 14) | 12.8, 11.1, 9.1 | 10.3, 8.2, 8.0 | 15.2, 14.9, 15.3 | 14.4, 13.8, 12.5 |
| Of a player's Tallas (15) | 13.8, 12.8, 11.6 | 11.4, 8.6, 8.0 | 15.6, 15.4, 16.1 | 14.6, 14.4, 14.2 |
| Of a player's Almadena (14) | 13.2, 12.0, 11.0 | 12.5, 11.4, 9.6 | 14.6, 14.8, 14.1 | 14.0, 13.8, 13.5 |
| Of a player's Morivik (11) | 10.5, 9.5, 8.8 | 9.5, 7.9, 7.2 | 11.5, 11.5, 11.4 | 11.8, 11.3, 11.3 |
| Attacks on the player in a campaign | 3.2 | 5.3 | 38.0 | 26.5 |
| Of these won by the attacker, in a hundred | 100 | 99 | 79 | 97 |
| Attacker and defender, men (middle one) | 453 on 93 | 716 on 140 | 337 on 141 | 512 on 135 |
| Attacks on his seat, all 48 campaigns | 1 | 36 | 7 | 29 |
| Campaigns that ended with the player's seat lost | 1 | 34 | 0 | 10 |
| Campaigns that ended with a steward's seat lost | 0 | 0 | 1 | 0 |
| Longest time without an attack on him, turns (middle, longest) | 32, 55 | 27, 48 | 7, 11 | 8, 23 |
| Fewest regions of any faction at any time | 7 | 6 | 7 | 6 |
| Places the stewards take from each other in a campaign | 23.1 | 24.1 | 19.8 | 22.0 |
| Turns of 60 with a road open for tin (fewest) | 57.4 (17) | 45.6 (5) | 58.1 (43) | 58.0 (50) |
| An end of turn, ms (longest) | 37 (264) | 52 (328) | 49 (491) | 59 (294) |

**What becomes of a war aim.** There are about 31 in a campaign, all stewards together. Of a hundred 58 end with the place taken, 38 are dropped and 4 take too long. One lasts 3.5 turns. Against an idle player 92 in a hundred succeed, against one who plays 77. Tallas wanted its port at the Columbia mouth or that port's region 280 times and took it 122 times, at least once in 67 of the 72 campaigns in which a steward runs it.

**How many regions the largest faction holds,** of 54, for the number that will win a campaign (#344). Per campaign:

| | Least | A tenth | A quarter | Half | Three quarters | Nine tenths | Most |
|---|---|---|---|---|---|---|---|
| Idle player, after 5 years | 15 | 15 | 15 | 16 | 17 | 18 | 19 |
| After 10 years | 15 | 15 | 16 | 17 | 19 | 20 | 21 |
| After 15 years | 15 | 16 | 17 | 18 | 20 | 20 | 20 |
| Playing, after 5 years | 14 | 14 | 15 | 15 | 15 | 16 | 17 |
| After 10 years | 14 | 14 | 15 | 15 | 16 | 16 | 17 |
| After 15 years | 14 | 15 | 15 | 15 | 16 | 17 | 19 |

- **An idle player loses ground within five years,** most as Aquilar and Tallas, least as Almadena. Almadena's neighbor to the north is its partner Tallas, which does not attack it, so mostly only Aquilar comes.
- **A player who plays is not wiped out.** The script keeps about what it began with. Before, it gained a little. It is attacked less often, by larger armies that nearly always win.
- **The script that plays Tallas loses its seat for good in about 3 of 10 campaigns,** mostly to Morivik. With 12 seeds it was 2 before trade ships and 8 with them, which looked like an effect. With 48 other seeds it was 16 before and 14 with them, so it was chance. With the 12 seeds in the table it is 2 again. Aquilar's 4 of 12 in the table are chance too: with 40 other seeds it is 8 now and was 7 before stewards asked the odds.
- **No steward was driven under 60 in a hundred** of its land by the end of any campaign.
- **An idle player's Tallas cuts its own tin road,** because Aquilar takes Groom and Lahontan from it. That is where the few turns with an open road are. When a steward runs Tallas, a road was open in at least 29 of 60 turns and at least 31 tin came in every campaign.
- **Tin comes from Almadena only,** or from a player who holds one of its mines, as before. The harness also counts loads Tallas moves between its own cities.
- **The stewards take many places and lose many again.** Between them the front goes back and forth, and the averages hardly move.

**Asking the odds before every attack.** Until then a steward counted men against the player, and an army on its way to its aim did not look again before it marched. 120 campaigns of 40 turns with the same seeds before and after:

| | Playing (96 campaigns), before | After | Idle (24), before | After |
|---|---|---|---|---|
| Attacks on the player | 2,068 | 1,854 | 114 | 100 |
| Of these the attacker had less than 40 in a hundred | 341 | 0 | 0 | 0 |
| By armies on their way to the aim | 1 of 347 | 0 of 372 | 0 | 0 |
| By armies still gathering | 81 of 528 | 0 of 413 | none | none |
| By armies with no part in an aim | 259 of 1,193 | 0 of 1,069 | none | none |
| Attacks on the aim's place by an army still gathering | 78 | 0 | 0 | 0 |
| Won by the attacker, in a hundred | 81 | 97 | 99 | 100 |
| Capitals stewards lost to the player, and took back | 1,162, 96% | 1,259, 96% | none | none |
| To each other, and took back | 731, 94% | 664, 91% | 192, 92% | 171, 91% |

- **It is not duller.** The player who plays is attacked about a tenth less often, and what is gone are attacks that could not succeed. Those that win are a few more than before, 1,801 where it was 1,694.
- **Stewards still take back what they lost,** nine times in ten or more, and mostly within two turns.
- **Not covered:** the script never orders a stand, so an attack on one is only in the tests.

**What trade ships changed (#316).** This and the next two parts were measured before stewards asked the odds before every attack. Hardly a campaign went the same way as before, and the averages did not move beyond chance. The same 96 campaigns without trade ships: an idle player ended with 8.0, 7.9, 9.8 and 6.8 regions, the script with 14.4, 14.0, 14.2 and 11.2.

**What the Columbia mouth gives Tallas.** In the 72 campaigns in which a steward runs Tallas, it held the mouth for some time in 66, for 10 turns in the middle one of those, and at the end in 25.

| Tallas held the mouth | Campaigns | Tin by sea, mean and most | All tin | Turns short of bronze | Land at the end: Aquilar, Tallas, Almadena, Morivik | Men in Tallas's armies at the end | Tallas's land against the same seeds without trade ships |
|---|---|---|---|---|---|---|---|
| Never | 6 | 1.7, 10 | 71.7 | 13.8 | 15.7, 15.0, 12.5, 10.8 | 2,508 | 0.2 less |
| 1 to 9 turns | 31 | 3.9, 14 | 66.6 | 11.9 | 14.3, 14.8, 13.6, 11.3 | 2,743 | 0.1 less |
| 10 turns or more | 35 | 13.7, 45 | 57.7 | 7.3 | 12.1, 16.5, 15.9, 9.4 | 2,695 | 0.2 more |

- **Tin does come by sea,** 604 of Almadena's 4,460 in 53 campaigns. While Tallas holds the mouth, three quarters of what it sends for goes by ship, about one tin in two turns. The rest of the 604 went to harbors it had taken from Aquilar, or was sent for when it did not hold the mouth. In all there is no more tin than before, 62.7 a campaign against 62.0. While it holds the mouth it even sends for less, and has more bronze lying ready.
- **Tallas does not run away with the game.** With the mouth it is larger, but no larger than in the same campaigns without trade ships, and its armies are no bigger. It has the land because it took Morivik's, not because of the tin. It never held more than 20 regions at the end, where it was 21 before.
- **The tin is still Almadena's.** The one exception is as before: a player's Aquilar that has taken tin mines sells it 48, 7 of them by sea. No steward but Almadena's sold any.

**Almadena's ships and a war aim.** A steward lays down ships only while the player has some, and neither player above builds any. So 24 more campaigns of 60 turns were played for each column: an idle player of Aquilar or Morivik, 12 seeds each, who in the first two columns lays down warships worth 3,000 coin.

| Almadena, run by a steward | With war aims | Without | With war aims, player without ships |
|---|---|---|---|
| Squadrons after 5, 10 and 15 years | 1.1, 2.3, 2.8 | 3.0, 4.0, 4.0 | none |
| Campaigns in which it ever matched the player's navy | 15 of 24 | 24 of 24 | |
| What held it back, of a hundred turns behind him: coin or food, men, bronze | 84, 11, 5 | 81, 12, 7 | |
| Bronze in store, mean | 19.7 | 18.5 | 25.1 |
| Turns with less than the 12 a squadron takes, in a hundred | 13 | 11 | 2 |
| Turns without any bronze, of 1,440 | 35 | 63 | 0 |
| Tin in store, mean and least | 120, 21 | 121, 21 | 120, 21 |

- **It still builds, but slower:** the first squadron is laid down in turn 7 in the middle campaign, where it is 5 without war aims, and after five years it has a third as many. In 1 of 24 it never built any. The reserve of coin and grain money stops it, because an aim spends more on men and their bread. Bronze seldom does.
- **The stores do not run dry.** Tin piles up. It has no copper of its own, and what it buys becomes bronze at once, so none in store is normal: that was so in two turns of three with ships and without.

**The other two settings** were only checked, before trade ships, with 12 campaigns of ten years for each kind of player. Quiet (12 in a hundred turns, 95 battles in a hundred, 2 turns) is clearly milder: an idle player lost 0.3 to 4.3 regions in ten years, and there were 7 to 9 aims a campaign. Fierce (70, 75, 3 turns) hardly differs from the middle one: he lost 2 to 7, and at the middle setting 3 to 6.

**Before war aims (#326).** The numbers from here to the end of this section were measured then and are kept to compare.

Dec 25, on the real map: 384 campaigns of 40 turns (ten years), 12 seeds for each of the four factions as the player, with three settings of how warlike the stewards are, and the same campaigns with the rules from before #326. Every battle is settled by the rule in "Settling a battle". The idle player only ends his turns. The other one is a script, simpler than any player: he feeds and trains, joins his armies, takes back what he lost and goes for weak capitals.

| | An idle army looks for a war, in a hundred turns | It wants to win, in a hundred battles | At most so far |
|---|---|---|---|
| Quiet | 6 | 95 | 2 turns |
| Middle (used) | 15 | 90 | 3 turns |
| Fierce | 40 | 75 | 3 turns |

Regions held by each faction, over all four players, one of whom is idle: Aquilar, Tallas, Almadena, Morivik.

| | Start | After 5 years | After 10 years | Least and most after 10 years |
|---|---|---|---|---|
| Before | 14, 15, 14, 11 | 14, 15, 14, 11 | 14, 15, 14, 11 | the same |
| Quiet | 14, 15, 14, 11 | 14.0, 15.0, 14.0, 11.0 | 13.9, 15.2, 14.0, 10.9 | 11 to 16, 12 to 18, 12 to 17, 8 to 14 |
| Middle | 14, 15, 14, 11 | 14.1, 14.8, 14.0, 11.1 | 14.2, 14.9, 13.9, 11.0 | 10 to 18, 11 to 17, 10 to 18, 9 to 14 |
| Fierce | 14, 15, 14, 11 | 13.8, 15.0, 14.2, 11.0 | 13.5, 14.8, 14.5, 11.2 | 8 to 19, 9 to 20, 9 to 19, 6 to 15 |

| | Before | Quiet | Middle | Fierce |
|---|---|---|---|---|
| Battles between others in a campaign, about | 0 | 4 | 8 | 12 |
| Places they take from each other in a campaign | 0 | 9.4 | 15.1 | 22.2 |
| Attacks on an idle player in a campaign | 0 | 1.4 | 1.9 | 3.4 |
| Regions an idle player loses in ten years | 0 | 1.5 | 1.9 | 3.5 |
| Attacks on the player who plays | 23.9 | 23.2 | 24.4 | 24.6 |
| Regions the player who plays has won after ten years | 0.8 | 0.6 | 0.5 | 0.6 |
| Turns of 40 with a road open for tin, idle and playing | 40, 38.6 | 39.4, 39.4 | 38.6, 39.3 | 39.4, 39.0 |
| The fewest such turns in one campaign | 40, 28 | 23, 33 | 17, 30 | 27, 24 |
| Lines of news a turn, idle and playing | 1.7, 5.5 | 2.5, 5.8 | 3.0, 6.0 | 3.8, 6.5 |
| The most lines in one turn | 17 | 18 | 26 | 20 |

- **Nobody is wiped out.** At the middle setting no faction ended ten years with fewer than 9 regions, and every seat was held at the end. At the fierce one the least was 6, and Almadena had lost its seat in 1 of 48 campaigns with an idle player.
- **Almadena and Morivik still hardly gain,** on average. With an idle player and a steward of their own they went from 14 to 14.5 and from 11 to 11.5 at the middle setting. They ended above their start in 28 and 33 of a hundred such campaigns, where it was never before. Against a player who plays, that hardly happens.
- **The player is the one who loses ground when he does nothing.** What the stewards gain on average comes from him.
- **Tin keeps coming.** In no campaign did Tallas get none. With an idle player who runs neither Tallas nor Almadena a road was open in every turn. In the four campaigns with an idle player at the middle setting where it was shut longest, he ran one of the two, Aquilar's steward had taken desert regions from him, and the road stayed shut to the end. No steward ever sold Tallas tin but Almadena's. A player's Aquilar who took tin mines did sell it some, as he could before.
- **A long turn of news** is mostly armies marching in and out of sight, and one army can give the same line more than once. That was so before, and there is more of it now.
- **An end of turn** took 26 ms on average and 125 at most with an idle player, 32 and 191 with the other, at the middle setting and with four campaigns running at once. Before it was 2 and 31, 16 and 99.

To measure again, with an empty folder of your own outside the repo: `npx tsx tests/campaign/wars/run.ts <folder>`. It takes about ten minutes with 4 workers and goes on where it stopped.

### Walls and sieges

Dec 27 (#373, #397). 192 campaigns of 15 years, 12 seeds for each faction as the player, with an idle player and with the average one of the runs above, from war and from peace. To win, somebody has to take a seat (#344), so the question is how often one falls. Lost by the faction it began with, the player's own, and those of the three the computer runs:

| | Player's, he is idle | Player's, average | Player's, careful | Stewards', idle player | Average | Careful |
|---|---|---|---|---|---|---|
| Before walls and sieges | 71 | 89 | | 12 | 19 | |
| Walls and a season before the city, nobody goes hungry | 66 | 45 | 48 | 2 | 3 | 3 |
| The same and hunger | 73 | 57 | 59 | 10 | 8 | 8 |
| The same with the later rule for very many men at an open gate (`SETTLE_GATE`), as it is now | 76 | 64 | 66 | 15 | 11 | 11 |
| Only the season, the gate no harder than an open one | 73 | 73 | | 12 | 9 | |

- **With walls alone the computer's seats hardly ever fell:** 5 times where it had been 31. The aim was at least half as often as before, and the player's seat no more often. With hunger, as it is now, it is 26 and 140, before 31 and 160. An idle player loses his 5 times more often than before, 76 for 71, which may be luck. Only the row "as it is now" has the later rule for open gates, and part of its difference may be that rule or luck.
- **A weaker gate does not help.** What the ram costs is hardly the minute it needs at the gate, so 300, 450 and 600 are the same to it. Only axes and sappers gain, until the ram is worth nothing beside them ("Settling: a shut gate"). So the gate stays at 600.
- **Hunger is one number,** and 10 in a hundred the first that was tried. One season of it takes back about what the wall gives against a ram, and nothing for an army that brings axes at once.
- **Others that were weighed and not built:** both engines for an army that camps two seasons, since a ram and sappers together won more than the ram alone in the Sim's battles (10 of 12 beside 17 of 24), and one jar of fire in place of two.
- **The careful player** is the average one, but from his camp he storms only with even odds or better, waits four seasons for them, and has his other armies come to him. It changes nothing for the seats that fall. As it is now, the average player stormed a seat 12 times in 96 campaigns, 10 of them with a ram, and won none. The careful one stormed 4 times, twice with a ram, and won those two. So the script wastes its battles, but it was the rule that kept seats from falling: without hunger the careful player saw 3 fall, with it 8. **Almost all the seats that fall are taken by other stewards, not by the player.** Neither script gathers an army for a seat, so these runs do not show that a player can win by one.
- **What a real player can do,** by the rule: a full army of twenty units, about as many men as stand in a steward's seat on average, wins there 30 times in 100 with axes at once, 43 with a ram after one season, 48 after two, 54 after three and 60 after four. At an open gate it would be 39. These are three factions and three seeds each, an idle player, every fifth turn, and nobody comes to help the city.
- **Why a steward's seat is hard to take at any time:** on average 1,100 to 1,300 men stand in it. The main army a player begins with would win there by the rule 10 to 14 times in 100 at an open gate. Whoever wants a seat needs a second army with the first, has to starve it, or has to come when theirs is away.
- **Nothing else moved:** places taken 19 to 20 in a campaign and land at the end within half a region of what it was. An end of turn took 49 to 60 ms on average and at most 321.

### Cities and stands

Dec 24, on the real map: 24 campaigns of 14 turns, each faction against each other one, with two seeds. The player's script leaves one unit of foot in every capital he takes and tells an army of under 180 men to make a stand. All 153 battles were fought by the Sim with the computer on both sides. Each of the 107 battles for a city was also fought the old way from the same start: in the open, no stand, and of an army and a garrison only the army.

| Who is inside | Battles | Men, attackers and defenders | Held, now and the old way | Attackers killed, now and the old way | Length, middle one, now and the old way | Longest now |
|---|---|---|---|---|---|---|
| The player's garrison | 17 | 492 and 44 | 0, 0 | 19, 4 | 164 s, 61 s | 261 s |
| Another faction's garrison | 31 | 339 and 111 | 1, 0 | 55, 11 | 264 s, 62 s | 882 s |
| The player's army and garrison | 5 | 536 and 262 | 0, 0 | 155, 85 | 436 s, 114 s | 885 s |
| Another faction's army and garrison | 24 | 453 and 383 | 10, 2 | 152, 64 | 479 s, 174 s | 886 s |
| The player's army, nobody in the garrison | 21 | 434 and 275 | 10, 3 | 180, 100 | 464 s, 239 s | 1257 s |
| Another faction's army, nobody in the garrison | 9 | 441 and 519 | 8, 5 | 236, 197 | 642 s, 269 s | 1028 s |

| Attackers for each man inside | Battles | Held, now and the old way |
|---|---|---|
| under 0.8 | 13 | 13, 5 |
| 0.8 to 1.25 | 14 | 10, 4 |
| 1.25 to 2 | 23 | 6, 1 |
| 2 to 3 | 16 | 0, 0 |
| 3 or more | 41 | 0, 0 |

- **A garrison alone takes about five times as many attackers with it as before,** and still falls. It held once in 48.
- **An army inside its city holds against as many as itself** more often than not, and against twice as many never.
- **Every battle ended.** The longest for a city took 21 minutes of battle time, between two armies of ten units.
- **An army told to stand in the open** was attacked 27 times, with 49 men against 404 on average. It never won, and killed 21.
- **More battles are fought to the end.** 41 of the 107 were at three to one or worse. A few men in a city used to be gone in half a minute, or ran if they were an army. Now they take 2 to 4 minutes when he plays them.
- **A bigger side than any in these runs:** 14 units inside against 10, and 18 against 14, two seeds each. The city held all four, in 227 to 777 s.
- **An end of turn** took at most 252 ms.

### Settling: the measured battles

Dec 25: 4,264 battles fought by the Sim with the computer on both sides, between armies as the campaign makes and places them, with the unit numbers proposed in #326. The numbers of the rule are read off 1,712 of them: starting armies, second armies, garrisons and armies of any units a player could raise, from 3 to 20 units, most of them with losses, from about 1 to 3 up to more than 3 to 1, in the open, against a stand and at a gate. One number, for shooters without cover, comes from 359 armies of only one or two kinds of unit. The other 2,193 were held back, and these are the ones below. Which kinds of number the rule has was decided while many of the held-back battles could be seen already, all but the last row. None of them went into the numbers.

Each pair is the real battles first and the settled ones after. Lost means lost for good, in a hundred of the men who came. The real battles are the old ones, from Dec 25. The settled ones are by the rule of Dec 27, with what was changed since for worn armies and for very many men at a gate. "Settling: battles after the battle AI changed" has the new battles.

| Battles held back | Number | Attackers win | Attackers lose | Defenders lose |
|---|---|---|---|---|
| Armies of all sorts and sizes | 581 | 61%, 61% | 48%, 48% | 60%, 61% |
| of these in the open | 262 | 55%, 53% | 50%, 51% | 55%, 54% |
| against a stand | 108 | 59%, 59% | 49%, 50% | 63%, 65% |
| at a gate | 211 | 69%, 71% | 44%, 43% | 66%, 68% |
| Two starting armies, open | 317 | 56%, 52% | 61%, 57% | 64%, 58% |
| Two starting armies, stand | 100 | 9%, 21% | 75%, 72% | 54%, 53% |
| Starting army against 70% of one, stand | 103 | 83%, 84% | 48%, 44% | 82%, 81% |
| Starting army against 70% of one, gate | 100 | 82%, 83% | 50%, 48% | 76%, 76% |
| Starting army against 50% of one, gate | 112 | 100%, 99% | 30%, 32% | 79%, 81% |
| Starting army against second army and garrison, gate | 100 | 87%, 96% | 45%, 36% | 73%, 80% |
| Second army against a garrison of 2, gate | 103 | 100%, 97% | 24%, 33% | 77%, 80% |
| 70% of a starting army against a whole one, open | 100 | 2%, 5% | 77%, 75% | 32%, 31% |
| Starting army against second army, open | 112 | 100%, 100% | 8%, 14% | 69%, 76% |
| Two second armies, open | 100 | 39%, 50% | 55%, 56% | 47%, 56% |
| Armies of one or two kinds of unit | 363 | 56%, 57% | 49%, 49% | 60%, 59% |

- **Over all sorts of battles the settled result is as good as the real one,** on average. When he is told 80 or 90 in a hundred, the real battles are won that often.
- **For one pair of armies the odds can be off by more.** Of 48 pairs with 25 to 29 battles each, 11 differ by more than 10 in a hundred. Chance alone gives some of these. Three are too far off for that: see "Settling: the three pairs that are settled wrongly", and "Settling: how sure the odds are" for how common it is.
- **Horse at a gate** has had its own number since Dec 25. In the held-back battles where three in ten of the attackers' men or more ride, they won 60 in a hundred. The rule said 71 before and says 62 now. The number was tried because such battles were off, some of the held-back ones among them, but it was read off the others only.
- **More units in one army** seem to help a little in the open and to be in the way at a gate, about 2 in a hundred of the strength for each. That made the rule hardly better, and it would pay to split units up. It is left out.
- **A very strong army in the open pays less than he is told.** A starting army that meets a second army loses 8 in a hundred, and the rule says 14.
- **Between two whole starting armies a stand holds more often than the rule says,** 91 in a hundred against 79. In the open the attackers do a little better: 56 against 52. The same army on both sides gave the attackers 88 of 160.
- **Generals.** In the battles the numbers come from, 7 of 1,318 winning generals fell and 122 of 1,018 beaten ones. The rule lets 122 fall there in all. In the named battles it lets 71 fall where 39 did.
- **The losses lie inside the ranges he is told** 93 times in a hundred in all sorts of battles, and about 3 times in 4 where one side cannot win, because there is then only one range.
- **Draws:** 4 of 4,264. Both sides broke at the same moment. No battle went on for longer than 25 minutes.
- **One side cannot lose from 2.5 times the strength on.** The strongest side that lost had 2.1 times. From 2.25 times on nobody lost, in about 700 battles. In 97 more, masses of poor troops had 1.5 to 3.5 times the strength of a little of the best foot, and won them all.

**To measure again,** after the units or the battle rules have changed, with an empty folder of your own outside the repo:

`npx tsx tests/campaign/settling/run.ts <folder> 1700 25 800 600 4 write`

It takes about an hour and a half with 4 workers, goes on where it stopped, writes the numbers into `src/campaign/rules.ts` and prints the comparison above. With only a folder it fights 8 battles in a few seconds and changes nothing. The top of the script says what each number is. The raw results are not in the repo. The numbers quoted here and in "Settling a battle" are then to be brought up to date by hand.

### Settling: worn armies

Dec 26. Armies out of late campaigns showed that the rule thought too little of worn units. So the 1,712 battles the 7 had been read off were asked again (a sample of 38 fought again ended man for man the same), and 1,093 new ones were fought: 640 between late armies of new campaigns, in the open, against a stand and at gates, and 453 in the open between starting and late armies in all pairings.

What the number should be, by each lot alone, and the range it could be in 95 of 100 such lots:

| | Open | Stand | Gate |
|---|---|---|---|
| The battles it was read off | 10 (8 to 12) | 9 (6 to 12) | 3 (1 to 5) |
| Held back, all sorts | 8 (2 to 14) | 6 (0 to 13) | 5 (3 to 8) |
| Armies of one or two kinds | 8 (5 to 12) | 11 (9 to 15) | 6 (2 to 10) |
| Late armies, the first 240 | 16 (12 to 21) | | |
| Late armies, the second 240 | 12 (9 to 15) | | |
| Late armies of new campaigns | 11 (8 to 15) | 9 (6 to 11) | 6 (5 to 8) |

- **The old battles agree when they are asked by place.** A third of them were at a gate, which wants less, and one number for all came out at 7.
- **In the field 10** fits every lot but the first of the late ones. `run.ts`, which finds all numbers of the rule afresh from the old battles alone, now says 10 too.
- **At a gate it stays 7.** The old battles want less, but on those held back and the new ones a lower number is no better.

How often the much fresher side wins in the field (its men 30 points nearer to full strength), in a hundred:

| | Battles | Really | Said with 7 | Said with 10 |
|---|---|---|---|---|
| The battles it was read off | 517 | 58 | 62 | 59 |
| Held back, all sorts and named | 199 | 71 | 72 | 70 |
| Late armies, both lots of 240 | 146 | 34 | 52 | 45 |
| Late armies of new campaigns, open | 62 | 35 | 51 | 43 |
| The same, stand | 58 | 43 | 52 | 42 |
| Starting and late armies in all pairings, open | 120 | 44 | 59 | 52 |

- **What a battle costs** is told as well as before: within 1 in a hundred of what it was, for either side and in every sort.
- **Late armies at a gate** are settled too well for the attackers: they won 37 of 100 where the rule said 48 (320 battles). That is not a matter of worn units. Since Dec 27 it says 45: see "Settling: how many men meet at a gate".
- **Almadena against late armies.** Its starting army beats other starting armies more often than the rule says, 60 for 46 (72 battles), and late armies less often, 25 for 47 (67). Starting armies of the other three beat late ones as often as the rule says, 47 for 46 (135). With the men of the late army put together into whole units Almadena won 36 for 46 (75). So part of it is how its few strong units fare against many small ones, above all the Kiln Riders, who kill a third fewer for each man. That is the fighting and not the settling, and no type gets another number for it.

### Settling: how many men meet at a gate

Dec 27 (#397). 980 random battles at an open gate gave the number: the 562 from before and 418 fought again after the battle AI had changed. Held back were 220 new random ones, 200 new ones between late armies, 346 new ones between armies with a name, and all the old ones.

**What happens in the gate.** Whoever comes with more men cannot use them. In 90 of these battles the men who fight were counted every five seconds:

| The attackers' foot | Battles | Of them fight at a time | Of the defenders' foot |
|---|---|---|---|
| under 150 | 21 | 33 of 105 | 30 of 113 |
| 150 to 300 | 37 | 56 of 222 | 47 of 177 |
| 300 to 450 | 28 | 76 of 372 | 60 of 271 |
| more | 4 | 104 of 612 | 61 of 411 |

**The rule** (`SETTLE_GATE`): up to 1,000 men on the field an open gate counts 117 for 100, and from there it rises in a straight line to 132 with 2,400. The 980 battles say no more of the second number than that it is higher. Later ones put it at 128 to 158 (next section). It is set just under that of a gate shut against a ram, so that an open gate is never the harder one. Late armies would have it higher still.

How many in a hundred the attackers win:

| At an open gate | Battles | Really | Said before | Said now |
|---|---|---|---|---|
| Late armies, old battles | 320 | 37 | 48 | 45 |
| of these with more than 1,500 men | 23 | 9 | 50 | 35 |
| Late armies, new battles | 200 | 38 | 49 | 46 |
| Armies of all sorts, old | 211 | 69 | 72 | 71 |
| Armies of all sorts, new | 220 | 65 | 68 | 67 |
| Armies of one or two kinds, old | 220 | 51 | 54 | 53 |
| Starting army against 70% of one, old | 100 | 82 | 85 | 83 |
| Starting army against 70% of one, new | 218 | 87 | 85 | 83 |
| Starting army against second army and garrison, old | 100 | 87 | 97 | 96 |
| Starting army against second army and garrison, new | 148 | 84 | 96 | 96 |

- **It helps a little nearly everywhere and hurts nowhere by more than chance,** but it is small. Between late armies about a third of what was wrong is gone. The rest has no cause that was found: their attackers do worse at every size, and their many small units, their worn ones, their shooters and their horse do not explain it in other armies.
- **How it was chosen:** the 980 battles alone fit 116 or 117 best. That the gate counts more only from 1,000 men on was settled after the held-back battles had been seen, so they are no longer a clean test of it.
- **Tried and left out,** because each made battles worse that it was not read off: a gate worth less with few men (that one fitted the 980 best of all, and all five held-back lots spoke against it), more for armor, a stronger pull of good units, other numbers for shooters or for horse outside and inside the wall, fewer points for many units, and more or less for worn ones.

### Settling: a gate on the battle AI as it ships

Dec 27 (#397). After the numbers below were read off, the battle changed once more: riders of the computer wait out of bowshot before a wall, and engines go to a unit with men enough. So the gate was fought again, 1,356 battles in all. None of them is among those the numbers were read off, except that the shut gate has the same armies as before. **No number changed.**

| | In the rules | The new battles fit best | Almost as well | Battles |
|---|---|---|---|---|
| Open gate, up to 1,000 men | 117 | 117 | 113 to 120 | 509 random |
| Open gate, 2,400 men | 132 | 142 | 128 to 158 | 640 random and 200 late |
| Horse at a gate | 58 | 58 | 54 to 66 | 640 random |
| Shut, ram | 133 | 131 | 122 to 141 | 60 |
| Shut, sappers | 152 | 147 | 137 to 157 | 60 |
| Shut, axes | 154 | 149 | 139 to 159 | 60 |
| The same battles, gate open | 117 to 132 | 119 | 110 to 129 | 60 |

How many in a hundred the attackers win at an open gate:

| | Battles | Really | Said |
|---|---|---|---|
| Random armies | 640 | 65 | 65 |
| with fewer than 500 men in all | 212 | 67 | 66 |
| 500 to 1,000 | 297 | 73 | 74 |
| 1,000 to 1,500 | 122 | 46 | 47 |
| Late armies | 200 | 44 | 49 |
| of these with more than 1,500 men | 48 | 40 | 48 |

- **All four factions** are in the random armies, 142 to 179 battles for each on each side. Attacking, each wins within 2 in a hundred of what is said. Defending, three are within 3, and against Almadena the attackers win 58 where the rule says 64, twice the error of so many battles.
- **Horse needs one number, not two.** Riders outside and inside the wall were tried apart: 66 and 54 fit best, and 58 for both fits as well.
- **The upper end** now has a measure. Alone it would be about 142, but an open gate must not be harder than one that is shut against a ram, and 132 is within the error. Late armies stay settled a little too well for the attackers, by about 5 in a hundred.
- **The open field and stands** were not fought again. The change for riders leaves them the same to the last bit.

### Settling: the three pairs that are settled wrongly

Dec 27 (#397). All were fought again with 48 new seeds, after the battle AI had changed for the first time. The two at a gate were fought once more, 88 battles each, since riders wait out of bowshot. Morivik at 70% is settled rightly now, so two pairs are left.

| | Really, Dec 25 | Really, before the riders waited | Really, now | Said before | Said now |
|---|---|---|---|---|---|
| Tallas's starting army, Almadena's second army and garrison, gate | 60 | 56 | 72 | 94 | 94 |
| Tallas's starting army, Morivik's at 70%, gate | 56 | 67 | 77 | 79 | 77 |
| Morivik's second army, Aquilar's second army, open | 12 | 10 | not fought again | 48 | 48 |

**Tallas at a gate.** The counts in this part are from before the riders waited, where nothing else is said. It is this army before this city, and not one of the two: three other starting armies won 70 of 72 before Almadena's city, and Tallas won 69 of 72 before three others. Without its two units of Shade Bows Almadena's city falls to Tallas 24 times in 24.

- Its foot hits weakly and meets Palm Shields behind their wall of shields, so the fight in the gate lasts 770 s, where Morivik needs 490. All that time the Shade Bows behind the gate shoot at whoever waits. Tallas loses about 120 men to arrows in one battle, the other two about 80.
- **The computer wasted its riders there,** and no longer does. They are to cover the flank of the line (`cavThink` in `src/sim/battle.ts`, "6. Screen the flank of our line"). When the line stands in the gate, that place is just outside the wall, within bowshot of the archers behind it. There they stood and waited: 16 of 33 Dust Riders were shot in one battle, and the rest ran. The Sim has changed that: they wait out of bowshot ("Riders out of bowshot" in `docs/sim-spec.md`). With the same 48 seeds Tallas now takes Almadena's city 39 times and not 27, and beats Morivik 34 times and not 32. With 40 more seeds each it is 63 of 88 and 68 of 88.
- **What is left at Almadena's city,** 72 for 94, is the first point: a long fight in the gate under the Shade Bows. No number for one army was made for it.
- The phalanx is not to blame. In a copy of the battle in which Ward Shields do not raise it before a gate Tallas won 50 of 96, and 59 with it.

**Morivik's second army** is two Warbands, javelins and archers, against two Heavy Infantry with the same. It comes down to a Warband against Heavy Infantry, front to front. One of each alone: the Warband wins 5 of 39, where the rule says 46 in a hundred. About as many men fight on both sides, 16 to 26 of each unit, and the 30 men a Warband has more stand in its rear ranks. With a general on both sides it wins 15 of 40, with everything twice 3 of 40. The fight is even when Aquilar comes with a tenth fewer men (20 of 40). The computer does nothing foolish here. In mixed armies a number for Warbands against Heavy Infantry makes the odds no better: in the random battles it points the other way. So there is none.

### Settling: how sure the odds are

Dec 27 (#397). 24 pairs of random armies in the open and 24 at a gate, all told 30 to 70 or nearly so, each fought 8 times with other seeds.

- **Most battles that are told as open are not.** In the open 14 of the 24 pairs went one way at least 7 times in 8, at a gate 13. When the rule says 50 in a hundred, it means that it cannot tell which of the two is better. It does not mean that this battle would go either way.
- **How far off the rule is for one pair,** by these and the pairs with a name together: about 7 in a hundred of the strength in the open and 11 or 12 at a gate. So where he is told 50, the real chance lies between 20 and 79 in the open for 8 pairs of 10, and at a gate between 5 and 95. Told 80, it is 70 to 97 in the open and 45 to 100 at a gate.
- **Over many battles the odds are still true.** Of all he settles at 50 he wins half.

**So the card uses words at a gate** (Dec 27). A range there would read "5 to 95", which says nothing. The first line is built, the second is only a proposal:

- At a gate, told 10 or 90 and beyond as now. For 20 to 80: "Either side can win", and in the tooltip: "At a gate nobody can tell from the numbers alone. Settled, you win about 6 of 10 battles like this one."
- In the open and against a stand the tens stay. The tooltip says: "Of ten battles between armies like these you win about 6. These two may be better or worse matched than they look."
- The luck itself stays as it is. Only what he reads changes.

### Settling: battles after the battle AI changed

Dec 27 (#397). Almadena and Morivik were fought again, because Palm Shields now take a charge of Warbands behind their wall of shields. All battles are new.

| | Battles | Really | Said |
|---|---|---|---|
| Almadena against Morivik, starting armies, open | 40 | 50 | 51 |
| Morivik against Almadena, starting armies, open | 40 | 48 | 54 |
| Almadena's second against Morivik's, open | 48 | 54 | 51 |
| Morivik's second against Almadena's, open | 40 | 42 | 54 |
| Almadena against Morivik's stand, starting armies | 40 | 5 | 19 |
| Morivik against Almadena's stand, starting armies | 40 | 20 | 21 |
| Almadena's second against Morivik's, stand | 40 | 22 | 19 |
| Almadena against Morivik at 70%, stand | 40 | 70 | 84 |
| Almadena against Morivik at 70%, gate | 40 | 95 | 82 |
| Morivik against Almadena at 70%, gate | 40 | 100 | 87 |
| Almadena against Morivik's second army and garrison, gate | 40 | 100 | 96 |

- **The numbers hold.** In all 448 battles Almadena won 53 in a hundred, and the rule says 53. The losses are as far from what it says as they were in the old battles. No other pair was fought again in the open or against a stand.

### Settling: what the ground does

Dec 25: 3,840 battles, the same 48 pairs of armies in the open and 48 against a stand, on the open field and on each of the 39 squares a campaign battle can be fought on. All were pairs that either side can win. The table by ground is in `reports/balance/2026-12-25-ground.md`.

- **The ground changes little about who wins,** with the computer on both sides. Its grounds differ by about 2 in a hundred of the defenders' strength, 5 battles in a hundred. That is more than luck (p = 0.005), and the numbers make the rule a little better for armies they were not read from.
- **The losses are the same** as on the open field, within 2 in a hundred.
- **No pattern held.** Height, a slope just in front of the defenders, width, fords and the kind of country were each tried on the first half of the battles. The two clearest, a slope in front and the eleven named places, were gone in the second half. So each ground has its own number and there is no rule for passes or hills.
- **Horse on rough ground** did worse in both halves, but a number for it did not make the rule better for other armies. It is left out.
- **This says how the computer fights.** A player who uses the ground well can do better than the odds he is told.

**To measure again** after the units, the battle rules or the fields have changed, with an empty folder outside the repo: `npx tsx tests/campaign/settling/ground.ts <folder> 48 8 write`. It takes about an hour with 8 workers and goes on where it stopped. A new field or square needs this: a test fails while a ground has no number.

### Settling: arms and armor

Dec 26. The Sim measured armies that are equal but for their arms (`docs/sim-spec.md`, "Arms and armor"): with one piece they win about 80 in 100, with both 93. That comes to 115 for one piece and 132 for both. Then battles with armies out of whole campaigns, worn and mixed as they are, all on open ground:

| Battles | | Fought | Won in 100, with the Sim's numbers | With ours |
|---|---|---|---|---|
| Against itself without, Aquilar, Tallas and Morivik | both | 120 | 92, said 94 | 90 |
| | arms | 120 | 81, said 80 | 74 |
| | armor | 120 | 83, said 80 | 74 |
| Almadena against itself without | both | 150 | 85, said 94 | 89 |
| Against another faction about as strong with its kit | both | 179 | 34 ± 4, said 51 | 40 |
| | arms | 90 | 43 ± 5, said 56 | 49 |
| | armor | 90 | 34 ± 5, said 49 | 42 |
| The same, Almadena | both | 60 | 8 ± 4, said 49 | 39 |
| | arms | 30 | 30 ± 8, said 55 | 48 |
| | armor | 30 | 13 ± 6, said 47 | 40 |
| Another faction about as strong, nobody with a kit | none | 240 | 49 ± 3, said 49 | 49 |

- **A kit is worth more against an equal than against a crowd.** An army that is about as strong only because of its kit has 76 to 92 men for 100, and loses more often than the rule says. The rule has one number for both, and it lies between the two: it says somewhat too little for equals, and somewhat too much for the few.
- **Almadena's armies out of late campaigns are settled too well,** with kits (39 in 100, where they win 8) and without. In two lots of 240 battles without kits they won 37 and 31 where the rule says 51 and 53. In 90 battles between starting armies made even they won 52 where it says 47. At least part of it is the fighting: a few strong units do badly against many small ones ("Settling: worn armies"). Nothing is changed for it. Whoever leads such an army had better not settle.
- **Worn armies are settled too low, for every faction.** The side that is much fresher (its units 30 points fuller) won 34 in 100 of these 480 battles where the rule says 52. So in the field each man a unit lacks counts for 10 in place of 7 since then ("Settling: worn armies").
- **To check again:** `npx tsx tests/campaign/settling/kits.ts <folder> [battles] [seconds]`.

### Settling: a narrow pass

Dec 31, for #229: `npx tsx tests/campaign/settling/narrows.ts <folder> 200` fights 200 battles in the narrow pass, and 50 of the same armies each on a standard pass and on the open field, all with a stand. The Sim plays both sides.

| Attackers, times as strong | Defenders win in the narrow pass | On a standard pass | On the open field |
|---|---|---|---|
| 0.9 to 1.2 | 81 of 85 | 14 of 19 | 14 of 19 |
| 1.2 to 1.5 | 41 of 49 | 4 of 13 | 3 of 13 |
| 1.5 to 1.9 | 20 of 37 | 0 of 9 | 1 of 9 |
| 1.9 to 2.6 | 10 of 28 | 0 of 9 | 1 of 9 |

- **Two numbers, not one.** Only a few men meet in the gap at a time, so being stronger helps less than elsewhere. With the usual power of 10 the best worth is 171 for 100, but the weaker side then wins far too seldom. Both fitted together give a worth of 185 and a power of 5 (4 to 6.5), which is what the rules have (`SETTLE_HOLDS`, `SETTLE_NARROWS_POWER`). On the standard pass and the open field 10 still fits.
- **The price is high for an attacker.** When he wins, he pays 47 to 122 in a hundred of as many men as the beaten side is worth (33 to 69 on a standard pass). The defenders pay 22 to 43.
- **Length:** half of the battles are over within 333 s, nine in ten within 598 s, the longest took 1,025 s. One of 200 ended without a winner.
- **Who is in it matters more than the rule knows.** Fitted on their own, defenders with three or more units of missile troops were worth 186, with none 146, and eight armies without foot 112 (all with a power of 10). The rule has one number for all.
- **How often it matters:** the computer seldom goes there by itself. In 12 campaigns of 40 turns no army ended a turn in either hex. But when Aquilar declares war on Almadena in the first turn and leaves its small second army in one of them, the attack came between turn 6 and turn 10 in all 8 campaigns. The bigger main army was attacked later, from turn 14 on, or once not within 24 turns.

### Settling: a shut gate

Dec 27 (#373). 85 random battles at a gate, armies of any size against garrisons and armies, 60 of them picked because the attackers are worth 90 to 190 in 100 of the defenders. Each was fought four times in the real rules with the computer on both sides: at an open gate, and at a gate of strength 600 against a ram, sappers under a roof, and axes alone. "Holds" is the number that fits best who won, with all others as they are, and in brackets what would fit almost as well.

| The gate | Attackers win | Of 52 where they are worth 100 to 200 in 100 | Holds | The attackers pay when they win | The defenders pay when they win | Middle length |
|---|---|---|---|---|---|---|
| Open | 58 | 42 | 116 (107 to 125) | 37 to 87 | 19 to 58 | 364 s |
| Shut, ram | 49 | 34 | 133 (124 to 143) | 42 to 92 | 15 to 53 | 555 s |
| Shut, sappers | 39 | 26 | 152 (142 to 163) | 55 to 108 | 15 to 42 | 882 s |
| Shut, axes | 38 | 24 | 154 (144 to 165) | 57 to 99 | 7 to 39 | 662 s |

- **The open gate gave the number it had then again,** 116, though the rule has it from other battles. So the other three can stand beside it.
- **By the rule** an even attack at an open gate wins 18 in 100, with a ram 5 and with axes 1. For an even chance the attackers need to be worth a third more than the defenders with a ram, and half as much again with axes.
- **Sappers are no better than axes for the computer,** and take longest. Whether they are for a player who digs where nobody stands, these battles cannot say. In a settled battle the roof is a poor choice, so stewards always build a ram.
- **How many of the beaten are killed** did not differ from an open gate, so that number is the same.
- **Weaker gates,** measured the same day after the battle AI had changed, 60 battles for each engine and strength with the attackers worth 90 to 190 in 100. In each cell the battles won and what "holds" would be, good to about 10 either way. The two weaker gates before the ram and the roof went to a unit with men enough, 600 after it.

| Strength | Ram | Sappers | Axes |
|---|---|---|---|
| 300 | 31, 137 | 33, 135 | 30, 141 |
| 450 | 34, 133 | 26, 149 | 25, 151 |
| 600 | 34, 133 | 26, 149 | 24, 153 |
| Open | 43, 115 | | |

- **Once more on the battle AI as it ships,** the same 60 battles at 600: ram 35 won and 131, sappers 27 and 147, axes 26 and 149, open 41 and 119. All are within the error of the numbers in the rules, so those stay. What the winners pay is within 10 in a hundred of the table above.

- **So the gate stays at 600.** The ram does as well at any strength: it takes 600 in a minute, and what it costs is the way there and one narrow way in. At 300 axes do as well as the ram, and the season before the city would be for nothing. The numbers in `rules.ts` came out the same again within their error, and stay.
- **To check again,** after any change to the battle AI: `npx tsx tests/campaign/settling/sieges.ts <folder> 60 3 300,450,600`, an hour or more. Without the strengths it measures the gate the campaign has.

### Chases

The player's main army attacks the scouting party again and again, with nobody else about.

| Player | Where it runs | It ends |
|---|---|---|
| Aquilar | Shasta, Lassen and Deschutes regions | in Deschutes, turn 3 |
| Tallas | Payette, Ochoco and Deschutes regions | in Hood, turn 3 |
| Almadena | Ventura, Tejon, Fresno, Mariposa, Yuba, Lassen twice, and Deschutes regions | in Deschutes, turn 6 |
| Morivik | Multnomah, Willamette twice, Josephine and Humboldt regions | in Humboldt, turn 6 |

It gets away 8 to 10 hexes each time until it is caught in its own land. In 146 places all over the map, an army of 35 caught there went to a capital 23 times and ran 123 times, twice for less than 8 hexes.

### Time

An end of turn took 53 to 59 ms on average and at most 373 ms in the 96 campaigns with war aims, with five running at once. Most of it is looking for ways on the map. The aim is under 500.

With foundries, forges and two loads a turn (#359, Dec 26) it takes 54 ms on average against 38 before, over 160 turns of four campaigns with an idle player, and at most 172 against 172. More factions look for a seller each turn. The looking stops as soon as a way costs more than the best so far.
