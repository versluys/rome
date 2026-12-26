# Grand battle: one commander over three armies

A choice for Eric, issue #369.

**Picked by Eric on Dec 26: way A, point at the battlefield, without the map.** It is being built. For the first battle all generals are steady, so tempers are left out. The contract is in `src/shared/battle.ts` and goes before the proposal at the end of this page.

**The short version.** You command three generals, not 75 units. There are two ways to do it: point at things on the battlefield (way A), or draw a plan on a map (way B). I recommend way A. The questions for you are near the end.

**About the pictures.** The ground, the men and the fighting are the real game: 4,608 men against 5,271, on a field twice as wide as today's. I set the starting positions by hand. The standards, cards, arrows and maps are drawings on top. The minutes on the clock are the story's, not measured.

This is the same battle with today's controls. 75 flags, and a row of cards that runs off the screen:

![Today, desktop](grand-today-desktop.jpg)

## Way A: point at the battlefield (recommended)

Each army has one standard above it and one card with its general. Tap the army, then tap what the order is about. The target names the order, so there is no menu to read.

**At rest.** From high up, the unit flags go away and each unit is a strip of color. The bar under a standard shows who is winning that fight.

| Desktop | Phone |
|---|---|
| ![At rest, desktop](grand-field-rest-desktop.jpg) | ![At rest, phone](grand-field-rest-phone.jpg) |

**Giving an order.** Octavio is picked. Every target shows what a tap would mean. The order burns on the ground, and one line says when he gets there and how he will do it. The number on the phone picture counts the taps.

![An order, desktop](grand-field-order-desktop.jpg)
![An order, phone](grand-field-order-phone.jpg)

**An army in trouble.** The ground under it burns, its card is striped, and the general says what is wrong. His message carries the answers as buttons.

![Trouble, desktop](grand-field-trouble-desktop.jpg)
![Trouble, phone](grand-field-trouble-phone.jpg)

**Stepping in.** You are down with Marcelo's men and hold two of his horse units, ringed in gold. The other two armies stay in view.

| Desktop | Phone |
|---|---|
| ![Stepping in, desktop](grand-field-lead-desktop.jpg) | ![Stepping in, phone](grand-field-lead-phone.jpg) |

## Way B: draw the plan

You open a map of the real ground and draw an arrow from an army. Where the arrow ends says what it does: in open ground, on an enemy, or in his flank. Each arrow starts at once, on the first horn, or on the second horn. Then you close the map, watch, and sound the horn when the moment is right. The battle runs at a quarter of its speed while the map is open.

| Giving an order | At rest, waiting for the horn |
|---|---|
| ![Drawing an order, desktop](grand-plan-order-desktop.jpg) | ![At rest, desktop](grand-plan-rest-desktop.jpg) |
| ![Drawing an order, phone](grand-plan-order-phone.jpg) | ![At rest, phone](grand-plan-rest-phone.jpg) |

| An army in trouble | Stepping in |
|---|---|
| ![Trouble, desktop](grand-plan-trouble-desktop.jpg) | ![Stepping in, desktop](grand-plan-lead-desktop.jpg) |
| ![Trouble, phone](grand-plan-trouble-phone.jpg) | ![Stepping in, phone](grand-plan-lead-phone.jpg) |

## Which one, and why

| | A: point at the battlefield | B: draw the plan |
|---|---|---|
| An order costs | Two taps | One drawn arrow and one tap, after opening the map |
| You look at | The battle | A map, for much of the time |
| Trouble | Seen where it happens | Seen on the map, then you go and look |
| Best moment | Sending an army round a flank and watching it go | Sounding the horn, and everything moves |
| Weak spot | Two attacks at the same moment are hard to time | The plan is soon out of date, and drawing under a thumb is less exact |

**I recommend A.** You see the battle you came for, and it works better with a thumb. Both ways use the same six orders underneath. So the map and the horn can still be added to A later, for the plan before the battle.

## 1. What you decide, and what the general decides

You decide where each army goes and whom it fights. He decides which unit does it. Six orders are enough. "Stay in reserve" is not one of them, because an army that supports another is your reserve.

| Order | You tap the army, then | What the general does | Done when | When it goes wrong |
|---|---|---|---|---|
| **Take ground** | Open ground ahead | Marches in battle order, horse on both sides. Fights what stands in the way. | The line stands there and no enemy is close in front. Then he holds it. | Stopped on the way, he fights where he is and says so. |
| **Hold** | The same army again | Takes the best ground close by. Horse strikes what comes round the side, then returns. Nobody chases. | Never. He reports when he is in place. | Closes the gaps with his second line, then asks for help. |
| **Attack** | An enemy army | Javelins first, then foot. The second line replaces tired units. Horse goes for bowmen and open sides. | That army is broken. | Losing, he pulls tired units out and asks for help. |
| **Go round** | *Left* or *Right* beside an enemy army | Goes wide, out of bowshot, by the easiest climb. Then strikes the side. | He has struck the flank. After that it counts as Attack. | If the way is closed or he is met on the way, he turns to face it and says so. |
| **Support** | Another of your armies | Stands about 80 m behind it. Replaces its tired units. Goes in when it wavers. | Never. He reports when he goes in. | If the friend breaks, he holds where he stands and lets the runners through. |
| **Fall back** | Ground behind the army | Goes back in steps, one line facing the enemy while the other walks. Bowmen and horse cover. | The line stands at the new place. Then he holds it. | If the enemy is too close, he stands and fights, and says so. |

