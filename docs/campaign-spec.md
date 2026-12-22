# Campaign spec

Owned by the Campaign agent. Every rule of the campaign in plain words. A rule changes here first, then in the tests (`tests/campaign/`), then in the code (`src/campaign/`).

The state, the orders and the engine's surface are the contract in `src/shared/campaign.ts`. The rules draw nothing: the map and the panels read the state and change it only by orders.

**What is built so far: spiral 0.** A new game, marching, seasons, meeting an enemy, and a battle's result. There is no economy, supply, recruiting, taking of towns or regions, and the other three factions stand still. A faction that has lost its army cannot raise another yet, and the campaign has no end.

## What holds for every rule

- **It repeats exactly.** The same seed and the same orders give the same campaign on every browser. The engine keeps nothing between calls, so a loaded save plays on as if the player had never left.
- **Whole numbers.** The state is plain JSON with whole numbers only. What an army has left of its march is kept in hundredths of a point.
- **Fixed order.** Factions go Aquilar, Talassa, Almadena, Morivik. Armies go by id, smallest first.
- **Random numbers** come from the campaign's own generator, whose state is the `rng` field. For now only the seed of a battle uses it.
- **The fingerprint** (`hash`) sorts the keys of the state first, so it does not matter in what order a save lists them.
- **An order is obeyed or refused.** A refusal changes nothing and says why in a sentence the player can read.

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
- **Enemies in the way.** An army goes round enemy armies it was not sent against. If there is no way round, it marches at the first one on its way, and that is where the plan ends. An enemy's hex can be marched into but not through, and `reach` shows it that way.
- **Two friendly armies** may stand in one hex or pass through each other. They stay two armies. Joining armies comes with spiral 1.
- **Only your own armies** take orders.

### A far goal

An army sent farther than one turn keeps its goal. It walks on **at the start of the new turn**, as part of the end-turn order, after the season has changed and it has been rested. So:

- It walks by the new season's costs, and picks its way again each time, as the map does today. A pass that has closed can send it a long way round.
- It has then used most of the new turn's allowance before the player gives any order.
- `halt` drops the goal. A new march replaces it.
- When snow leaves no way at all, the army waits where it is, keeps its goal and says so. It goes on when a way opens. (The map today forgets the goal.)
- An army sent off with too little left for its next step stays where it is and starts next turn.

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
- **A dead general is not replaced** (Eric, Dec 5). The army goes on without one, and `captain` is then empty.
- **The general is dead when his unit has no men left.** The contract does not say whether the man himself fell.

## The result of a battle

- Every unit's `left`, `killed` and `fled` must add up to the men it brought. Otherwise the result is refused and the battle still waits.
- The killed are gone. **Half of the men who fled come back**, rounded down for each unit, on both sides. The other half are lost for good.
- A unit with no men is gone. An army with no units is gone.
- **The attacker wins:** a beaten defender falls back one hex and the attacker takes the ground. The defender goes straight away from the attacker if he can, else to one of the two hexes beside that one, else to one beside the attacker, and of two equals to the one cheaper to enter. It must be a step he could march, with no enemy on it. With nowhere to go, his army scatters and is lost. He loses his goal and what he had left of his march.
- **If another enemy army still holds the hex,** the winner stays outside it.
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
| How far a beaten defender falls back | 1 hex | The least that parts the armies. An army marches about 24 flat hexes in a summer, so the winner can always catch him next turn |
| Widest line of foot, horse on each wing | 340 m, 2 units | So that the horse fits inside the field |

The gaps between units and rows are read off the armies Eric has already played. The march's numbers, the 15% in the snow among them, belong to the Data Pipeline's movement file.
