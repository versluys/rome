# Building chapter one: recommendations for the Lead

For #327. The story is in `lore/2026-12-28-chapter-one.md`. This page is advice from a session that is not the Lead.

**Decided by Eric, December 28, 2026:** the story draft is his version, and this work gets its own Phase 7. The five spirals, the start positions and the rules below are still suggestions. `ROADMAP.md` is not changed here, because the Lead owns it. Facts were read from `main` at 9a4197e on December 28, 2026.

## The short answer

**Do not build this in Phase 5, spiral 3.** Give it a phase of its own, Phase 7, "The civil war", run by the Lead of Phases 4 and 5. Finish it before Phase 5, spirals 5 and 6.

Why:

1. **It is five previews and not one.** Spiral 3 was planned as a choice of heir, an opening and start positions. The story now needs rival heirs on the map, a council, sibling politics and a sibling who changes sides. A spiral ends with one preview and two or three questions.
2. **It changes what balance is measured on.** Phase 5, spirals 5 (the long game) and 6 (balance) run many campaigns from the start positions. A divided Aquilar changes those positions. Done first, that work is done twice.
3. **The progress figure stays honest.** Four more spirals inside Phase 5 would drop it from 2 of 7 to 2 of 11 without anything getting worse.

**What stays in Phase 5, spiral 3:** the characters of the outside factions, so Tallas, Almadena and Morivik each want different things and fight in their own way. It can go on beside Phase 7.

## What the game does today

