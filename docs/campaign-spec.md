# Campaign spec

Owned by the Campaign agent. Every rule of the campaign in plain words. A rule changes here first, then in the tests (`tests/campaign/`), then in the code (`src/campaign/`).

The state, the orders and the engine's surface are the contract in `src/shared/campaign.ts`. The rules draw nothing: the map and the panels read the state and change it only by orders.

**What is built so far: spiral 0.** A new game, marching, seasons, the fog of war, meeting an enemy, and a battle's result. There is no economy, supply, recruiting, taking of towns or regions, and the other three factions stand still. A faction that has lost its army cannot raise another yet, and the campaign has no end.

## What holds for every rule

- **It repeats exactly.** The same seed and the same orders give the same campaign on every browser. The engine keeps nothing between calls, so a loaded save plays on as if the player had never left.
- **Whole numbers.** The state is plain JSON with whole numbers only. What an army has left of its march is kept in hundredths of a point.
- **Fixed order.** Factions go Aquilar, Talassa, Almadena, Morivik. Armies go by id, smallest first.
- **Random numbers** come from the campaign's own generator, whose state is the `rng` field. For now only the seed of a battle uses it.
- **The fingerprint** (`hash`) sorts the keys of the state first, so it does not matter in what order a save lists them.
- **An order is obeyed or refused.** A refusal changes nothing and says why in a sentence the player can read.
- **Nothing gives a hidden army away.** See "The fog of war".
- **Old saves.** After a rebalance a save can hold units with more men than their type allows now. The battle cuts them to fit, so the campaign does the same whenever it reads a state (#265). A battle that was waiting in the save can then be fought and settled.

## A new campaign

- Turn 1 is the spring of year 1. A turn is one season (Eric, Dec 22).
- Every region belongs to the faction in `data/hex/regions-10mi.json`. Every town belongs to the faction that has its region.
- Each faction has one army at full strength in its own capital, with a full march allowance.
- Whoever plays Aquilar picks an heir. The other three may not. Choices that are not allowed throw an error, because the contract gives a new game no other way to refuse.
- **Units.** Aquilar starts with the River Republic list and Morivik with the Highland Clans list, both from `ARMIES` in `src/data/units.ts`.
- **Stand-ins until #256.** Talassa borrows the Republic's list and Almadena the Clans'. This is one table, `START_LIST` in `src/campaign/rules.ts`. That way round, only one pair of neighbours (Aquilar and Talassa) fights with the same units.
- **Names.** The leading unit is called "General" in every army. The leaders in Notion are drafts Eric has not approved.

## Marching

What a step costs comes from `src/shared/march.ts` and the movement file, the same rules the map uses today: ground, roads, rivers, seasons, faction traits, passes closed in winter. The allowance is 24 points a turn.

- **As far as it goes.** An army takes the cheapest way to where it is sent and walks until the next step costs more than it has left.
- **A step dearer than a whole turn** can be taken only by a rested army and uses the whole turn. No step on today's map is that dear: the worst costs 6.1 points, in winter.
- **Rounding.** What a march costs is rounded up to a hundredth of a point, once for each order. Marching in pieces therefore never gains anything, and costs at most a hundredth more for each extra order. Saving never changes what is left.
- **Enemies in the way.** An army goes round the enemy armies it knows of and was not sent against. If there is no way round, it marches at the first one on its way, and that is where the plan ends. An enemy's hex can be marched into but not through, and `reach` shows it that way. An enemy far too big to attack is only ever gone round: see "Uneven armies".
- **Two friendly armies** may stand in one hex or pass through each other. They stay two armies. Joining armies comes with spiral 1.
- **Only your own armies** take orders, and only for them do `reach` and `plan` answer.

### A far goal

An army sent farther than one turn keeps its goal. It walks on **at the start of the new turn**, as part of the end-turn order, after the season has changed and it has been rested. So:

- It walks by the new season's costs, and picks its way again each time, as the map does today. A pass that has closed can send it a long way round.
- It has then used most of the new turn's allowance before the player gives any order.
- `halt` drops the goal. A new march replaces it.
- When snow leaves no way at all, the army waits where it is, keeps its goal and says so. It goes on when a way opens. (The map today forgets the goal.)
- An army sent off with too little left for its next step stays where it is and starts next turn.

## The fog of war

Eric, Dec 23: "Enemy armies shouldn't have their full count revealed up front. The fog of war is real." `sight` says what the player sees of every army. An army that is not in it is hidden, and no screen may show or hint at it.

| Where another faction's army stands | What the player sees |
|---|---|
| Within 3 hexes of one of his armies | `full`: its units and men |
| Within 12 hexes of one of his armies | `rough`: the banner, whose it is, its name, a size in words |
| In his land or within 4 hexes of it | `rough` |
| Anywhere else | nothing |

- **Distances** are straight lines in hexes of 10 miles, whatever the ground. His land is every region he owns now.
- **His own armies** are always `full`. So are the two armies of a waiting battle.
- **The size** is in words with no number: "a handful of men" (under 25), "a few dozen men" (under 100), "one or two hundred men" (under 250), "a few hundred men" (under 500), "several hundred men" (under 900), "about a thousand men" (under 1,500), "well over a thousand men" (under 3,000), "thousands of men".
- **Why 12 hexes.** An army crosses 22 hexes in a summer turn on middling ground, and 31 at best. Of all the hexes an army could attack from in one turn, 12 hexes cover 58% in summer, 75% in spring and 89% in winter. So most attackers are seen a turn ahead, and a fast one down a road can still surprise him. Covering a whole summer's march would take about 25 hexes and leave little fog.
- **Why 4 hexes round his land.** The nearest any capital comes to another faction's land is 8 hexes (Aquilar's, from Talassa). So nobody sees another faction's army on the first turn.
- **Only the player lives in the fog.** The other factions know where everybody is until Phase 5.