One rule keeps this fair: **a general never changes your order in silence.** He asks first. He falls back on his own only to save an army that is half lost, and then he says so.

## 2. How you see what is going on

Each general is always in one of three states, on his card and on his standard:

- **Quiet, cold colors:** waiting, marching, in place.
- **Fighting, warm:** winning, even or losing.
- **Trouble, striped and burning:** he asks for help, or his army is breaking.

He speaks only when something changes: he meets the enemy, he starts to win or lose, he needs help, his order is done, or it cannot be done. He says at most one thing every 15 seconds. Only trouble may break in, and the same cry waits a minute before it comes again.

The camera never moves by itself. Tap a message and you fly there. If the trouble is off the screen, an arrow at the edge points to it.

## 3. How you step in

- **One unit:** tap *Lead him*, then order any unit as you do today. It gets a gold ring and is in your hand.
- **The general** leads all the others and closes round the gap. He does not touch what you hold.
- **A new broad order** goes to the units he still leads. Yours stay yours.
- **Give back** returns them. He takes them from where they stand and goes on with his order.
- **The whole army:** pick all its units. He then only rides with his guard and rallies the men who run.
- **If you forget them** and the enemy comes close, he asks to have them back.

On the phone, 25 unit cards become five piles: Guard, Javelins, Foot, Bowmen, Horse.

## 4. How far the general is his own man

I would give each general one of three tempers. A temper changes *how* he carries out an order, never *which* order.

| | Careful | Steady | Bold |
|---|---|---|---|
| Charges | When his line is ready | At a normal distance | As soon as he can |
| Asks for help | Early | When he is losing | Late |
| Chases a beaten enemy | No | A little | Yes |

**What it adds.** You think about who gets which job. Marcelo is careful, so he gets the shelf. Octavio is bold, so he goes round the flank.

**What is unfair.** You can lose an army because he was bold and you did not know it. So his temper is always on his card, and the line under your order tells you what he will do *before* it matters: "He is bold: he charges at once."

**What is confusing.** The same order has two outcomes, and at first you cannot tell a temper from a fault. So I would make all generals steady in the first test battle and add tempers in the second.

## 5. Thumb and mouse

| | Phone, 844 x 390 | Desktop, 1440 x 900 |
|---|---|---|
| Give an order | Tap the army or its card, tap the target | Click the army or press 1, 2 or 3, then click the target |
| Answer a cry for help | One tap | One click |
| Take an order back | One tap, no question asked | One click |

No order takes more than two taps. On the phone, *Fall back* in a cry is an arrow without a word, because the space is small. Keys 1, 2 and 3 call up saved unit groups today, so in a grand battle they would change meaning.

## 6. Before the battle

| Way A | Way B |
|---|---|
| ![Before, desktop, way A](grand-field-before-desktop.jpg) | ![Before, desktop, way B](grand-plan-before-desktop.jpg) |
| ![Before, phone, way A](grand-field-before-phone.jpg) | ![Before, phone, way B](grand-plan-before-phone.jpg) |

1. The three armies already stand in line, and each has a sensible first order. You can begin at once.
2. Pick how they stand: side by side, one behind, strong left or strong right. One tap.
3. Drag an army if you want it elsewhere.
4. Give first orders with the same two taps as in battle. That is six taps for three armies.
5. Begin battle.

This should take well under a minute. Only a trial with you will show it.

## One battle in ten lines, played with way A

1. Before: I tap *One behind*. Marcelo holds the shelf on the left, Aurelio takes the ground ahead, Octavio supports Aurelio.
2. 0:00: *Begin battle*. All three step off, and I watch from above.
3. 1:48: "I have met Torvald. It is even," says Aurelio. I leave him alone.
4. 2:04: "I hold the shelf. Segomar is coming up," says Marcelo.
5. 2:10: Hakon comes on the right. I tap Octavio, then *Right* beside Hakon. A burning arrow bends round his flank.
6. 4:36: The shelf burns. "My left is turned. I cannot hold alone." Octavio is a minute from his goal, and I will not call him back.
7. I tap *Lead him* and I am down on the shelf, behind Marcelo's line.
8. 4:52: I take two units of his horse and send them into Segomar's side. The line breathes. I tap *Give back*.
9. 5:40: Octavio strikes. "I am in his flank." Hakon breaks, and Torvald's men see it.
10. 7:30: I tap Aurelio, then Segomar. He comes in from the right, and the shelf is ours.

## What only you can decide

