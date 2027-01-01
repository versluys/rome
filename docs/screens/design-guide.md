# Sierra design guide

**Eric, Dec 22, 2026: every page is skinned to this.** Source: "Icon and look" and the title screen notes in his locked Notion page, [Rebrand Brief: Sierra](https://app.notion.com/p/43ecd6d3550381e38c9fcef3922b7ef0). Agents cannot open Notion, so this is a copy. If the two disagree, the Notion page wins: the Lead reads it again before a spiral that skins pages and updates this file.

## Name

- Title: **Sierra**. Subtitle: **Land of Fire and Gold**. The title screen always shows both.
- Browser tabs and headings can say Sierra alone.

## Colors

| Name | Value | Use |
|---|---|---|
| Coin field | `#1A120C` | the coin's ground |
| Dusk | `#594D78` | |
| Ember | `#EE6A2C` | fire |
| Struck gold | `#E0A93A` | |
| Last light | `#FFD373` | |
| Icon ground | `#22304A` | behind the app icon |

The brief gives the colors for the icon and look. It does not say which color a button, a panel, body text or a warning takes. Those are choices for the options Eric picks from. Faction colors stay as he chose them on Dec 12 (`ROADMAP.md`).

## Type

Cinzel for the title, Alegreya Sans for text.

## The Four Fires

The icon: a gold coin with a saw-toothed ridge and four lit flames, one for each people.

- At 64 pixels and below, use the small version: no beads, three teeth.
- Never use the coin as a faction emblem. Morivik's banner is gold and Almadena's emblem is the sun.
- On the title screen three fires burn and Gabriel's is cold. After the player wins a campaign, all four burn. This is a default Eric can change.

## Not in the guide yet

- Buttons, panels, tables, spacing and states such as disabled or warning. Interface and Art propose them in this look, Eric picks, and the choice is written here so every later page matches.
- The icon files. They are in `sierra-brand-kit.zip`, which Eric has.
- The look of the title screen on Eric's design board is a direction, not final art.

## Proposed by the Interface agent, not decided (#251)

The guide above is silent on these, so the first screens at `/play` make plain choices. They wait for Eric: until he picks, nothing here is a rule. The pictures are the `.jpg` files in this folder.

**Colors.** Only the five colors above, and mixes of them. No new hue.

| Used for | Color | Made of |
|---|---|---|
| Page | `#1A120C` | coin field |
| Panel, question box | `#2C232A`, with a thin dusk line around it | dusk 28% over coin field |
| Picked or under the pointer | `#362D3D` | dusk 45% over coin field |
| Body text | `#FFF5E0` | last light 22% over white |
| Second lines, disabled buttons | `#C5BABC` | dusk 35% over body text |
| Title, headings, button outlines | `#E0A93A` | struck gold |
| Focus ring, good news | `#FFD373` | last light |
| Warning, delete, refuse | `#EE6A2C` | ember |

Every text is at least 4.5 to 1 against what is behind it, and a test checks it. Ember is too weak on the picked color (4.2 to 1), so it is not used there.

**Buttons.** One gold button on each page, or in each row of a list, for the most likely choice. All others are an outline. What deletes or refuses is an ember outline that fills when pointed at. A disabled button has a dashed outline and the reason beside it in words. Every button is at least 46 pixels high at both sizes.

**Type.** Cinzel for the title, page headings and faction names. It draws small letters as small capitals, so anything a person typed (save names, player names, emails) is in Alegreya Sans, where the letters stay as typed. Text is 17 pixels on desktop and 16 on the phone, never under 15.

**Faction colors.** A small upright bar in the faction's two colors beside its name. No emblem until Art has them.

**Layout.** A way back at the top left of every page, saying where it leads. On the title, the name is on the left and the choices on the right.

**Icon and fires.** Not shown yet: the files are not in the repo.

Questions for Eric:

1. Is the page dark brown (coin field, as now), or the blue-grey of the icon ground?
2. Should warnings be ember, or is fire kept for the story and the coin?
3. Does the title want a picture behind it, and is that the ridge from his design board?

## Proposed for the panels over the map (#306)

Plain on purpose, until the last spiral. The pictures are `city-*.jpg` and `realm-*.jpg`.

- **The bar at the top stays in sight** while the page scrolls: the way back, the name, and coin and grain with what the next turn adds or takes. Pressing coin and grain leads to the realm, as on the map.
- **Two columns at both sizes.** What a player decides every turn is on the left at the top: what a city can train, and which cities can train now.
- **Bright and quiet.** A free training slot is in last light when there are coin and men for a unit, and in the quiet color when there are not.
- **Ember** answers an order that was refused, in the top bar, and warns of hunger. A button that is off has its reason in the quiet color under the unit's name, so a poor turn does not turn the page red. A reason that several units share stands once, under the table.

## Proposed for the tin road in the panels (#257)

No new colors, and only the parts the panels already have.

- **Stores of a city** are a table under the units it can train, so that a unit that lacks bronze and the next load of tin are in sight together.
- **Bronze** is a column of its own beside coin, only in cities whose list has a unit that needs it. The other units leave it empty.
- **To buy or to sell is a box to tick**, the same as in the settings. A tick means that it goes on.
- **A road that is cut** is in the quiet color while another one is open, and in ember when none is left.
- **Trade is left out** for a faction that needs no bronze and that no road leads to. One that only sells has no price list and no box for buying.

## Proposed for the window with all armies (#341)

The pictures are `armies-*.jpg`. No new colors: the banners and badges are in the faction's own.

- **The totals are the way around.** Each one in the top bar goes to its part of the window, and stays in sight.
- **Generals come first**, each with a gold star, where he is and the men with him. A press shows him on the map. An army under a captain has the eagle of the battle log.
- **Gold is a whole bar, ember a hurt one.** The hatched end is who is missing. The words Hurt and Mauled mean the same as on the unit cards of the map.
- **An empty capital stands first among the garrisons**, in the warning color. Empty towns share one line of names, because most towns are empty.
- **With three armies or fewer** the garrisons lie under them over the whole width. With more they have a column of their own on a desktop.

## Proposed for the buildings of a city (#352)

The pictures are `city-*.jpg` and `realm-*.jpg`. No new colors but the cold stone, `#737C95`, for a building that does not stand.

- **One picture for each building**, drawn for this game in `src/screens/building-icons.ts`: shield and spears, butt and arrow, horse, stall, sheaf, hull on the stocks. Struck gold when it stands, cold stone when it does not, burning while it goes up.
- **Round marks are levels.** Full stands, hollow can still be built, ember is going up. A building that can go no higher has no hollow mark.
- **A row of stones is the room**, one for each level that fits.
- **Training stays first.** On a wide desktop buildings have a column of their own beside the table. Elsewhere they are six tiles beside it, and the one he taps opens under them.
- **Whom the place cannot train for want of a building** stands under the table, with that building's picture. A press goes to it.
- **What goes up stands on top**, with a piece of its bar for each turn.
- **In the realm** six cities that could build stand by name, the largest first. In the list a hammer marks all of them. When there is none, nothing is said.

## Proposed for how a city grows (#352)

The pictures are `growth-*.jpg`. No new colors but `#8089A3`, a lighter cold stone for lines.

- **The city is drawn**, in `src/screens/skyline.ts`. Every size adds its own parts and keeps the old ones. What stands is struck gold, what the next size adds is a drawing in cold stone that gets clearer with every good turn, and while it grows those parts burn.
- **A flame is a good turn.** When this turn would end the count the flames smoke, and a sentence says so.
- **Three signs** for what it needs: a crowd, a loaf, a branch of olive. Gold when it goes well. What is wrong stands first, hatched, with the engine's sentence. Beside too few men is the way to the taxes.
- **On a wide desktop** it is a band over the columns. On a phone it is one row among the buildings, with the city, the flames and the signs, and a press leads to the whole of it under them.
- **While it grows** it stands over the buildings, with the turns left and Stop, where a building going up stands.
- **In the realm** those that can grow and those that can build share six names: up to three that can grow come first, with houses, then the others with a hammer.

## Proposed for metal, arms and the supply chain (#359)

The pictures are `arsenal-*.jpg` and `arming-phone.jpg`. `arsenal-whole-*`, `arsenal-waiting-*` and `arsenal-dead-*` show chains written by hand; the others are from the engine. The window is called "Arsenal of Aquilar", or of whoever plays. Two other names were thought of: "The Sinews of War" and "From Ore to Arms".

- **Metal is a river.** It comes out of the rock on the left and runs to the men on the right. The width is the amount a turn, on one scale for all of them, so that a thin river is a small one.
- **Each metal has its color:** copper `#E2622B`, tin `#A9A3BC`, iron `#6F7DA6`. Bronze, arms and armor are gold. These colors are for metal only.
- **A dry bed is a gap or an unused way.** Its banks are cold stone, and ember where the gap is. Light blocks on a dry bed are caravans on the road.
- **A numbered seal** in ember stands where the chain is broken. The same number stands in the list of gaps, the worst first, with the engine's sentence, what would mend it, and one button to the place.
- **Foundries and forges burn** when they work, are dull gold when they stand still, and cold stone when there are none.
- **A press on a part of the picture** opens it: its gap, its stores, and each mine or smithy. On a phone that lies over the half of the picture away from it.
- **A whole chain** has no seals, a brighter range behind it, and its yield in large numbers. It says what it gives and not only that nothing is missing.
- **No gap is not yet whole.** While he only has to wait, a gold ring holds the turns left. Otherwise it says what is still missing. Praise is for a chain that makes both arms and armor.
- **A smithy whose city is full** is whole gold and says Full. Ember and hatching are for one that lacks something.
- **On a phone the worst gap stands in words** in the picture, with its seal. A press tells what mends it.
- **A price that is only for some says so:** "Arms for 2 of 14". Those who get them stand first, and afterwards their names are told.
- **A sword is arms, a breastplate is armor**, in last light on the row of a unit. With a number when only some units of a kind have them.
- **Plain training stays one tap.** Arms and armor are two switches over the table and stay as they are from city to city.
- **Buildings are eight tiles** on a phone, four in a row, with the name under the picture.

## Proposed for the elites (#359)

The pictures are `elite-*.jpg`, all from the engine. `elite-horse-archers-phone.jpg` was taken with `HORSE_ARCHERS` on; in the game nothing shows them yet.

- **The elite has a card of its own,** first in a capital and apart from the table: the men themselves before a fire, their name in capitals with the wreath, one sentence on what they are and one on what beats them, their saying in italics, and the price in a line.
- **The picture is the figure of the battle,** posed and lit for the card, on an empty background: `src/screens/elites/*.webp`, 520 by 520, below 40 KB each. When Art changes a figure, its picture is taken anew.
- **The card folds.** It is whole when they can be trained, and small when something is missing. His own press decides from then on, in every city.
- **What is missing is one line and one press:** the engine's sentence in ember, which leads to the forge, the arsenal, his generals, the men, the coin or the training. In a town one line leads to the capital of the region.
- **The wreath means elite.** Struck in last light where there is one, in cold stone `#737C95` for room that is empty. It stands where the sword and the breastplate stand, and before them.
- **Beside each general** stands the elite he leads, or "Room for an elite". One that no general leads is told in ember.
- **An elite that waits in a city** has a strip over the men inside, and one button: to the general at the gate, or to the list of his generals.
- **A refusal stands where he pressed,** under that button, and not in the bar.
- **The chain has an end:** a small picture of the elite in the corner of the rivers, and "What it is for" below, with how much of each metal lies in store.

## Proposed for the letters of the heirs (#420)

The pictures are `letters-*.jpg`, made with campaign data written by hand. No new colors. The words are a draft for Eric, all in `src/screens/letter-words.ts`.

- **They stand on the card of the one who writes,** in the Treaties window. The newest letter is open, and one button shows the earlier ones.
- **A letter is a dark page** with the lead color of its writer at the edge. A quiet line over it gives the season and what it is about.
- **Every tone looks the same.** How they feel is in the words, and in one sentence such as "She writes coldly." No color, bar, number or tooltip tells of it (Eric, Dec 28).
- **Who has stopped writing** sends something without words, told in italics.
- **The talk after a battle stands first,** in a gold frame, with the promise in plain words over the buttons.
- **A promise says what it takes.** The button is off until it can be kept, with the engine's reason over it. Afterwards it says Kept or Broken.
- **There is room for a face** of 72 pixels beside the newest letter: `face` in `TreatiesInput`. Nothing fills it yet.

## The look: firelight (Eric, Dec 25, #327)

Eric picked C out of three looks. The screens are slabs of dusk-blue stone with a fire burning below them. The colors, the stone, the slab and the states of a button are in `src/ui/fire.css`, which the screens and the campaign map both read. What only the screens have is in `src/screens/firelight.css`. The pictures are in `docs/screens/looks/`.

- **Heat is the state.** What can be pressed is warm at its foot, what is picked burns, and what is off is cold.
- **Fire means "go"**, so whatever warns or deletes carries diagonal hatching as well.
- **Gold is for what matters.** The stone is blue so that it stands out.
- **Every button and field is at least 44 pixels**, and text has a contrast of at least 4.5 to 1.
- **The campaign map has it too (#397):** the bars, the news, the panels of an army, a fleet, a city and a hex, the siege and settle cards, the card of a waiting sea battle (#379), and the sea battle's strip and report. What each one has of its own stands with it in `src/render/campaign/`, on `#mapRoot.play`, so the plain map page stays as it was.
- **There is one tooltip in the campaign**, on the screens and on the map: a small slab with the same stone and the same ember edge. In a battle it keeps the look it has there.
- **A mark on the map is not a panel.** Flags, names, tags of armies, borders and ways keep their own look and the faction's colors.
- **Over the map no slab blurs and no shadow moves.** The slab is opaque, so that it reads over snow, sea and desert alike. A panel cannot scroll itself, because its shadow would be cut off: a part inside it does.
- **Not yet in this look:** the battle.