### Marching through the fog

- **A hex with a hidden army in it is offered like any other.** `reach`, `plan` and the order do not change because of it.
- **An army looks about it in every hex on its way.** When one comes into sight that the player could not see when he gave the order, and it stands within 6 hexes of the way still ahead, his army halts there. It keeps what it has left of its march, drops its goal and says so. He can send it on in the same turn, and then he knows. So he never attacks an army he had not seen.
- One that comes into sight farther from the way is reported and does not halt anybody.
- An army he already knew of does not halt anybody. He goes round it, or at it.
- **While the turn ends** the same holds for armies walking on to a far goal. An army that marched into sight before his own walked on halts it before its first step. After a battle in the middle of that, whatever came into sight before the battle counts as known.

### What he is told

- Another faction's march is cut to the part he saw, with his armies where they stood. A march that leaves and comes back into sight is told in parts. It never says where the army is going.
- `spotted` is told once in an order for each army that comes into sight, also after a battle or a flight has moved his own army.
- Winter's losses are told only of armies in sight, with a number only at `full`.
- After a battle he knows the losses of both sides.
- Asked about an army he cannot see, the engine answers as if there were none: "That army is no more."
- An army in sight that flees from one he cannot see is told as a march, no more.
- Two other factions' armies do not fight each other yet. One stops in the hex before the other. A battle nobody can see would hold up the player's orders and give both away. This ends when battles can be settled without the player.

## Uneven armies

Eric, Dec 23: "Small means the difference between the two armies. If the attacking army is much bigger than the defending, the defending army flees. If the attacking army is much smaller, then battle is not possible."

**Far bigger is 3 times the men or more.** The men counted are those who would fight: the attacker's army, and the largest army in the hex. Other armies standing with either of them do not count, because they take no part in a battle either.

