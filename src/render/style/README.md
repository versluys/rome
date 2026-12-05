Art agent's palettes, silhouettes and materials go here. Render code reads from this folder.

## What is here

| File | What it holds |
|---|---|
| `types.ts` | Shared types: color roles, silhouette parts, style options. No Babylon. |
| `palettes.ts` | Faction palettes for River Republic and Highland Clans, per style. |
| `silhouettes.ts` | Soldier shapes as data, one per unit type: heavy infantry, warband, archers, skirmishers, line cavalry, captain's guard. |
| `styles.ts` | The style options for Eric: sandbox (baseline), A bold flat, B painted low-poly, C tabletop miniatures. |
| `build.ts` | `buildSoldierMesh()`: turns a silhouette and a style into one merged Babylon mesh with vertex colors and baked outlines, ready for thin instances. |
| `scene.ts` | Terrain colors, sky, fog and lights for a style. |
| `banner.ts` | Unit banners on a 2D canvas. Faction is told by shape (square with a fringe, or swallowtail) as well as color. |
| `colorblind.ts` | Color-vision simulation (Machado 2009) and CIEDE2000 color distance. |
| `index.ts` | The public surface. Render imports from here only. |
| `preview/` | A standalone preview page and screenshot script. Not part of the game build. |

## How Render uses it

`activeStyle()` reads `?style=flat|painted|miniature` from the URL and falls back to `DEFAULT_STYLE`
(`sandbox` until Eric picks). Render then calls `buildSoldierMesh(scene, style, type, side, { cls, pose })`
in place of its own soldier builder, `groundColor()` for terrain vertex colors, `applySceneStyle()` for sky
and lights, and `drawBanner()` for unit banners. Unknown unit types fall back by class, so new units
(`cav`, for example) draw something sensible before they get their own silhouette.

## Checking the look

```
npx tsx src/render/style/preview/report.ts                 # color-vision distance table
npx tsx src/render/style/preview/capture.ts                # screenshots into assets/style-options/
npx tsx src/render/style/preview/capture.ts /tmp/out flat  # one style, somewhere else
```

The preview runs the real sim to the same moments as `npm run qa:visual`, with the game's default camera
at 844 x 390. The sim has no cavalry yet, so the preview places one cavalry block by hand on each army's
left wing.
