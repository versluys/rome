Art agent's palettes, silhouettes and materials go here. Render code reads from this folder.

## What is here

| File | What it holds |
|---|---|
| `types.ts` | Shared types: color roles, silhouette parts, style options. No Babylon. |
| `palettes.ts` | Faction palettes for all four factions (option A, #121), per style: Valley, Cascadia, Southland, Basin. The River Republic army wears the Valley palette, the Highland Clans army Cascadia's. `FACTION_PALETTES[faction][style]` has every faction; `STYLES[id].factions` has the two armies. |
| `silhouettes.ts` | Soldier shapes as data, one per unit type: heavy infantry, warband, archers, skirmishers, line cavalry, captain's guard, and the v1 roster units River Marines (`rr_marine`), Torcbearers (`hc_torc`), Citizen Horse (`rr_horse`) and Clan Riders (`hc_riders`). The guards' roster keys `rr_legate` and `hc_hearth` draw the captain. |
| `styles.ts` | The style options for Eric: sandbox (baseline), A bold flat, B painted low-poly, C tabletop miniatures. |
| `build.ts` | `buildSoldierMesh()`: turns a silhouette and a style into one merged Babylon mesh with vertex colors and baked outlines, ready for thin instances. |
| `scene.ts` | Terrain colors, sky, fog and lights for a style. |
| `banner.ts` | Unit banners on a 2D canvas. Faction is told by shape (square with a fringe, or swallowtail) as well as color. Field, trim border and foot band, icon in the emblem ink. |
| `colorblind.ts` | Color-vision simulation (Machado 2009) and CIEDE2000 color distance. |
| `palettes.test.ts` | Unit test: every lead color at least 20 CIEDE2000 from the grass of every style and from each other, under normal vision, deuteranopia and protanopia. |
| `index.ts` | The public surface. Render imports from here only. |
| `preview/` | A standalone preview page and screenshot script. Not part of the game build. |
| `hero/` | The art north star (issue #73): four high-detail soldiers modelled in code, with their own preview page. Not part of the game build. See below. |

## The north star soldiers (`hero/`)

Four hero models, one per faction: the Valley's heavy infantryman (River Republic), Cascadia's Torcbearer
(Highland Clans), a Southland armoured guardsman and a Basin Ward Shield. All are built procedurally with
Babylon.js at about 500,000 triangles each, and nearly 1,000,000 for Cascadia, whose furs are drawn hair by hair. They are the target look for unit design,
not battle meshes.

| File | What it holds |
|---|---|
| `geom.ts` | Parametric surfaces with analytic-style normals, transforms, splines, and `isoMesh()`, which skins a distance field. No Babylon. |
| `body.ts` | The body: a signed distance field for draping clothes, and the skin (face, eyes, ears, limbs, shoes). Each arm and its gripping hand are one distance field, `flesh()`, so muscles and knuckles have no joins; `round()` wraps sleeves, guards and rings on it. `heroic()` widens a pose's shoulders to suit the broad torso. |
| `kit.ts` | Garment and armour builders: skirts with folds, sleeves, scales, shoulder plates cast onto the body, helmet bowls. |
| `parts.ts` | Greaves, beards, cheek guards, the hanging cloak, pelts and scabbards, shared by the soldiers. |
| `republic.ts`, `clans.ts`, `southland.ts`, `basin.ts` | The four soldiers: pose and kit. `build*(detail)` returns a headless `Model`; `detail` below 1 gives the lower levels of detail. |
| `textures.ts`, `materials.ts` | Procedural PBR textures (albedo, normal, occlusion-roughness-metal) and the materials. Nothing is downloaded. |
| `stage.ts` | A late-afternoon HDR sky computed in code (image-based lighting with softboxes), sun with soft shadows, rim light, post effects. |
| `index.html`, `hero.ts` | The preview page: orbit and zoom (mouse or touch), faction switch, wireframe, level of detail, today's battle soldier for comparison. |
| `capture.ts` | Screenshots at 1440 x 900 and 844 x 390 into `assets/north-star/`. |

```
npm run dev   # then open /src/render/style/hero/index.html
npx tsx src/render/style/hero/capture.ts                      # all screenshots into assets/north-star/
npx tsx src/render/style/hero/capture.ts /tmp/out desktop-both # one shot
                              # add &cam=x,y,z,h,a,b to the page URL for a close-up from anywhere
```

## How Render uses it

`activeStyle()` reads `?style=flat|painted|miniature` from the URL and falls back to `DEFAULT_STYLE`
(`sandbox` until Eric picks). Render then calls `buildSoldierMesh(scene, style, type, side, { cls, pose })`
in place of its own soldier builder, `groundColor()` for terrain vertex colors, `applySceneStyle()` for sky
and lights, and `drawBanner()` for unit banners. Unknown unit types fall back by class, so new units
(`cav`, for example) draw something sensible before they get their own silhouette.

## Checking the look

```
npx tsx src/render/style/preview/report.ts                 # color-vision distance tables, all four factions at the end
npx tsx src/render/style/preview/capture.ts                # screenshots into assets/style-options/
npx tsx src/render/style/preview/capture.ts /tmp/out flat  # one style, somewhere else
npx tsx src/render/style/preview/capture.ts assets/v1-roster sandbox,flat,painted,miniature v1   # v1 roster (#33)
```

The v1 roster keys are not in `src/data/` yet (#31), so the `v1` mode draws them in the preview only:
a `roster` lineup with each faction's units side by side, and the battle shots with the left-hand line
unit of each army drawn as Marines or Torcbearers and the faction cavalry hand-placed on the right wing.
`before=1` draws the same scene with the class fallback these keys got before #33.

The preview runs the real sim to the same moments as `npm run qa:visual`, with the game's default camera
at 844 x 390. The sim has no cavalry yet, so the preview places one cavalry block by hand on each army's
left wing.

## Battle troops (`troops/`, #201)

The soldiers in the battle, in the North Star style. `roster.ts` describes every figure the four factions field, `men.ts` and `horse.ts` model them with the hero kit in `hero/` (`gear.ts` holds what only Tallas and Almadena wear), and `paint.ts` colors them. They are baked offline:

```
npx tsx src/render/style/troops/bake.mts    # writes assets/troops/troops.bin; commit the result
npm run dev                                 # then open /src/render/style/troops/index.html for a lineup
```

The bake puts color, gloss and ambient shading into the vertices and makes three levels of detail with meshoptimizer (a mesh simplifier): about 12,000, 2,400 and 560 triangles on foot, 17,000, 3,800 and 960 mounted. `load.ts` loads the file in the game and holds the material. `src/render/soldiers/crowd.ts` picks the level for each man. If the file does not load, the battle uses the box figures.

`figureFor(type, class, side, faction)` picks the figure. With a faction it always answers with that faction's own man; without one it goes by side, as it did before #284. An entry with `like` is another figure in new colors: the shared archers and skirmishers of Tallas and Almadena store only their colors.

```
npx tsx src/render/style/troops/capture.ts  # the lineups of Tallas and Almadena and the view from the battle camera
/src/render/style/troops/index.html?faction=basin
/src/render/style/troops/index.html?field=basin,southland&fov=0.38
```

The `field` view puts whole blocks at the battle camera's own angle and distance. Judge a new unit there first: if it looks like its neighbor from behind at 115 m, change its hat, its shield or its horse before its details.

### How they move (#207)

`rig.ts` is the skeleton: 17 bones for a man, 17 more for a horse, and which bones pull each point of the model. `motion.ts` holds every motion as joint targets: strides at 13 speeds, horse gaits (walk, trot, canter, gallop) at 12, strikes, a block, the javelin throw, the bow draw, four deaths on foot, two in the saddle, and getting up. They are worked out when the game loads and handed to the graphics chip as one texture per figure; `load.ts` has the shader that bends the figure. Add or change a motion there and look at it as a strip:

```
/src/render/style/troops/index.html?ids=heavy&do=strikeA&n=8&yaw=1.57&a=-1.57&r=6
/src/render/style/troops/index.html?ids=rr_horse&do=walk:8.5&n=6&gap=3&yaw=1.57&a=-1.57&r=10
```

New geometry needs a body part (`m.at('armR')`) before it is built, and a new bake. `src/render/soldiers/mover.ts` decides which motion each man plays, from the sim's speeds and timers. `mire.ts`, `pools.ts` and `bits.ts` draw mud, blood on the ground, and what flies.

The Legionary (`heavy`), Torcbearer (`hc_torc`), Ward Shield (`cl_ward`) and Sun Axe (`al_axe`) are Art's hero soldiers (`hero/republic.ts`, `hero/clans.ts`, `hero/basin.ts`, `hero/southland.ts`) at battle weight. Every man shares their body and `heroic()` build. The pelt and fur boots are a few hundred thick tufts instead of ten thousand hairs. When a hero changes, bring it over in `men.ts` and `paint.ts` and bake again.

### Horse tails (#359)

`horseTail()` in `horse.ts` builds the tail for each level of detail on its own, and the baker hangs it on after the figure is simplified, so a new tail moves no other point of horse or man. Do not bake the Legate (`rr_legate`) in full without looking at him: today's sources give him a silver breast, his file has a bronze one. `npx tsx src/render/style/troops/bake.mts --tail rr_legate` changes only his horse's tail.

### The elites (#359)

Long Bolts (`rr_bolts`), Whistling Bows (`ta_whistle`), Sealed Men (`al_sealed`) and the Mourned (`hc_mourned`). `elite.ts` holds what only they wear and carry. `levels: true` in the roster builds them anew for each level of detail, with the bow, the club or the machine thicker in the far ones, so that they can be told apart at 115 m.

- **Sealed Men** are the only figure with `mirror`: the shader gives them a bright sky and a dark ground to reflect. Do not give it to another unit, it is their sign.
- **The Mourned** have `loose`: each stands and faces a little off his place in the ranks. The view does that, the sim does not know.
- **Long Bolts** carry four bones more, for the machine. `src/render/soldiers/crew.ts` decides when it is carried, set down, wound and shot. It follows `rested` of the unit if the sim gives it.
- **Whistling Bows** have seven shots (`SHOTS` in `motion.ts`), one for each way an arrow can go from a horse. `mover.ts` picks the nearest and lets the horse keep its way. `src/render/soldiers/whistle.ts` draws the arrow the sim marks with `whistle`.

`elite-sign.ts` is the one sign for all four, a wreath: `ELITE_ICON` for a card, used like `KIT_ICON`, and `drawEliteSign()` for a flag. In a battle it stands as a gold crest on top of the unit's flag (`src/render/soldiers/banners.ts`) and on the cards and lists (`src/render/hud/elite-mark.ts`).

## Warships (`ships/`, #316)

One ship per navy: the Span Galley (Aquilar, `valley`), the Sunbeak (Almadena, `southland`) and the Fin Boat (Morivik, `cascadia`). Tallas has none, so `shipFor('basin')` is null. `src/render/map/layers/ship-model.ts` draws them on the campaign map.

- `fleet.ts` is the catalog: names, sizes, the triangle budgets, and `shipPose()`, which works out where every piece of a ship is.
- `build.ts` models the ships in code, in metres, with the bow to +z and the waterline at y = 0. The colors sit in the vertices.
- `sail.ts` paints the sails with the devices from the factions' own shields.
- `load.ts` turns them into meshes and materials. There is no file to download: a ship takes a few milliseconds to build.

```
npx tsx src/render/style/ships/capture.ts   # the screenshots in assets/ships/
/src/render/style/ships/index.html          # they row; add ids=, lod=, a=, b=, r=, yaw=, bridge=1
/src/render/style/ships/index.html?map=1&px=60   # squadrons as the campaign map would show them, 60 pixels a ship
```

A ship is at most 8,000 triangles close up, 3,000 at the middle level and 650 on the campaign map. It has up to five pieces that move on their own: the hull, a bank of oars on each side, the sail, and the boarding bridge. Each piece is one mesh for all the ships of a navy, so a fleet of any size costs four or five draw calls a navy.

Damage (#319). `hurt.ts` has the tools: cloth cut along a ragged line, holes, scorched wood, broken spars. It is all in the shapes, so a hurt ship uses the same materials and pictures as a whole one, and nothing is loaded or compiled when a ship is hit. A whole ship is the ship of #316 to the last number, and a test holds that.

- `shipMeshes(scene, id, lod, { wear: wearOf(hull) })` gives the shapes: whole, damaged (hull under 90) or wrecked (50 or less). Add `struck: true` for a ship that is taken.
- `shipPose(id, { ..., hull, lean, sink, strike }, out)`: `hull` sets how low she lies and how far she leans, `sink` runs from 0 afloat to 1 gone, `strike` from 0 sail set to 1 sail on the deck.
- `shipMeshes(scene, id, lod, { faction })`, `sailMaterial(scene, id, faction)` and `marineMesh(scene, lod, faction)` paint a ship and her marines for whoever owns her (Eric, Dec 27): two colors and the device on the sail. Left out, she wears the colors of the people who build her. The shape never changes. On the preview page: `faction=valley`.
- `prizeFlag(scene, winner)` and `flagPose()` hoist the winner's colors on a ship he has taken.
- `waterline(scene)` hides what is under the water. The campaign map draws its figures over the map, so the sea there cannot do it.
- `film.ts` has the blows, each driven by a number from 0 to 1: `ramming()` (the Sunbeak, with the ship it hits), `boarding()` with `marinesOver()` (the Span Galley, her bridge and her marines) and `finTurn()`. They only say where the ships are; `load.ts` hands them on.

```
/src/render/style/ships/index.html?map=1&sheet=wear&over=1   # every state of every navy, as the map draws them
/src/render/style/ships/index.html?hull=35                   # also sink=, strike=, flag=valley, lean=-1
/src/render/style/ships/index.html?act=board&on=sunbeak       # a blow, playing; also act=ram, act=turn, side=-1, p=0.5, steps=6
```

## The siege (`siege/`, #373)

The ram, the sappers' roof, their heap of earth and the shut gate, built and painted in code. Nothing is downloaded. `src/render/siege/props.ts` says how they move, burn, break and fall; this folder says what they look like.

- `solid.ts` builds the shapes: timbers with cut edges, planks with splintered ends, ropes, studs, sheets. Every corner carries the number of the **piece** it belongs to.
- `pieces.ts` draws one `Solid` as one mesh. A small table on the graphics chip holds each piece's place and turn, and how burnt, battered and hot it is. So the ram with its wheels, trunk and ropes is one draw call, and so is the gate with its 269 timbers. The shine is that of the soldiers' metal.
- `paint.ts` paints the nine materials: wood, cut wood, two hides, hammered metal, rope, wicker, clay and cloth. A new one needs its name in `MAT`.
- `ram.ts`, `roof.ts`, `spoil.ts` and `gate.ts` are the models. Sizes come from `ENGINE` and `GATE` in `props.ts`, because the rules of the battle depend on them.

```
/src/render/style/siege/index.html?show=ram&play=1          # also roof, gate, or several: show=ram,roof
/src/render/style/siege/index.html?show=ram&char=0.5&hot=1  # burning; heap=1 is what is left
/src/render/style/siege/index.html?show=gate&wear=0.7       # also shake=, open=, fallen= (seconds)
```

The ram has about 25,000 triangles, the roof 10,000, the gate 19,000, the heap 2,000.