- **The heir is only a name.** `newGame` in `src/campaign/start.ts` checks it and stores it. Outside the save's summary and the screens that show the name, nothing reads it. The player gets all 14 regions of Aquilar, Gabriel among them.
- **One code means two things.** `FactionCode` says who owns something and also which people it belongs to: roster, ships, colors, city style, names. Three heirs own different things and are the same people.
- **There is no alliance.** #378 built war, peace and truce, with promises. Eric left "Alliance: they also go to war with your enemy" unticked there, and on December 28 allowed it for the heirs and their backers only.
- **A broken word is already remembered** for 12 turns, three years (#378). The grudge can start from that.
- **A campaign begins at peace** (`peace: true` in `src/screens/app.ts`).

## The first change: who owns it, and which people

A contract PR in `src/shared/`, alone, before anything else.

- Add `SideId`: the four faction codes, the three heir ids and `council`. It says who owns a region, army, fleet, treasury or relation.
- Keep `FactionCode` for the people: roster, look, ships and names. Add `peopleOf(side)`, which gives `valley` for the heirs and the council.
- Replace the fixed `FACTIONS` list with the sides of this campaign wherever the code goes through who is playing. Keep it where the code means peoples.
- **Old saves should stay valid,** because the four old codes are still sides. If so, `SAVE_FORMAT` need not go up. A test should prove it with a save made before the change.
- **Prove it changes nothing:** with four sides, the same seeds and orders give the same campaigns as before.

The cheaper way, heirs as armies of one faction with a tag, breaks down quickly. Treasury, taxes, war aims, relations and elimination are all kept by faction.

## The spirals

| Spiral | Builds | Eric checks | Agents |
|---|---|---|---|
| 0. A divided Aquilar | The contract change. Seven sides, start positions and wars for each heir, a council that holds Gabriel and sends nobody out, banners you can tell apart | Do the three starts feel different? Is it a fair fight on turn one? | Lead, Campaign, Render, Interface |
| 1. The siblings | Envoys between heirs, terms on the field, promises, grudges shown by behavior, alliances between two heirs | Did you see it coming when a sibling turned cold? | Campaign, Interface |
| 2. The council and Gabriel | Standing with the council, the vote, taking the city by force, Boran, the unpaid legion at Donner | Is talking your way in as good a game as storming it? | Campaign, Interface |
| 3. The hearth | The opening scenes, the letter, the walkout, the exile at the head of an outside faction | Does the first hour pull you in? Did the walkout feel earned? | Interface, Art, Campaign, Lore Keeper |
| 4. Holding the empire | What happens to conquered land, the cracks of ruling alone, the beaten exile, the end of the campaign | Did the father turn out to be right? | Campaign, Interface, QA |

**What waits for Eric.** Spirals 0 and 1 rest mostly on things he decided or agreed. Spirals 2 to 4 need answers to the questions at the end of the story draft. He has approved the draft, so story text can be written from its decided and agreed parts. The proposed parts wait for him.

**What helps from other phases.** Phase 5, spiral 2 (war at sea) should be live before the computer plays Cassor, because his strength is his fleet. The narrow pass (#410) is the battlefield of Sonora and Tioga only (Eric, Dec 31); Donner and Tejon are standard passes. The general's speech (Phase 6, spiral 5) can wait.

## Start positions

The division from the Notion drafts, checked against the map. A first guess, for Eric to change.

| Side | Regions | Goes out to | Ore |
|---|---|---|---|
| Tavian | Yuba, Shasta, Mariposa, Merced | Tallas, by Yuba and Shasta | Four large gold mines and a small one, Aquilar's only iron, one large copper |
| Livara | Tejon, Fresno, Joaquin, Robles | Almadena, by Tejon | None |
| Cassor | Moraga, Solano, Carmel, Mendocino, Humboldt | Morivik, by Humboldt and the sea | One small gold mine |
| Council | Gabriel | Nobody | One large gold mine, one large copper, one small of each |

Built in #419 as in this table, at `/?story` only. The rules and what was measured are in `docs/campaign-spec.md`, "A divided Aquilar".

What follows from it:

- **Each heir touches the backer's land,** so the starts in the story work on the real map.
- **Livara does not touch Gabriel.** She has to pass a brother or make a deal, which suits her.
- **Livara and Cassor have no iron or copper.** Her armor has to come from Almadena, as the story says. He needs a source, or his army fades.
- **Each heir needs a seat,** because elimination and winning are judged by the seat. Suggestion: Yuba, Tejon and Moraga until Gabriel is taken, then Gabriel.
- **Moraga holds the Golden Gate,** so Cassor decides which ships pass from the first turn.
- **His fleet cannot reach the gates of Gabriel.** The nearest water a ship can sail is two hexes off, about 20 miles, on the Sacramento in Solano or the San Joaquin in Gabriel's own region. He lands an army and marches. A river siege would need new rules, so the story should say "upriver" and not "at the gates".

## Rules to settle

- **Too many wars at once.** An heir with 4 or 5 regions faces two siblings and two factions of 11 to 15. Suggestion: the hostile factions are at war from turn one but take no war aim against the heir until a year has passed or a sibling has fallen. Measure it before Eric plays.
- **Alliances (decided by Eric, Dec 28).** Yes, an ally joins your war, but for now only between the heirs and their backers. No other two factions can ally, so the rest of the game keeps its balance. This adds to #378, where he had left alliances out. Livara's full treaty and the walkout both need it.
- **The grudge.** One whole number for each sibling, saved with the campaign and changed only by events in the log, so a campaign repeats exactly. The walkout reads it, with a fixed order for ties and no dice. No screen or tooltip shows the number. The tooltip rule of #300 would ask for one, so note the exception.
- **The walkout.** Land and armies in Aquilar stay with the winner. The exile takes a general's guard and leads the backer's main army. The other heir's side ends and its cities, men and coin go to the player. A first guess.
- **The count of regions.** A win takes 27 of 54 and one faction eliminated. United Aquilar has 14.

  | Exile | Faction | Aquilar with all of it |
  |---|---|---|
  | Tavian | Tallas, 15 | 29 |
  | Livara | Almadena, 14 | 28 |
  | Cassor | Morivik, 11 | 25, two short |

  With Cassor as the exile the player must take two regions from an ally. Ask Eric whether that is a flaw or the moment for the betrayal.
- **Closing in on the leader.** Near a win nobody makes a truce with the player (#378). Say what the sibling who stayed and the allied factions do then.
- **Ruling alone must not win early.** If the cracks come with time, a fast player wins before he feels them. Tie them to land held.
- **Campaigns as the other three.** Until Eric decides, keep Aquilar whole there, as today.

## Checks before each preview

- Same seed and orders, same campaign, with seven sides.
- Turns stay under 500 ms, the limit #353 sets, with seven sides.
- Each heir, played by a script over many seeds, reaches the hearth often enough to be worth picking, and no heir is wiped out in the first year.
- Each sibling can be the one who walks out.
- Tin still comes from Almadena (Eric, Dec 22).

## Next steps for the Lead

1. Start the Lore Keeper on the story draft. The condition in `CLAUDE.md` is met: Eric has approved his draft.
2. Put Phase 7 in `ROADMAP.md` and on the status page, and narrow Phase 5, spiral 3.
3. Move #327 to Phase 7 and open an issue for each spiral.
4. Rewrite the artwork card "Scene: Three sealed letters" in Notion. There is one letter now.
