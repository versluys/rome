# The page and scripts behind the pictures

Work files of the Unit Designer for [siege-options.md](../../siege-options.md). They are not part of the game, nothing builds or tests them, and they do not run from this folder. They were made on commit `76bb51b` of `agent/lead/359-elites`.

To run them, in a scratch copy of that commit:

1. Copy this folder to `src/siege/`.
2. Apply `crew.patch` and run `npx tsx src/render/style/troops/bake.mts crew_v crew_c crew_b crew_s`. That makes the four crews: the game's figures without weapons.
3. `npx tsx src/siege/shoot.ts out 'fall=scene=fall@1400x788'`. It expects Google Chrome on a Mac. The scenes are listed in `stage.ts`: ram, treb, tower, sappers, fall, way1, way2, way3, rope, small, looks.

| File | What it is |
|---|---|
| `geo.ts` | The rough machines, from beams, wheels and hides |
| `stage.ts` | The scenes |
| `measure.ts`, `flank.ts` | A gate that is shut for a while, and a hole from the start |
| `late.ts`, `far.ts` | A hole that opens in the middle of the battle: behind the garrison's line, and where nobody stands |

Do not commit the four crews to the game from here. Art makes its own.