- **The attacker is far bigger:** no battle. The defender slips away.
- **The attacker is far smaller:** he cannot attack. `canAttack` says why. `reach` and `plan` leave the hex out, and a march at an enemy in sight is refused. The refusal gives numbers only at `full`. At `rough` it says that the army is far too small for a host that size, which does tell him it is three to one or worse.
- **Anything between:** a battle. Two armies of 35 may fight each other.
- It holds for every faction and on either side.
- **A far goal that such an enemy bars** ends there: the army stops where it stands and drops its goal, with a `spotted` event. Snow only delays a goal, an enemy ends it. A hidden one halts the march when it comes into sight, like any other.

### Slipping away

- **How far:** 8 to 10 hexes from where it was caught (Eric, Dec 23), in a straight line, by at most 10 steps it could march in this season. It costs no march.
- **Where:** not beside another enemy if it can help it, then in its own land or as near to it as it can get, then as far from every enemy as it can. Of equals the lowest hex name, so it is always the same one. It never ends in a hex with another army in it, of its own faction either.
- **Too little free ground:** as far as it can go. With no other way out it slips past the attacker. Only when that is shut too does it stay. Then nobody fights and the attacker halts in the hex before it. On the real map 2 of 146 armies caught in places all over it got less than 8 hexes, and all of them got away.
- **It is never destroyed** by being caught, and loses no men.
- **It drops its goal and keeps what it has left of its march.** If it lost its march, an enemy who caught the player's army at the end of every turn would never let him move it.
- **The attacker takes the hex,** pays for his march as for any other and keeps the rest of it, and his goal if he only wanted to get past.
- **Caught again in the same turn** it slips away again. This ends because every step costs the attacker some of his march.
- **Several armies in the hex:** if the largest is far smaller than the attacker, all slip away, by id, each to its own hex. If it is not, it fights, and the others are looked at after the battle.
- **Beside a third enemy:** nothing happens until somebody marches. The player's army picks its way by the enemies he can see. A hidden one changes its way only by standing on it.

## End of turn

In this order:

1. The next season begins.
2. If it is winter, every army standing on a closed pass loses 15% of each unit, rounded to the nearest man (`snowLoss` in the movement file; Eric, Dec 22). This happens once a winter, to every faction, and the army may then march out.
3. Every army gets a full allowance back. Nothing is carried over.
4. Armies with a goal walk on, by id. If one meets an enemy, the walking stops there.

**Battles met while walking on.** The turn has already changed, and the battle has to be settled first. Then the armies that were still waiting go on, as part of the `battle` order. The engine knows them by their goal and their full allowance, because an army that has marched never has a full one. Nothing extra is stored, so a save made before the battle loses nothing. If a second army meets an enemy, there is a second battle, and so on. Each army attacks at most once a turn.

## Meeting an enemy

Every army of another faction is an enemy until there are treaties.

- Marching into an enemy's hex ends the march in the hex before it. The attacker waits there and the enemy stays where he is, so two enemies never share a hex, not even while a battle waits.
- Attacking uses up the rest of the attacker's march for this turn and drops his goal, however the battle ends.
- With several enemy armies in one hex, the one with the most men fights, the oldest of equals. The others take no part.
- Until the battle is settled no other order is accepted, end of turn included.

## The two armies in battle

`battleArmies` gives the attacker as side 0, in the south and facing north, and the defender as side 1. Units come in the order the army lists them, each with the men it has left, and the outcomes of the `battle` order must come back in the same order.

- **Where they stand** follows the shape of `ARMIES`, for any number of units: skirmishers ahead and spread to screen the line, foot in one or more lines, horse on the wings (right first), archers behind, the general at the back. More than two units of horse on a wing wait in rows behind the archers. A very deep army closes up its rows so that everybody is on the field.
- **A worn unit** gets only the width its men take up, by the Sim's own rule for how many stand in front (`startFiles`), so a worn army keeps the same gaps in a shorter line (#265).
- **The generals** are called "Aquilar General" and "Morivik General" in the battle, after their armies, so the log tells them apart. A general with a name of his own keeps it.
- **A dead general is not replaced** (Eric, Dec 5). The army goes on without one, and `captain` is then empty.
- **The general is dead when his unit has no men left.** The contract does not say whether the man himself fell.

