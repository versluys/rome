# Roadmap

Build order: (1) battle sandbox, (2) data pipeline, (3) campaign loop, (4) battles on campaign terrain, (5) AI factions and balance. (6) Sound runs beside the others from Dec 22, 2026. (7) The civil war (Eric, Dec 28) is finished before the last two spirals of (5). Eric approves changes to phase goals; the Lead turns the active phase into issues.

## Progress by phase (Dec 28, 2026)

| Phase | Done | Basis |
|---|---|---|
| 1. Battle sandbox | 100% | Done. Eric signed it off on Dec 22, 2026. 62 of 62 items. |
| 2. Data pipeline | 100% | Done. Eric closed it on Dec 22, 2026. All spirals approved by Eric: 0 to 3 on Dec 21, and 4 to 6 (resources, movement and coast, battlefields) on Dec 22, with a hero army that marches on the map (#226). Eric accepted the map as played and closed the speed question on Dec 22, so no survey is needed. Facts were checked the same day. Still unconfirmed: a second source for the peak heights, San Pedro and Hueneme harbors, and the Buena Vista Lake note. |
| 3. Campaign loop | 71% | Spirals 0, 1, 2, 3 and 5 are approved. The tin road, with an army of Tallas's own (#257, #332), was approved and merged on Dec 25. Also live since that day: firelight, the look of every screen (#329), QC's nine improvements (#319, #330), settling any land battle, with wars between the other factions (#326, #333), and horse that counts for less at a gate (#337). Spiral 4 counts once its weak spots are gone: three of 48 pairs of armies are still settled wrongly. Spiral 5 (ships, #316) counts since Dec 27: trade ships (#345), founding towns at harbors (#356), supply for island towns, a landing at Cuyler Harbor, ships by harbor, and captured squadrons (#399). Star flags for generals in a city and a window with all armies are live (#341, #350). **Added by Eric on the way, and not counted in the figure:** cities that build and grow (#352: #362, #364) and foundries and forges with better arms (#359, #366), all live since Dec 26; four elite units, one for each faction (#359, #386), live too; a battle of 5,000 against 5,000 (#369, #372) with broad orders to three generals (#398); sieges (#373), as a test battle (#395) and in the campaign (#399), see "Sieges" below; and roads you can pave (#399). Also live since Dec 26: the main menu at the root of the site (#374) and Eric's paintings (#375). Spiral 6 is the look of every screen; the heirs and the opening moved to Phase 5 (Eric, Dec 26). The desktop battle layout is live (#63, #399). It counts once Eric has said whether the map's panels get the same look. Each approved spiral counts one seventh. |
| 4. Battles on campaign terrain | 60% | Three of five steps are approved and live: the battle rules for slope, high ground and passes (#330), and real ground, with water, fords, a compass and settling that knows the ground (#335, Dec 25), and setting up your army before a battle (#347, #348, Dec 25). Still to come: holding a pass from the campaign map (a narrow test pass with ledges for archers is live, #410), and map size with army size. The grand battle (#372) has a field of 1,080 m, as a test only; the campaign keeps its cap of 20 units until Eric says otherwise. Each step counts one fifth. The Lead chose the five steps on Dec 25; Eric can change them. |
| 5. AI factions and balance | 29% | Started Dec 25 (Eric). Spiral 0, factions with a war aim (#342), is approved and live (#357, Dec 25). So is spiral 4, victory and defeat (#344, #381, Dec 26). **Added by Eric on the way, and not counted in the figure:** diplomacy (#378), with peace, declared war, truces, coin, passage for ships and envoys who come to you live (#384, #387), and metal in treaties too (#399); naval battles (#379), live as a test battle and in the campaign (#396, #411, #412, #413); and the campaign news as one log (#382), live since Dec 27 (#389). The computer's factions building and growing cities comes later (#353). **The heirs and the opening moved to Phase 7** (Eric, Dec 28). Each approved spiral counts one seventh. The spirals are the Lead's draft; Eric can change them. |
| 6. Sound | 33% | Spiral 0 done (Dec 22): the clash, marching and murmur play in the live battle (#245), and Eric has picked the officer's voice (#269). Spiral 1 (battle effects, #338) is approved and live (Dec 25). Sound for the campaign map (#340, #355) and its background music (#360) are live since Dec 25. That is the first part of spiral 4, which counts when it is whole. Each approved spiral counts one sixth. |
| 7. The civil war | 0% | Added by Eric on Dec 28, 2026 (#327). The first step is being prepared. Each approved spiral counts one fifth. |

The status page (`docs/status/roadmap.html`) shows the same figures. The Lead updates both at the end of each cycle.

## Phase 1: Battle sandbox (done, signed off by Eric on Dec 22, 2026)

Done means: two armies built from Eric's approved roster (six units per faction, including line cavalry and a general with his guard; `docs/units/roster.md`) fight on 3D terrain in a desktop browser and on an iPhone, with morale, routs, losses and a victory screen, balanced near 50/50 within the margin of error, and Eric says the battle feels close to RTW 1. (Updated by Eric, Dec 4.)

### 1.0 Walking skeleton (PR #1, merged)

- [x] Vite + TypeScript + Babylon.js scaffold, CI, deploy to Cloudflare on `main`
- [x] Seeded RNG and a determinism gate

### 1.1 Sandbox port and agent workflow

- [x] Battle Sandbox gameplay on the TypeScript stack: five unit types, melee, missiles, morale, routs, captains and rally, formations, touch camera, minimap, AI vs AI
- [x] Deterministic math in the sim, tick-stamped order log, exact replay
- [x] Gates: determinism, replay, smoke battles, perf budget, math accuracy
- [x] Ownership check, merge gate, QA balance and screenshot reports, PR preview URLs
- [x] Agent definitions: Unit Designer, Sim, Render, QA, Art
- [x] Unit stats and army lists moved to `src/data/units.ts`; QA matchup matrix
- [x] Eric adds Cloudflare secrets; previews run on his iPhone and in a desktop browser (Dec 5)

### 1.2 Open work (issues)

- [x] Melee holds ranks instead of turning into a blob (Sim, #55 merged Dec 5)
- [x] Morale holds, then collapses suddenly, like RTW (Sim, #79)
- [x] Unit roster approved by Eric (#16) and built into `src/data/units.ts` (#76); battles near 50/50
- [x] Guards against Archers (#40): no change (Eric, Dec 12). On main both guards beat Archers, as the counter chart intends, so he dropped option A (PR #115 closed)
- [x] Rebalance the counters on the new pace rules, in chunks of half a usage window each (plan on #15, Eric approved Dec 16): (0) QA matchup tool, 600 s limit and a unit filter (#133, done in #136); (1) cavalry (Designer, #116 and the guard cavalry cells); (2) infantry (Designer, #78: at 600 s Torcbearers beat Heavy Infantry and Warband, which are meant to be even, and Heavy beats Warband); (3) whole-army check (Designer, #13). Faction balance is 47/53, inside the target
- [x] Captain and Guard no longer beat formed infantry head on (#41); captain succession (#92)
- [x] Line cavalry: Sim rules (#65), drawing (#39), charge surge and flank charges (#89)
- [x] Generals: a weaker officer takes the banner when the general falls (#92); battle log (#100); the guard's name after his death (#103)
- [x] Split and type `battle-view.ts` (#69); style imports by module path, download about five times smaller (#102)
- [x] Desktop controls on Eric's mouse scheme, and the post-battle replay (#88). The desktop layout (#63) was held until Phase 1 closed and is now free to start
- [x] Phone order bar reaches every button (#101)
- [x] Faction colors option A drawn across the battle: soldiers, banners, minimap, HUD (Art #121, Render #126, merged as #129, Eric approved)
- [x] Figures for the new units (#32), larger banners (#72) (PR #191, Eric approved)
- [ ] **Order (Eric, Dec 12): cavalry first, then pace, then rebalancing.**
- [x] Chased cavalry charges instead of backing into a corner (Sim, #94, PR #117, Eric approved)
- [x] Draw knocked-down men so a charge's impact shows (Render, #95, PR #130, Eric approved). The charge rule changes only if charges still feel weak once the impact is visible
- [x] Pace and morale: median battle 6:59 (was 3:45), units hold longer, a wavering stage before a rout (Sim, #123, PR #132, Eric approved; split 47/53)
- [x] Draw the wavering stage on the field (#131, PR #191, Eric approved)
- [x] Formations lose shape by discipline (Sim, #70, PR #197, Eric approved)
- [x] Skirmishers: one volley, back until just out of range, then return; archers unchanged (Sim, #106, PR #193, Eric approved)
- [x] Modelled soldiers in the North Star style replace the box figures in both armies (#201, added by Eric Dec 21; PR #203, Eric approved).
- [x] Soldiers and horses move their joints; mud and blood; Art's heroes and real javelins in the battle (#207, brought back into Phase 1 by Eric Dec 21; PRs #212 and #214, Eric approved)
- [x] First-person view: stand at eye level inside a formation, look around, give it orders, and a clear way back to the drone view (#227, added by Eric Dec 22 as the last Phase 1 feature; PR #228, Eric approved)
- [x] Eric's sign-off (Dec 22, 2026, in the Lead session: "Phase 1 is signed off.")

**Phase 1 is closed.** Eric closed its scope on Dec 11, added the modelled and moving soldiers on Dec 21 and the first-person view on Dec 22, and signed it off the same day. Playtest surveys reaching GitHub moved to Phase 2 (Eric, Dec 12).

Known and accepted at sign-off, not blocking:

- Two unit matchups miss their design: Clan Riders lose to River Marines (meant to win) and Heavy Infantry beats Warband (meant to be even). A `stats` PR can fix either.
- Archers in skirmish mode barely moved when they fell back (#199). Fixed since Dec 27 (#399).
- The battle still uses the old faction names. Eric chose Aquilar, Tallas, Almadena and Morivik on Dec 21.
- No agent has measured frame rate or load time on a real laptop or iPhone.

## Campaign map (issues #8 and #22)

Work started with Phase 2 (data). Phase 3 (campaign) builds on it.

### v1 scope (Eric, Dec 4, issue #22)

- Land: five western states, **California, Oregon, Washington, Nevada and Idaho**, about 527,000 square miles, roughly one sixth of the lower 48. Eric's reasons: closer geography, clear differences in who has what, nobody has everything, and it supports his kids' California studies.
- This replaces the North America map decided on issue #8 (Arctic coast to Mexico's southern border, Caribbean islands, a southern strait, a seasonal Hudson Bay). Those decisions are superseded.

### Factions (placeholder names, set by Eric)

| Faction | Homeland | Strong | Weak |
|---|---|---|---|
| Valley | Central Valley, San Francisco Bay, the delta | Grain, manpower, the best harbor, gold | No tin (Eric, Dec 22); open ground |
| Southland | Los Angeles basin, San Diego, Inland Empire, Mojave | Tin (Temescal) and iron (Eagle Mountain), so the best armor | Water, grain, a mountain wall to the north, wind that favors enemy fleets |
| Cascadia | Puget Sound, Willamette, lower Columbia | Timber, fish, shipyards, rain-fed grain, holds the Columbia mouth | No metal, the Columbia bar, the river is an invasion road |
| Basin and Plateau | Idaho, Nevada, eastern Oregon and Washington | Silver, copper, Palouse wheat, horses, depth | The Comstock is landlocked; the Palouse's outlet runs through Cascadia; its two halves are 500+ miles apart |

**Culture, capital and look (Eric, Dec 10, from his Notion "Sierra" pages; recorded in #104):**

| Faction | Capital | Culture | Emblem | Colors | Army strength |
|---|---|---|---|---|---|
| Valley | Sacramento | Roman | Imperial eagle | Red and blue | Roman-style drilled army |
| Southland | San Diego | Persian or Arabian | Sun | Yellow and white | Armor (settled); trade fleets second |
| Cascadia | Seattle | Barbarian, pre-Viking | Orca | Green and gold | Morale |
| Basin and Plateau | Boise | Greek or Macedonian | Horse | Not red (new color open) | Cavalry and phalanx |

- Names are not locked. Eric's pages say "Southern" and "Cascades"; the repo keeps "Southland" and "Cascadia" until he picks. Eric wants names with fantasy and local lore behind them (Dec 11); the Storyteller pitches them in #114.
- **Movement traits (Eric, Dec 20), usable anywhere:** Cascadia moves quickly through forest; Southland handles desert better; Basin and Plateau moves faster on open, dry plains; the Valley moves more cheaply by river. Details are under "Campaign map", movement cost.
- **Colors (Eric, Dec 12, option A on #113):** the Valley leads river blue with red trim, Cascadia bright gold with fir-green trim, Southland linen white with sun-yellow trim, and Basin obsidian black with turquoise trim. Each army owns a step of lightness, so all four stay apart from the grass and from each other for color-blind players. Build: #121.
- **The sandbox armies map onto two factions (Eric, Dec 11):** the River Republic roster (#16) is the Valley's, and the Highland Clans roster is Cascadia's. The Southland and Basin rosters are not built yet.

The rebalance after the river overrides is locked. The Valley's edge is San Francisco Bay, the West's greatest harbor and the only safe one at the middle of the coast (Puget Sound and San Diego Bay are also good natural harbors). Copper (Ely and Yerington, both in Nevada) belongs to the Comstock half, which makes it the Southland's bronze partner, tin for copper.

### Geography overrides (Eric's deliberate exceptions to real data)

1. **Willamette River:** navigable from the sea. Willamette Falls at Oregon City does not exist in the game.
2. **Columbia and lower Snake:** navigable from the sea to Lewiston, Idaho. The Cascade Rapids, Celilo Falls, the Long Narrows at The Dalles and the lower Snake rapids do not exist in the game. The Columbia River bar stays as it is.
3. **Snake River:** boats stop at Lewiston. Hells Canyon above it stays as it really is (Eric, Dec 4).
4. **Lake Pend Oreille (Idaho panhandle):** no water route from the sea, as in our world. Its outlet, the Pend Oreille River, runs north-west into Canada and joins the Columbia just past the border, off the map, and the upper Columbia rapids (Priest Rapids, Rock Island, Kettle Falls) and Box Canyon on the Pend Oreille stay real. The lake is reached two ways (Eric, Dec 4): a road north from Lewiston, and a lake fleet built on the lake that sails the lake and the Clark Fork but cannot reach the sea, as real steamboats ran above the rapids.
5. **Tulare Lake (Eric, Dec 11, #104):** the lake in the southern San Joaquin Valley stays full, as it was before farms drained it. Its historic extent and the facts in its map note come from sources QA confirms in Phase 2.
6. **All drained lakes at their pre-1850 extent (Eric, Dec 20, #167):** Tule Lake and Lower Klamath Lake (Klamath Basin), Owens Lake, Buena Vista Lake and Kern Lake join Tulare Lake. Their shorelines come from cited historic sources. Other candidates the pipeline finds go to Eric before they are added.
7. **Tin only in Almadena (Eric, Dec 22):** Tallas depends on Almadena for tin. Silver Hill, near Spokane, really holds a little tin and is left off the map (#255).
8. Everything else follows real data, exactly, since children may learn from it.
9. The map shows a note wherever an override applies, for example: "In our world, Willamette Falls blocks this river at Oregon City." Any fact used in a note is confirmed by QA first.

### Device target (Eric, Dec 5)

Desktop first, phone supported. The earlier "phone first" rule was an agent's inference from Eric playing on an iPhone, not something he asked for. Desktop sets the ceiling for battle detail, unit counts and campaign map density. The phone gets a scaled-down version of every feature, not a smaller feature set. The sim performance gate stays set for the phone so the same sim runs on both.

### Open decisions: hex, turn and economy (Eric, Dec 5)

- **The hex is primarily the unit of movement and partly drives economics.** Resource output is computed per hex.
- **Turn length:** one season, three months (Eric, Dec 22).
- **Hex size: 10 miles (Eric, Dec 21),** picked after trying 10 on the map view (#179). It replaces his Dec 20 pick of 15. At 10 miles the five states hold 5,971 land hexes, 116 rows by 81 columns. The pipeline still builds 15, 20, 30 and 40 for comparison.
- **Map tilt and zoom approved (Eric, Dec 21, #163).**
- **Vancouver Island is playable up to the 49th parallel (Eric, Dec 21, #179):** the island and the Gulf Islands south of the horizontal Washington and British Columbia border join the five states as region VI.
- **Map view (Eric, Dec 21, PR #163):** relief drawn at 6x height; the camera tilt runs from 55 degrees zoomed out to 65 degrees once about 15 hexes fill the window top to bottom, staying near 55 for most of the zoom; no state lines or state names.
- **Hand passability overrides (Eric, Dec 21, #179):** in a later phase Eric marks single hexes passable or impassable over the elevation rule. The list is `pipeline/passability.yaml`, placed by latitude and longitude so it works at every hex size; it is empty until then.
- **Vancouver Island terrain by hand (Eric, Dec 21):** US land cover (NLCD) stops at the 49th parallel, so the island's hexes got classes from relief only and show no forest. No Canadian dataset is added. Instead, a documented hand rule: on region VI land, every cell that is not mountains or lake counts as forest. It lives in `pipeline/overrides.yaml` as its own kind (`terrain_by_hand`), applied on top of the real data like the other overrides. Rework item: done first in spiral 2.
- **Towns and villages (Eric, Dec 22, #231):** a region has a capital, one to three towns (up to four in the largest regions), and villages. Taking the capital takes the region. Taking a town takes what it holds (a mine, harbor or road junction) and a share of the region's income. When the capital falls, a town with a garrison holds out and an empty one goes with it. Villages are only drawn. The first version of a battle for a town is a field battle outside it; wall assaults come later, for capitals. All are drawn on the ground as buildings, by size (1 to 5) and faction.
- **The eastern edge (Eric, Dec 22, #234):** the map runs past Nevada and Idaho's state lines to the Wasatch crest beside Salt Lake City, the high plateaus of Utah, the Grand Canyon's North Rim and the Colorado River. The land joins Ruby, Groom, Portneuf and Vegas and has little farm value. Copper at Saltair (Bingham) and iron at Cedar (Iron Springs) give armies a reason to go there. The Colorado has no crossing: its far bank is closed.
- **Regions, capitals and roads (Eric, Dec 21, spiral 2):** the map is divided into regions, each with a capital at a major city. The pipeline proposes candidates from real places; Eric selects them or moves them so the map plays well. Capitals are joined by roads: lightly meandering tracks that follow the path of least resistance and cross ranges only at the marked passes. Road surface matters by season: dirt gets slow in winter and spring where the ground is wet, and paved road is faster for an army in every season. Each region can upgrade its major roads (dirt to paved) as a campaign action in Phase 3. All roads start as dirt tracks.
- **Vancouver Island data is all by hand (Eric, Dec 21):** every US-only layer (land cover, rivers, soils, ores and the rest) stops at the 49th parallel. The island gets hand-set values for each, based on local patterns, in `pipeline/overrides.yaml`. No Canadian datasets are added.
- **No modern borders on the map (Eric, Dec 21):** state lines and state names do not belong on a first-century, Iron Age rendition of the western side of North America, so the map never draws them, and the hex card does not name them. The five states stay only as the pipeline's data scope. Wayfinding is fine without them: the coast, lakes, ranges and pass labels are the landmarks (Eric confirmed on #163).
- **Hex size: 15 miles (Eric, Dec 20, replaced by 10 on Dec 21),** picked on the map view after comparing 15, 20 and 30 ("30 is borderline too large"). At 15 miles the five states hold 2,649 land hexes, 77 rows by 54 columns. The notes below were the earlier analysis.
- **Hex size (earlier analysis):** It is a pipeline parameter, with 20, 30 and 40 miles as the candidates. At 30 miles (centre to centre) the five states hold about 680 land hexes, and the map is about 1,137 miles from San Diego to the Canadian border, which is 38 rows with flat-top hexes or 44 with pointy-top. At 20 miles it is about 1,520 land hexes, and at 40 miles about 380. These are estimates from rounded latitudes and areas; the pipeline will give exact counts.
- **Impassable terrain for armies on foot (Eric, Dec 20):** high hexes are impassable, chosen over blocking movement on hex edges. A hex that holds a named pass stays passable whatever its height. The threshold is a pipeline rule (#167) that Eric judges on the map view. Lakes and sea need boats. Other terrain is passable at a cost set in spiral 5.
- **Movement penalties, not walls, for rough ground (Eric, Dec 20):** steep forested country (for example the Calapooya, Umpqua, Klamath and Siskiyou mountains south of the Willamette Valley) stays passable but costs extra movement, like scrub desert and dry alkali flats. The impassable rule stays as merged in #169 (Eric declined to lower it, #173). Spiral 5 sets these costs.
- **What movement cost is made of (Eric, Dec 20):** four factors, all from real data:
  - **Slope:** how steep the ground is underfoot (`slopeMean`).
  - **Climb:** how much height an army gains and loses crossing the hex. `elevSd` and local relief are proxies; a better measure is total ascent along a crossing.
  - **Forest density:** tree canopy cover, not just the forest class. A source is the USFS and NLCD Tree Canopy Cover dataset.
  - **Water scarcity:** distance to reliable water. Rivers and springs come in spiral 3; rainfall normals (for example PRISM) cover the dry basins.

  Spiral 5 combines them into one cost per hex, and Eric judges it on the map against routes he knows. The data for each factor is gathered in the spiral where it fits: canopy with terrain, water with rivers.
- **Factions feel the factors differently (Eric, Dec 20):** **Cascadia moves quickly through forest** (a smaller forest-density penalty). **Southland handles desert better** (smaller penalties for water scarcity and for scrub and alkali ground). **Basin and Plateau moves faster on open, dry plains** (its horses and the plateau). **The Valley moves more cheaply by river** (a smaller river-movement cost). These are multipliers on single factors, not new movement rules. **Traits work anywhere, not only at home (Eric, Dec 20):** Southland can push through the Great Basin and Cascadia through any forest. Phase 3 applies them per faction, and Phase 5 checks they do not unbalance the campaign.
- **A turn is one season, three months, and crossing the map takes 6 to 8 of them on dirt roads (Eric, Dec 22).** High passes close in winter above a snow line of 7,000 ft at Donner that falls about 1,000 ft for every 175 miles north; an army caught on one loses men and may march out (#217).
- **Movement allowance per turn** is a named constant that Campaign tunes, separate from hex size. A starting guess for seasonal turns at 30 miles is 5 to 8 hexes per turn, with terrain, rivers and roads setting the cost of each hex, so crossing the map takes about 5 to 8 turns. At 10-mile hexes (Eric, Dec 21) the same pace is 15 to 24 hexes per turn, so per-hex detail (rivers, roads, passes) carries more of the movement cost.
- **Terrain shares, not one class.** A 30-mile hex can hold desert, mountain and valley at once. The hex record stores the share of each terrain class and yield is computed from the mix. This replaces the one-class-per-hex wording of M-4 on issue #8, which is superseded by the five-state scope.
- **To settle it:** in Phase 2 or early Phase 3, build a prototype that runs seasonal turns at 30 miles, and Eric decides hex size and movement allowance by feel on desktop and phone.

## Phase 2: Data pipeline (done, closed Dec 22, 2026)

**Phase 2 is closed (Eric, Dec 22, 2026).** Known and accepted at closing, not blocking:
- Peak heights have no second source yet, and the San Pedro and Hueneme harbor ratings and the Buena Vista Lake note are unconfirmed. The data files label them.
- Whether supply lines hold back Tallas, which has 67% of the copper and 75% of the silver, is a Phase 3 test (#246).
- The movement allowance per turn is still to be settled by feel in Phase 3 (see "To settle it" above).

**Active from Dec 20, 2026, alongside the last Phase 1 work (Eric).** The Data Pipeline agent owns `pipeline/` and `data/hex/`. First steps: the pipeline scaffold, a source manifest, and the hex grid over the five states at the three candidate sizes (#147).

**Spiral development (Eric, Dec 20).** Phase 2 runs in spirals. Each one is a thin slice from source data to hexes to the map view, and it ends with a review: the map view (#151) updated with the new layer, and two or three questions for Eric. The next spiral starts only after he answers. If an answer changes an earlier layer, that rework comes first in the next spiral. The map view is a three-quarter view with the camera facing north, which Eric can pan and zoom, like the Rome: Total War 1 campaign map.

| Spiral | Builds | Eric checks |
|---|---|---|
| 0 (done: #149, #151) | Hex grid at 20, 30 and 40 miles; the map view (#151) | Hex size by eye; what to do with hexes only partly in the five states |
| 1 and 1b (done, approved Dec 21: #156, #163, #169, #172, #180) | Elevation and terrain shares per hex; the download workflow (`pipeline-fetch`); lakes at pre-1850 extent; impassable high hexes and passes; 10-mile grid; Vancouver Island south of 49 N; hand passability list | Do the Sierra, the Cascades, the Central Valley and the deserts read right? (Yes; hex size 10 miles, tilt and zoom approved) |
| 2 (done, approved Dec 21: #194 to #196) | Rework first: Vancouver Island forest by hand. Then regions and roads (Eric, Dec 21): major cities as regional capitals, the regions around them, and the road network joining them as lightly meandering tracks along the path of least resistance and through the marked passes | Are the capitals the right places (Eric selects or moves them)? Do the roads run where armies would walk? |
| 3 (done, approved Dec 21: #208 to #210) | Rivers, navigability, Eric's five overrides applied | Are the river roads where he wants them? |
| 4 (done, approved Dec 22: #216, #226) | Resources: soils and grain, ores, timber, cattle, wine | Who owns what; does each faction's strength and weakness show? |
| 5 (done, approved Dec 22: #217, #226) | Coast, harbors, movement costs by sea, river and land; land cost from slope, climb, forest density and water scarcity; road cost by surface and season | Crossing the map in about 5 to 8 turns; do the costs match routes he knows? |
| 6 (done, approved Dec 22: #218, #226) | Detailed terrain for the battlefield areas: Bakersfield, the San Fernando Valley, Shasta and Redding (moved to the end of Phase 2 by Eric, Dec 21; it feeds Phase 4) | Does each read as a place to fight? |

**Where data comes from.** Agent sessions reach only package registries (PyPI, npm) and GitHub, so USGS and Census servers are out of reach there. Boundary data that ships as a package (for example `us-atlas`, already used by `docs/map/`) can be used directly. Large source downloads (elevation, hydrography, soils, mineral sites) run in the `pipeline-fetch` GitHub Actions workflow, which uploads the outputs as an artifact that the Data Pipeline agent commits; the repo is public, so its Actions minutes are free. Source files are never committed; outputs in `data/hex/` stay small.

Python scripts turn USGS (United States Geological Survey) elevation, rivers, soils, ores, harbors and ORBIS (Stanford's model of Roman travel costs) sea/river/land transport costs (about 1 : 5 : 52) into compact hex files stored in R2. Runs at build time, never at game time.

- **Scope:** the five states (California, Oregon, Washington, Nevada, Idaho) plus Vancouver Island and the Gulf Islands south of the 49th parallel (Eric, Dec 21).
- **Playtest surveys reach GitHub (moved from Phase 1, Eric, Dec 12):** finish the Worker setup from #51 so after-battle surveys open `playtest` issues. Until then, Eric gives feedback in PR comments or the Lead session.
- **Battlefield areas last (Eric, Dec 10; moved to spiral 6 on Dec 21).** Detailed terrain for the likely set-piece battlefields comes at the end of Phase 2, since it feeds Phase 4. Eric's starting candidates: Bakersfield, the San Fernando Valley, and Shasta and Redding.
- **Battle terrain tags.** Each hex records which one or few of a fixed set of average battle maps it uses (see Phase 4).
- **New resource layers:** cattle (for leather) and wine (Eric, Dec 10).
- **Coast and sea data for the maritime layer:** harbors, the Channel Islands and remote coast where cities can be founded, sheltered water where oared ships work (San Francisco Bay, the delta, Puget Sound, the rivers up to Lewiston, the Santa Barbara Channel), and sea lanes with their ORBIS costs.
- **Overrides:** apply the geography overrides above as an explicit, documented override list (for example `pipeline/overrides.yaml`) on top of the real hydrology. Never edit source data, so the overrides stay visible and reversible.
- **Confirm the facts the factions rest on,** from source data, before Phase 3 uses them: the navigability breaks (Cascade Rapids, Celilo Falls, Willamette Falls, Hells Canyon); the ore sites (Temescal tin, Eagle Mountain iron, Comstock silver, Ely and Yerington copper, Sierra gold); the main passes (the Sierra passes including Donner, Tehachapi, the Columbia Gorge).

## Phase 3: Campaign loop

**Active from Dec 22, 2026: Eric approved this plan (PR #258).** Turns, grain and coin, upkeep, goods moved at a real cost, war between four factions, and ships, with everything saved.

Done means: Eric signs in, starts a campaign as any of the four factions, and plays it over many sittings on laptop and iPhone. He marches, recruits, feeds his armies, trades, fights and sails, against factions that do sensible things. Tallas cannot arm its best troops without tin from Almadena. And he says it feels like a campaign and not a demo.

### Spirals

Same method as Phase 2: each spiral is a thin slice that ends with one preview and two or three questions. The next one starts after he answers, and rework he asks for comes first. Each approved spiral counts one seventh of the phase.

| Spiral | Builds | Eric checks | Agents |
|---|---|---|---|
| 0. The game around the battle (#236) | Sign-in, saves, title and new game screens, admin; turns and seasons; march, meet an enemy, fight, come back with the losses (#248 to #254) | Does a campaign started on the laptop open on the iPhone? Does he always know how to get back? | Lead, Server, Interface, Campaign, Render, Sim |
| 1. Marching and holding ground | Several armies for each side; taking towns and capitals; garrisons; winter on the passes; stewards (simple rules that run the other factions) | Is the marching allowance right by feel? Does a season feel like the right length? | Campaign, Render, Interface |
| 2. Coin, grain and men (#306, approved Dec 24) | Income by region and town, taxes, recruiting, upkeep, hunger, the city panel. Paving roads is live (#399) | Is there a real choice every turn, or one right answer? | Campaign, Interface, Designer, QA |
| 3. The tin road (#257, approved Dec 25, #332) | Goods that travel at a cost, trade between factions, caravans on the desert roads, raids and escorts, bronze, and Tallas's own army with the phalanx | Does cutting the road hurt Tallas? Is it worth guarding? | Campaign, Render, Interface, QA |
| 4. War (#326, live since Dec 25, #333) | Settling any land battle, priced on all four rosters; wars between the other factions; all four armies in 3D battle; generals and their deaths. Horse counts for less at a gate (#337). Still to come: the three of 48 pairs of armies that are settled wrongly, and unit hints | Does he trust settling enough to use it? Do the four armies fight differently? | Campaign, Sim, Designer, Render, Art |
| 5. Ships (#316, first slice approved and live) | Fleets, sea and river movement, passage at the Columbia mouth and the Golden Gate, winter storms, sea battles without a 3D view. Trade ships (#345: Almadena's warships need bronze, so copper comes by sea; Eric, Dec 25) and founding towns at harbors (#356) are live, and so are island towns with iron by ship, a landing at Cuyler Harbor, ships by harbor and captured squadrons (#399) | Should summer wind slow ships going north? Is taking the Columbia mouth worth a war? | Campaign, Render, Designer, QA |
| 6. The look of every screen (approved Dec 25, #329) | Done: one design pass over every screen, in firelight; the main menu at the root (#374) and Eric's paintings (#375). The desktop battle layout is live (#63, #399). Still to come: the map's own panels in the same look if Eric wants it. The heirs and the opening (#327) moved to Phase 5, spiral 3 (Eric, Dec 26) | Does every screen look like one game? | Interface, Art, Render |

**Side work that can start at once,** because later spirals wait on it: the tin sites (#255), and roster options for Tallas and Almadena (#256).

**Agents.** Three are new: **Campaign** (the rules, nothing on screen), **Server** (sign-in and saves) and **Interface** (screens and panels). Each writes in its own folders, so they can work at the same time. At most three run at once.

### The tin road (Eric, Dec 22)

**Eric's decision:** Tallas has to depend on Almadena for tin, through a supply network that travels over the desert.

Three things stood in the way. Eric settled all three on Dec 22 (PR #258).

**1. Tallas has tin of its own.** Two of the map's six tin sites, a quarter of the tin by weight. Both come off (#255). Majuba Hill goes because its tin was found underground in 1917, so an Iron Age miner would not have worked it. Silver Hill goes as override 7 above, with a map note.

**2. Tallas may not need tin at all.** It holds 37% of the iron, with a major site at Iron Springs. If iron does the same job as bronze, the road carries nothing anyone wants. **Decided:** Tallas's best troops, the phalanx and the heavy horse, need bronze to recruit and to replace losses. Its light horse and levies do not. The Designer builds the roster options on that (#256).

**3. Ships beat the desert.** The data already holds Roman freight prices: 1 by sea, 5 to 10 by river, 52 by land. The Lead's estimate of the cost from the Temescal mine:

| To | By road | By sea and river |
|---|---|---|
| Groom, beside the Ely copper | 3,626 | no better way |
| Lahontan, beside the Yerington copper | 3,967 | 2,076, through San Francisco Bay |
| Payette, the capital | 6,802 | 2,253, up the Columbia |

Left alone, the tin for the capital would sail up the Columbia at a third of the price and the desert would sit empty. **Decided:** whoever holds the mouth of a river or bay decides what passes. At the start Morivik holds the Columbia mouth and shuts out metal, and Tallas breaks free of the desert by taking it. The Lead applies the same rule to Aquilar at the Golden Gate. Until spiral 5 all trade is by land, so the road works from the day it is built and ships must then respect it.

**The two roads.** The **Mojave road** runs Bernardino, Mojave, Vegas, Groom: about 2 turns on dirt in summer. The **Owens road** runs up the dry side of the Sierra by Coso, Inyo and Mammoth to Lahontan, about as long. Cut one and tin takes the other at a higher price. Cutting both means war in two places.

**It binds both sides.** Almadena has no copper at all, so its own bronze waits on Tallas's copper or Aquilar's.

**Two ways for Tallas to break free,** both on purpose: take the Columbia mouth, which is already its war goal, or take Vegas, where a small tin mine stands closer to Groom than Temescal does.

**How we know it works:** the seeded runs in #257 and #246.

### Sieges: what Eric picked (Dec 26, #373)

The options are in `docs/units/siege-options.md`. Eric's words: "Gate, test hole", then "sappers too". In this order:

1. **The gate:** gates shut. A ram opens them, and any army may cut one open with axes, slowly. The garrison answers with stones, fire and a sally. First in the sandbox.
2. **A hole to try:** a button in the sandbox drops a piece of wall. In the first test battles a hole did not help the attacker, so Eric plays it before a trebuchet is built.
3. **Sappers,** who dig under the ram's own roof.
4. **The campaign:** a season before the city to build, and the other factions do the same.

The trebuchet, the tower and the ladders wait. **All four steps are live** (Dec 27): 1 to 3 as a test battle (#395), and the campaign (#399). There every home capital has a stone wall, other capitals can build one, and a city that is camped before loses a tenth of its men each season.

### What Phase 3 needs from Eric

- **Before spiral 0 ends:** a Google sign-in client and its secret in the Worker, once. The Server agent writes the steps (#249).
- **Before spiral 3:** his pick of the two rosters (#256).
- **Before spiral 5:** the Valley's (Aquilar's) warships, still undecided.
- **For Phase 5, spiral 3 (moved there by Eric, Dec 26):** his own version of the heirs and the opening. The pages in Notion are Claude drafts, and the Lore Keeper waits for his.
- **One playtest per spiral,** seven in all, plus any rework. They share the two review slots with everything except sound.

### Eric's first playtest of spiral 0 (Dec 23)

- He always knows how to get back, marching with a far goal feels right, and Fight then Begin battle is good as it is.
- **Uneven armies.** Small means small beside the other army, not under a fixed size. When the attacker is far bigger, there is no battle: the defender flees 8 to 10 hexes. When the attacker is far smaller, it cannot start a battle. Far means 3 to 1 in men, the Lead's first guess.
- **Fog of war.** An enemy army is hidden until it is near his armies or his land. Then he sees a rough size, and its units only up close. How near is a first guess.
- **Army roster.** Clicking an army shows its units as small cards with the strength of each, not only a total.
- **Comeback after a defeat waits for recruiting in spiral 2.** He does not find the campaign worth playing after one lost battle, and chose to leave it until then. So spirals 0 and 1 cannot be judged on whether a campaign lasts.
- **Experience, later.** Units that survive battles should get better. He suggests it affects discipline, and on #55 he asked that veterans hold formation longer. The Sim already has that number (`disc`), so experience can raise it. Spiral 4 at the earliest.

### Eric's second playtest of spiral 0 (Dec 23)

- **Sighting no longer halts a march.** It interrupted him. The army walks on and the news says who came into sight.
- **The shading moves with the army** as it walks. Its depth is right, and so is the distance at which an enemy appears.
- **Towns, villages, mines and harbors have to be found.** They show once his armies or land have come near, and stay shown. The capital of every region is known from the start.
- **A small army to chase.** One of under a third of a starting army stands near his capital, so he can see a chase without winning a battle first. It is a stand-in until spiral 2 brings recruiting.
- **Captains have names of their own faction** (`src/data/officers.ts`). The lists are a draft for Eric to edit.
- **What ends a chase, for spiral 1 (#292).** An army that flees in a region of its own faction goes to a capital and joins the garrison. Elsewhere it slips 8 to 10 hexes, as now.

### Spiral 1: what Eric decided (Dec 23)

He approved spiral 0 on Dec 23 (#260). Spiral 1 is #293.

- **An enemy army blocks an advancing army, even a small one.** It holds its own hex and the six around it (the Lead's first guess). A march ends in the first of those hexes it enters. The army has to attack and force the other back, and may then go on with the march it has left. An army picks a way round when that costs little (first guess: half a turn more at most).
- **Whoever loses runs,** like an army that flees without a fight. In land of its own faction it goes to a capital and joins the garrison (#292). Elsewhere it runs 8 to 10 hexes toward home. This holds for a beaten attacker too, so that he breaks contact.
- **A garrison always fights,** however small. It never slips away and never opens the gates. The Lead's concern: there are 54 capitals and no quick battle until spiral 4, so taking land means many small 3D battles. If that wears on him, auto-resolve moves forward.
- **The other factions defend and retake lost ground.** They march at his armies in their land and at regions they lost. They start no wars of conquest, and leave each other alone until battles can be settled without the player.
- **Almadena fights with its own army** (#289, merged on his word). It still wins 62% of test battles against Aquilar, and the balance is fixed before spiral 4. Tallas borrows Aquilar's until its phalanx works (#276, #277).

### Eric approved spiral 1 (Dec 23, #298)

"Everything worked pretty well." Before spiral 2 he wants two things:

- **Explanations in tooltips,** not on the screen (#300).
- **A garrison that makes a last stand** (#301): "My men hold their ground and take out as many invaders as possible."
  - Its units hold until half of its men are dead, and only then can they break. The survivors run to the next capital as before.
  - A battle for a city is fought at a narrow gate in its wall, so that few can hold many. Passes wait for Phase 4.
  - Garrisons on both sides make a stand, and so does any army ordered to. An army that was not ordered to still runs from one far bigger.
  - An army that stands in its city fights together with the garrison, behind the gate (Eric, Dec 23, evening).
  - Measured: 547 men attacking 260 lost 33 before and lose 135 now. 260 attacking 80 lost nobody before and lose 41 now. The smaller side still loses the city.

### Spiral 2: what Eric decided (Dec 23, evening)

Spiral 2 is #306. It is built in two parts: the rules first, measured in seeded campaigns, and then the city panel.

- **A lost main army takes about a year,** 4 turns, to raise again from his home cities.
- **Grain follows the real soil.** Tallas has 45% of the map's grain and Almadena 5%. Until trade comes in spiral 3, Almadena buys grain with coin at a poor price.
- **Taxes are one setting for the whole realm:** low, normal or high. High brings coin now and slows the growth of men to recruit.
- Road building is its own small step after this spiral.
- **Built and measured (Dec 24).** Seeded campaigns of 40 turns, with a stand-in for the battles: an army is trained again in 3 to 4 turns; an early army and growth first end close together for Aquilar and Tallas; no tax level is always right. The weak point is that Almadena and Morivik hardly gain land under any plan.
- **From his first play of it (Dec 24):** units churned in front of a gate when a group was ordered through (#315, fixed: they pass in a column); he wants to send garrisoned men into the field under a captain, and a new general at the main capital every year or two (#314, built).
- **Rules he has not seen:** a quarter of the coin over 4,000 is spent by the court each turn, and grain comes in evenly over the year instead of at a harvest.

### Eric approved spiral 2 (Dec 24, #313), and what he decided that day

- **Merged and live:** coin, grain and men (#313), the last stand (#310), Tallas and map heroes (#317), and a soldier file that downloads at a little over half the size (#318).
- **The name is Tallas,** not Tallasa or Talassa.
- **Every army on the map shows its hero,** and the game saves right before a battle is settled.
- **The court stays:** a quarter of the coin over 4,000 is spent each turn.
- **Armies hold at most 20 units for now.** He looks at it again in the last phase.
- **The scouting party goes, and hopeless battles are settled at once,** sooner than spiral 4.
- **Ships and Phase 4 start now,** ahead of the tin road.
- **Not answered yet:** how strong winter storms are, and why Almadena and Morivik hardly gain land.

### QC's nine improvements (Dec 24, #319)

QC checked all the work on ships, gates, ground and figures, and recommended nine improvements. Eric's answer: "All of them." All nine are on `main` since Dec 25 (#330):

1. Split a fleet.
2. A "Run for harbor" button.
3. A "Next wave" button at a gate (#315).
4. Ground that decides battles: a tight pass, and Clans that use hills (#229). The rules are in, and so is the real ground they are for (#335).
5. Sea battles shown on the map for a few seconds, with Skip. They are still settled at once.
6. A winter sea that looks dangerous.
7. Damage you can see on ships.
8. Load only the factions that fight in a battle, each in its own look (#285).
9. Mist at the edge of the map.

With them came what Eric asked for while he played (Dec 25): with a unit picked, every tap on the map is an order to it, until he presses Deselect; troops board a fleet by tapping one and then the other; ships on the map are half as large.

### Known risks

- **No opponent until Phase 5.** Stewards keep the other factions alive but will not outplay him, so early campaigns will feel easy. Judge the rules, not the challenge.
- **Spiral 0 shows little that is new to play** and is the largest piece of plumbing. It comes first because a save format is hard to add later.
- **The economy may be right on paper and dull.** Spiral 2 asks that question before trade and ships are built on it.

### 3.0 The game around the battle (first step; Eric, Dec 22, #236)

The battle, the map and the battlefield viewer are separate pages today, and nothing is saved. This step joins them into one game before any campaign rules are built, because a save is the whole campaign written down and is hard to add afterwards. It also lets Eric's playtests pick up where he left off.

- **Screens:** title screen, new game (pick a faction), load, settings, campaign map, city panel, battle, and the way between them. Plain and working first.
- **Saves:** automatic every turn and just before each battle, plus saves the player names. No saving during a battle.
- **Open to everyone (Eric, Dec 22):** the sandbox battle, the battlefield viewer and the map, with no sign-in, as today. Playing them saves nothing.
- **Sign in with Google (Eric, Dec 22):** starting or loading a campaign, and the admin screen, need a sign-in, and only people Eric has let in get through. The Worker (the small server program that runs on Cloudflare) handles the sign-in and checks the player list on every request for saves or admin data.
- **Each player has his own saves (Eric, Dec 22):** stored on Cloudflare under his account, so a campaign started on the laptop continues on the iPhone. No player can read another's.
- **Admin screen (Eric, Dec 22):** Eric adds and removes players, and sees a summary of what each has done: last played, faction, turn, regions held, battles won and lost. It shows no save contents and changes nobody's campaign.
- **Playtest surveys use the same sign-in.** It replaces the Cloudflare Access login planned in #51, so Eric sets up one sign-in, not two.
- **City view (Eric, Dec 22):** a panel over the map in the first version: build queue, recruiting, taxes, garrison. A full screen with city art and a 3D city are possible growth later.
- **Every page is skinned to the Sierra design guide (Eric, Dec 22).** His Notion page is the source, and `docs/screens/design-guide.md` is the copy agents work from. It covers the title, new game, load, settings, city, trade and admin screens, the panels over the map, and the battle layout (#63).
- **How the look gets done:** each screen gets its real design when its part of the campaign is built. The options Eric picks from all follow the guide. Art and Render bring options and Eric picks. Phase 3 ends with one pass over all screens together, including the desktop battle layout (#63).

### Campaign rules

- **Generals:** on the campaign map an army stays leaderless after its general dies, as in Rome: Total War 1 (Eric, Dec 5). In battle, a weaker officer takes the banner (#43).
- **QA flag:** the four factions have asymmetric economies (grain against metal against timber against silver). Battle balance batches do not measure campaign balance, so this phase needs a campaign-economy test as well.
- **Goods (Eric, Dec 10):** cattle (leather) and wine join grain, metal, timber and silver. Costs stay coin to recruit, grain upkeep per turn, and manpower from a regional pool.
- **Story start (Eric, Dec 10):** The Fallen Empire frame, and the campaign opens war-first, with the civil war's first battle already fought. Start positions come from the four capitals.
- **Rosters:** every faction needs a battle roster before auto-resolve can price its armies. The Southland and Basin rosters are built after the first campaign tooling is in place (Eric, Dec 11); the options are drawn up beside spiral 0 so he has time to choose (#256).
- **Names (Eric, Dec 21 and 22):** the campaign shows Aquilar, Tallas, Almadena and Morivik from its first screen. Tallas was called Talassa until Eric renamed it on Dec 24; older issues and briefs keep the old name. The data files keep `valley`, `basin`, `southland` and `cascadia` as codes.

### Maritime layer (part of Phase 3; Eric, Dec 10 and Dec 11)

Rome: Total War 1 resolved sea battles off screen. This game does the same at first.

- **Navies:** the three coastal factions (Valley, Southland, Cascadia) start with shipwrights. Basin has none; Lewiston is its only river port. **The harbor decides the ship** (Eric, Dec 27): whoever holds it builds the ships of its people, so a fleet can have several kinds. The winner of a sea battle keeps the squadrons he took, and every ship wears the colors of the faction that leads it. The Lake Pend Oreille lake fleet stays as in override 4.
- **Warships:** Southland builds few, costly, heavily armored ramming ships on its tin and iron. Cascadia builds many lighter, faster ships from its forests. The Valley (Aquilar) builds Span Galleys: sturdy, slow boarding ships that carry River Marines (Eric, Dec 24, option A).
- **Fleet movement and supply:** sea and river movement on the hex map, naval supply, and trade fleets with an economic job (open; the idea on Eric's pages is that trade fleets move surplus between hexes, which makes Southland's trade fleets matter).
- **Island and coast cities:** factions can found or grow cities on the Channel Islands and remote coast that land armies reach only with difficulty.
- **Sea battles are headless (Eric, Dec 11):** resolved by the sim with no 3D view, like Rome: Total War 1's auto-resolve. A naval battle to fight yourself is being built (#379, Eric, Dec 26); the first one is a test and stands apart from the campaign.
- **Speed:** a fleet crosses the map from end to end in two seasons (Eric, Dec 24).
- **Winter (Eric, Dec 24):** the open sea is more dangerous. Storms damage or sink ships at sea; harbors, bays and rivers are safe.
- **Wind rule:** whether the summer northwesterlies slow northbound sailing is decided by a prototype playtest once hex movement exists.

## Phase 4: Battles on campaign terrain

A battle loads terrain for the hex where the armies meet.

**Started Dec 24, 2026 (Eric).** Step by step:

- **Rules for the ground (#229), done (#330):** slope slows, high ground helps, steep ground is closed, units march round it, and the computer uses it.
- **Real ground, done (#335, Dec 25):** battles outside cities are fought on real ground. Eleven real places, two of them new at Eric's word (Wrightwood and Swarthout Canyon), and 28 average squares cut from them for every other hex. Water and fords. A compass rose on the battle's map shows north, and settling takes the ground into account (both Eric, Dec 25).
- **How much ground matters (Eric, Dec 25: "Fine as it is").** In 3,840 battles, computer against computer, the ground moved who wins by about 5 in a hundred. Eric leaves the ground rules as they are.
- **Setting up your army, done (#124, #347, #348, Dec 25):** before a battle the player drags his units about in his own zone, turns and widens them and gives them formations, on desktop and phone. The computer does not react to it yet.
- **Next:** holding a pass from the campaign map, then map size with army size. Rules for cover wait: Eric has not been asked about them.

- **Terrain model (Eric, Dec 10):** a fixed set of average battle maps. Each hex is tagged with one or a few of them, and one loads when a battle happens there. A custom map is built only where a key geographic feature must be part of the battle (a river junction, for example). This replaces "the real terrain of the hex".
- **Deployment phase (Eric, Dec 12, #124):** before a battle starts, the player places his army inside a deployment zone, as in Rome: Total War 1, on desktop and phone. Attacker and defender zones come with campaign battles. Contract first, then Sim, then Render.
- **Map size and army size (Eric, Dec 10):** settings that change together, decided by playtest once campaign armies exist. Today's map is 1,500 m square with about 450 to 500 men a side. Bigger armies must still fit the phone performance gate, so the phone may field fewer men per unit rather than fewer units.

## Phase 5: AI factions and balance

**Active from Dec 25, 2026 (Eric), beside the other phases.** One Lead session has Phases 4 and 5, another has 3 and 6.

Invented factions with Eric's backstories, campaign AI (including fleets), long-run balance.

**Spirals (the Lead's draft, Eric can change it).** Same method as Phase 3: each ends with one preview and two or three questions, and the next starts after he answers. Each approved spiral counts one seventh.

| Spiral | Builds | Eric checks | Agents |
|---|---|---|---|
| 0. A war aim (#342) | Each faction wants one place, gathers its armies, attacks when it expects to win, and gives up when it cannot | Does an enemy come at you as if he meant it? Too hard or too easy? | Campaign, QA |
| 1. Battle AI | Uses its formations (#277) and does not throw a small army away (#266): both live. Open: light horse that reforms faster than heavy (#278) | Does the computer fight like somebody who wants to win? | Sim, QA |
| 2. War at sea | Fleets that carry armies, guard mouths and go for ports | Do you have to watch your coast? | Campaign, QA |
| 3. Four characters | Tallas, Almadena and Morivik each want different things and fight in their own way. The heirs and the opening moved to Phase 7 (Eric, Dec 28) | Can you tell who you are up against? | Campaign, Lore Keeper. Can go on beside Phase 7 |
| 4. Victory and defeat (#344; approved Dec 26, #381) | How a campaign is won and lost, with a screen for each. **Decided:** see "Victory and defeat" below | Did the end feel earned? Did you know how close you were? | Campaign, Interface, QA |
| 5. The long game (after Phase 7) | Ten years and more: how hard it is, and a player who runs away with it | Is year eight still worth playing? | Campaign, Interface, QA |
| 6. Balance (after Phase 7) | All four factions, all rosters, economy and traits, measured over many campaigns | Is every faction worth picking? | QA, Designer |

**What holds:** the computer pays the same costs and follows the same rules as the player. Today it knows where every army stands, which the player does not; whether it may is Eric's call.

### Victory and defeat: what Eric decided (Dec 26, #344)

- **You win by regions** when you hold 27 of the 54, your own seat among them, and at least one other faction is eliminated.
- **Or by your faction's own goal.** For Tallas that is the port at the Columbia mouth, its seat and 14 regions, all at the same time. The other three goals wait for the story.
- **Another faction is eliminated** when its seat has been captured and it has no general left in the field. Its cities then stand alone: they keep their garrisons, send out no armies, and anybody can take them.
- **You have lost** when you hold no capital and have no army left. Losing the seat alone does not end the campaign.
- **Computer factions do not win.** You lose only by being beaten.
- **After a win you may play on.** The Lead builds no last turn; Eric was not asked about one.

### Diplomacy (Eric, Dec 26, #378)

Eric asked for a diplomacy engine. The plan is in #378: truces, coin, passage for ships, and metal trade opened or closed. Two parts are live since Dec 26: a new campaign begins at peace, war has to be declared, and envoys carry truces (#384); coin, passage for ships, and envoys who come to you (#387). The last part is live since Dec 27 (#399): metal trade in treaties, and trade that runs thinner in a war. In a war only smugglers carry metal: a small load every fifth turn, at one and a half times the price.

### Campaign news (Eric, Dec 26, #382)

One log of everything the game tells you, by season, with buttons for war, movements, treaties, cities and trade, and for each faction. It is kept in every save. Eric, on the first version: "Keep it all in there." So nothing is left out: your own marches and orders, each new season, and why an order was refused. Live since Dec 27 (#389).

### Naval battles you fight yourself (Eric, Dec 26, #379)

Up to 20 squadrons a side, steered by drawing a course, with wind that matters as much as the oars. Settling a sea battle without playing it stays. An army aboard stays out of the fight and drowns with its ships. Four steps:

| Step | Builds | Where it is |
|---|---|---|
| 1. A test battle | Open water, wind, courses and rams | Live at `/naval` (#385) |
| 2. The whole fight | Boarding you can see on the decks, hooks and ropes that can be cut, fleets of any mix, masts and sails that move with the wind, fire, arrows and machines, tired rowers, flight, and a computer that fights back | Live (#396) |
| 3. In the campaign | Two fleets that meet can be fought at sea, and a settled battle goes about like a fought one | Live (#411, #412, #413) |
| 4. Coasts and harbors | The coast, narrows and harbors of the real map | Later |

Story direction (Eric, Dec 4): family succession inside the Valley, with the other three factions backing rival heirs. Eric picked the frame "The Fallen Empire" on Dec 10, and Basin's own goal is a sea port at the Columbia mouth. The heirs, leaders and history on his Notion pages are still Claude drafts. The Lore Keeper starts when Eric writes his own draft in `lore/`.

## Phase 6: Sound (in progress, 33%)

**Active from Dec 22, 2026, beside the other phases, under its own Lead session (Eric).** Battle and campaign effects, music and voices, in the spirit of Rome: Total War 1 with original content. The rules are in `CLAUDE.md`, "Sound (Phase 6)".

**Spiral development.** Each spiral ends with one preview and two or three questions for Eric. The next one starts after he answers. The dial counts each approved spiral as one sixth.

| Spiral | Builds | Eric decides | Can start |
|---|---|---|---|
| 0. Proof of sound (done, Dec 22: #245, #269) | Sound engine, volume and mute; one clash in the real battle that grows louder as you zoom in; a listening page with the same clash, 30 seconds of music and five voice lines, each made two or three ways | Which source wins for effects, music and voices? Does it work on his iPhone with the silent switch on and off? | Done |
| 1. Battle effects | Steel on shields, charges and hooves, marching feet (done early, #245), arrows and javelins, the wounded, routs, wind; a crowd from the drone view, single blows in first person | Do charges land harder than in the silent build? Can he hear a flank break before he sees it? | Approved and live Dec 25 (#338): the longer, deeper charge, and a unit that breaks all at once |
| 2. Battle music | Music that follows the fight: waiting, closing, fighting, victory, defeat; one set of instruments for each of today's two armies | Does it change at the right moments? Would he leave it on for an hour? | Next, now that the first part of 4 is live |
| 3. Battle voices | Units answer orders; warnings when a unit wavers, runs or loses its general; war cries | Are the lines right? Which ones wear thin? | After 2 |
| 4. Campaign map | First: music by season and faction, wind, sea, rivers and forest by place, armies on the march, buttons. Later: turns, cities, recruiting, messages | Does the map feel alive or busy? | First part live, with background music (#355, #360, Dec 25). Still to come: sounds for new towns, foundries and elites |
| 5. Four cultures, full mix | Music and voices for Tallas and Almadena, the general's speech before battle, one balancing pass over everything | Can he tell the four factions apart with his eyes shut? | Waits on the two missing rosters, his story drafts and the deployment phase (Phase 4) |

**Eric's decisions, Dec 22:** voices from free, open-source tools only, no paid service; soldiers speak English for orders and warnings, with war cries in each faction's older tongue (for example Latin for Aquilar, Gaulish for Morivik); sound gets its own review slot of one PR.

**What Spiral 0 settled (Eric, Dec 22):**

- **Effects:** recordings under a CC0 license (public domain), not sounds made in code.
- **Music:** both pieces are good enough to build on. Aquilar has Roman horns over a Spanish beat, Morivik has harp and drone, then war horns. Neither plays in a battle yet; that is Spiral 2.
- **Officer's voice:** Chatterbox, a free voice tool, speaking as a made-up hoarse, desperate officer. One voice for every officer line and for the war cry "Ad arma!". It goes into battles in Spiral 3.
- **March:** feet, clanking and a low murmur start when troops move and drop back when the lines meet.
- **iPhone:** sound works. The silent switch is meant to mute the game unless the player turns on "Play on silent". Eric has not rechecked the switch since that was changed.
- **How sound is checked:** tests measure how loud a sound is where the player hears it, not only that it plays. Three faults got past the first kind of check on the first day.

**Known risks:** no agent can hear, so only Eric can judge the result; his review time is shared with Phases 2 and 3; free voices may sound flat in a shout; an iPhone needs a tap before it plays sound and may mute it with the silent switch.

## Phase 7: The civil war

**Added by Eric on Dec 28, 2026 (#327),** under the Lead of Phases 4 and 5. The story of chapter one is Eric's version, in `lore/2026-12-28-chapter-one.md`. How to build it is in `docs/chapter-one-plan.md`.

Emperor Aurelan Veyra is dead. The player picks one of his three children, fights and bargains with the other two, and takes Gabriel. One sibling then goes into exile and leads a whole faction to war.

**Spirals.** Each ends with one preview and two or three questions, and the next starts after Eric answers. Each approved spiral counts one fifth.

| Spiral | Builds | Eric checks | Agents |
|---|---|---|---|
| 0. A divided Aquilar | First a change that nobody sees: who owns something and which people it belongs to become two things. Then seven sides, start positions and wars for each heir, a council that holds Gabriel and sends nobody out, banners you can tell apart | Do the three starts feel different? Is it a fair fight on turn one? | Lead, Campaign, Render, Interface |
| 1. The siblings | Envoys between heirs, terms on the field, promises, grudges shown by behavior, alliances | Did you see it coming when a sibling turned cold? | Campaign, Interface |
| 2. The council and Gabriel | Standing with the council, the vote, taking the city by force, Boran, the unpaid legion at Donner | Is talking your way in as good a game as storming it? | Campaign, Interface |
| 3. The hearth | The opening scenes, the letter, the walkout, the exile at the head of an outside faction | Does the first hour pull you in? Did the walkout feel earned? | Interface, Art, Campaign, Lore Keeper |
| 4. Holding the empire | What happens to conquered land, the cracks of ruling alone, the beaten exile, the end of the campaign | Did the father turn out to be right? | Campaign, Interface, QA |

**It is finished before Phase 5, spirals 5 and 6,** because a divided Aquilar changes the start positions that the long game and balance are measured on.

**Alliances (Eric, Dec 28):** an ally joins your war, but for now only between the heirs and their backers. This adds to #378.

**Open for Eric:** the parts of the story marked "proposed", the six questions at its end, and whether a beaten sibling counts as the one faction that has to be eliminated for a win. The Lead suggests that it does not. Nobody builds on a proposed part. Spirals 2 to 4 need his answers, spiral 0 does not.

## Later

Multiplayer battles (lockstep over the order log; the determinism gate must stay green the whole way), WebGPU on laptop Chrome. Eric is collecting ideas for multiplayer in #334: together or against each other, and how turns would work. Nothing is decided.

City views beyond the panel: a full screen with city art that changes as the city grows, then a 3D city to look around (Eric, Dec 22; growth options, not promised). The 3D city needs models for four cultures.

Real-time 3D naval battles, the thing Rome: Total War 1 lacked (Eric, Dec 10). **Moved up by Eric on Dec 26:** the plan is in #379, under the Lead of Phases 4 and 5. A first test battle is live at `/naval` (#385), and the steps are in "Phase 5". In a campaign sea battles stay headless until it is joined to it (Phase 3).

Moved out of Phase 1 (Eric, Dec 11): typing `src/sim/battle.ts` (#14), pulling back without wheeling the formation (#107), the art style toggle (#20) and the desktop layout (#63, now part of the last step of Phase 3).