1. **A or B?** Or A now, with B's map before the battle later?
2. **Six orders:** is one missing that you would reach for?
3. **Tempers:** in the first test battle, in the second, or never?
4. **Losing the unit flags from high up:** is a strip of color enough, or do you miss the unit signs?
5. **Faces:** the portraits here are the game's own figures, and all three look alike. Do you want real faces? That would be work for Art.

---

## For the Sim agent, Render and the Lead

You can stop reading here, Eric.

### The orders as data

| Name | Carries | Done when | Reported |
|---|---|---|---|
| `advance` | x, z | Most units of the line within 15 m of their posts, and no enemy within 75 m in front, for 5 s. Becomes `hold` there. | engaged, winning, losing, help, done, cannot |
| `hold` | x, z | Never | in place, engaged, winning, losing, help |
| `attack` | enemy army | That army is broken | engaged, winning, losing, help, done |
| `round` | enemy army, left or right as the player sees it | First unit strikes the side or rear. Becomes `attack`. | on the way, met, done, cannot |
| `support` | own army | Never | in place, goes in, help |
| `fallBack` | x, z | As `advance`. Becomes `hold` there. | done, cannot, help |

All distances and times here are first guesses to be tuned in the test battle.

- **Broken:** less than a quarter of the starting strength still stands and fights.
- **Losing:** the strength ratio of the army against the enemies it faces is below 0.8, for 10 s.
- **Help:** below 0.65, or a third of its units waver. A temper moves this limit.

### Proposal for `src/shared/battle.ts` (the Lead decides)

```ts
export type Temper = 'careful' | 'steady' | 'bold';
export type ArmyOrder =
  | { readonly kind: 'advance' | 'hold' | 'fallBack'; readonly x: number; readonly z: number }
  | { readonly kind: 'attack'; readonly foe: number }
  | { readonly kind: 'round'; readonly foe: number; readonly hand: 'left' | 'right' }
  | { readonly kind: 'support'; readonly friend: number };
export type ArmyState = 'waiting' | 'marching' | 'inPlace' | 'even' | 'winning' | 'losing' | 'help' | 'broken';

/** One of the armies on a side. ArmySpec gets `commands?`; without it a battle is as it is today. */
export interface CommandSpec { readonly general: string; readonly temper: Temper; readonly units: readonly number[]; readonly first?: ArmyOrder }

/** What the interface reads. It works out none of this itself. */
export interface CommandView {
  readonly general: string; readonly temper: Temper; readonly order: ArmyOrder; readonly state: ArmyState;
  readonly men: number; readonly start: number;
  readonly balance: number;       // 0 to 1, own share of the strength in this fight
  readonly eta: number | null;    // seconds until the order is carried out
  readonly inHand: number;        // units the player holds himself
  readonly helper: number | null; // the army the Sim would send, for the button in a cry
}
export interface ArmyReport { readonly side: Side; readonly army: number; readonly t: number; readonly kind: string; readonly other?: number }

// SimApi, each logged like the orders of today
orderArmy(side: Side, army: number, order: ArmyOrder): void;
previewArmy(side: Side, army: number, order: ArmyOrder): { eta: number | null; path: readonly [number, number][]; refused?: string };
takeUnits(us: Units): void;
giveBack(us: Units): void;
placeArmy(side: Side, army: number, x: number, z: number): void;  // before the battle
```

`previewArmy` changes nothing and is not logged. The arrow on the ground is drawn from it. *Take back* sends the order the army had before. The interface writes the generals' sentences from `kind`, so the Sim holds no text.

### What today's computer general already does (`src/sim/battle.ts`)

| Needed for | Can be used |
|---|---|
| Attack | The target choice in `aiThink`, with its spreading over targets, missile standoff and `formUp` |
| Horse, all orders | `cavThink`, `rideRound`, `cavRideClear` |
| Hold | `standing`, `setPosts`, `goodGround`, `gateToHold`, `passToHold`, `bankToHold` |
| Go round | `marchRound`, `groundPlan`, `byway` |
| Support, second line | The relief in `nextWave` and `wavePlan`, which works only at gates today |
| Take ground, first positions | `applyPreset` |
| Losing | `losingShoot`, as a pattern for the strength ratio |

**What stands in the way.** The computer general thinks for a *side*, not for an army:

- `S.ai`, `S.captain`, `S.capDead`, `rallyCd`, `S.stand` and `S.str` are kept once per side. They need to be kept per army.
- `aiThink` starts from each unit's home position and marches along one fixed direction. It needs posts and a direction that come from the order.
- It looks at all enemies of the other side. It needs the enemy in the order, and those close by.
- `endStand` counts the dead of the whole side and then loosens the nerve of every unit on it. It needs to look at one army.
- New work: falling back in steps, and relief in the open field.

The enemy's three generals can use the same six orders, with a simple commander above them who gives them.

### For Render

- The field in the pictures is 1,280 m wide. Today it is 640 m.
- Two kinds of haze hide the far army from the high camera. I thinned both for the pictures.
- The camera stops at 520 m from its target. The high view needs about 650 m.
- From high up, a colored strip on the ground for each unit replaces its flag. The flag comes back as the camera goes down.