## The result of a battle

- Every unit's `left`, `killed` and `fled` must add up to the men it brought. Otherwise the result is refused and the battle still waits.
- **Men still running when the battle is decided** have fled if they are on the beaten side. On the winning side they are back in the ranks and count as left. After a draw everybody still running has fled. Render counts them (`src/render/campaign/outcome.ts`) on the tick the battle is decided.
- The killed are gone. **Half of the men who fled come back**, rounded down for each unit, on both sides. The other half are lost for good.
- A unit with no men is gone. An army with no units is gone.
- **The attacker wins:** a beaten defender falls back one hex and the attacker takes the ground. The defender goes straight away from the attacker if he can, else to one of the two hexes beside that one, else to one beside the attacker, and of two equals to the one cheaper to enter. It must be a step he could march, with no enemy on it. With nowhere to go, his army scatters and is lost. He loses his goal and keeps what he had left of his march. A player beaten while the turn ends can therefore march a full turn away before he can be caught again. An army that loses as the attacker has no march left and can be attacked once more first.
- **A beaten defender who is now far smaller than the winner** slips away at once instead (see "Uneven armies").
- **If another enemy army still holds the hex,** the winner stays outside it, unless he is far bigger than the largest there. Then they all slip away.
- **The defender wins:** the attacker is still in the hex he came from and stays there.
- **A draw** moves nobody.
- **No battle starts again by itself.** The attacker has no march left and no goal, so another attack needs another order in another turn.
- `won` and `lost` count the player's battles. A draw counts as neither.
- Taking a capital's or a town's hex does not take the place yet. That is spiral 1.

## Numbers that are first guesses

All in `src/campaign/rules.ts`.

| What | Value | Why |
|---|---|---|
| Men who fled and come back | 50% | Nothing to measure it by yet. At 100% a rout costs little, at 0% every defeat ends an army |
| How far a beaten defender falls back | 1 hex | The least that parts the armies. He keeps his march, so he can get away |
| Far bigger | 3 to 1 in men | The Lead's guess. See the runs below |
| Where an army is seen in full, and roughly | 3 and 12 hexes | See "The fog of war" |
| Round his land | 4 hexes | The same |
| What halts a march | 6 hexes from the way ahead | Half of 12 |
| The words for a size | 8 steps | So that a full starting army is "several hundred men" |
| Widest line of foot, horse on each wing | 340 m, 2 units | So that the horse fits inside the field |

The gaps between units and rows are read off the armies Eric has already played. The march's numbers, the 15% in the snow among them, belong to the Data Pipeline's movement file.

### What 3 to 1 does

Seeded runs on the real map, Dec 23: 24 campaigns of up to 24 turns, half with the player's army hunting the nearest enemy and half with all three others hunting his. The battles were fought by the Sim with the AI on both sides. Nobody can recruit yet. Few of the battles are different from each other, because the factions share two army lists.

| | Player hunts | Player is hunted |
|---|---|---|
| Battles | 24, two in each campaign | 28 |
| Won by the attacker | 16 | 22 |
| Beaten defender fell back one hex | 8 | 7 |
| Beaten defender slipped away at once | 8 | 15 |
| Attacks that ended in flight, no battle | 56 | 208 |
| Turns in which the player could not attack | 80 | not asked |

- Two full armies leave each other at about 2 to 1: 313 against 164, 356 against 161, 246 against 136. So there is usually one more battle, and after it the loser is under a third.
- From then on nearly every attack is impossible or ends in flight, until somebody can recruit. No campaign ended with every enemy army destroyed.
- An attack was impossible, or ended in flight, in 136 of 160 tries when the player hunted and in 208 of 236 when he was hunted. Nearly all of those came after the loser's second defeat.
- **Another ratio.** At 2 to 1, half of these opening battles would have ended the war at once. At 4 to 1 almost nothing would have changed, because after a second defeat the loser was at a fifth or less.
