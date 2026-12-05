# Game map (low-res draft)

`docs/map/index.html` is a self-contained page showing the five-state campaign map: California, Oregon, Washington, Nevada and Idaho, with rivers, mountain ranges, passes and cities. Toggles add the faction homelands, Eric's river overrides and the ore sites. A Regions layer shows the Storyteller's region pitches once they exist. The Lead publishes it as a claude.ai artifact for Eric.

It is a reference sketch, not game data and not canon. Phase 2 (the data pipeline, `pipeline/` and `data/hex/`) replaces the hand-placed parts with real data.

## Rebuild

```
npm run map:build        # same as: node scripts/map/build.mjs
```

Never edit `docs/map/index.html` by hand. Edit these instead:

| File | What it holds |
|---|---|
| `scripts/map/build.mjs` | Loads the data, projects it, builds the region grid, inlines everything into the page |
| `scripts/map/template.html` | Page layout, styles and the map code |
| `scripts/map/features.mjs` | Hand-placed ranges, passes, cities, homelands, overrides and ore sites, as `[lat, lon]` |

## Sources

- State lines and coastline: `us-atlas` (U.S. Census Bureau cartographic boundaries).
- Rivers, lakes, Canada and Mexico: `sane-topojson` (Natural Earth, 1:50m). Natural Earth rivers carry no names at this scale, so river labels are placed by hand.
- Everything in `features.mjs`: placed by hand from general knowledge, approximate. QA should confirm any position before a game note relies on it (ROADMAP.md, Geography overrides, item 6).

## Regions layer: dropping in the Storyteller's pitch

The build looks for `lore/pitches/2026-12-05-regions.json`. If the file is missing, the Regions controls stay hidden. To test the layer without it, open the page with `?sample=1`, which shows a small fake sample marked "sample data".

To use a real pitch, put the file at that path and run `npm run map:build`. Shape:

```json
{
  "options": [
    {
      "id": "A",
      "title": "Short name for this option",
      "regions": [
        {
          "id": "short-slug",
          "name": "Region name",
          "capital": { "name": "Capital name", "real": "Real place it sits at, e.g. Sacramento, CA", "lat": 38.58, "lon": -121.49 },
          "faction": "valley | southland | cascadia | basin | neutral",
          "terrain": "One line",
          "resource": "One line",
          "why": "One line: where the name comes from and why the region matters"
        }
      ]
    }
  ]
}
```

- `options` may hold any number of options. Each becomes a button (its `id`, or A, B, C in order).
- `faction` picks the region's color. Unknown values draw as neutral grey.
- Borders are computed, not drawn. The five states are cut into cells of about 17 by 17 miles. Each cell joins the capital it can reach most cheaply, where entering a mountain cell costs three times as much, so borders tend to follow the ranges. A capital placed outside the five states snaps to the nearest cell inside them.
- If a pitch needs hand-drawn borders later, add an optional `cells` or polygon field per region and teach `drawRegions` in `template.html` to prefer it.
