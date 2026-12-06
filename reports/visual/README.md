# Visual QA

Screenshot runs land here as `reports/visual/<label>/` and are uploaded as CI artifacts, not committed. Files directly in this folder (this README and the dated proof reports) are committed.

## What a run does

`npm run build && npm run qa:visual -- <label>` serves `dist/`, opens it in headless Chromium with software WebGL (SwiftShader, no GPU), and plays one AI-vs-AI battle with seed 7 at two sizes:

- phone: 844 x 390 at 2x, touch. Buttons and unit cards are tapped.
- desktop: 1440 x 900 at 1x, mouse. Buttons and unit cards are clicked.

Each size gets eight shots, named `<size>-<WxH>-<shot>.png`:

| Shot | Sim tick | What it shows |
|---|---|---|
| 1-start | 0 | start screen with the playtest briefing card |
| 1b-start-screen | 0 | start screen after "Got it" |
| 2-advance | 600 (20 s) | armies advancing |
| 3-contact | 1800 (60 s) | first contact |
| 4-selected | 1800 | first live unit card selected, order buttons showing |
| 5-formation | 1800 | a second card selected and the formation menu open |
| 6-fullmap | 1800 | the full battlefield map |
| 7-late | 10800 (360 s) | the field late in the battle, or the end screen if it ended sooner |

`result.json` records the exact tick and battle time of every shot.

## Why two runs give identical pictures

Issue #67 found 5,500 to 69,000 changed pixels per shot between two runs of the same build. That came from a random seed and wall-clock timing. The script now removes every source of chance:

1. The battle seed is fixed with the page's `?seed=` parameter. `Math.random` is replaced with a seeded generator before the page loads, so the trees around the field are the same every run.
2. The page runs on Playwright's fake clock, paused. Nothing in the page moves unless the script advances the clock, and every frame gets a fixed time step. Toasts, the event log, the order marker and the minimap all run on script time.
3. The game is paused right after "Watch AI vs AI". The script steps the sim itself, one `SIM.step(SIM.DT)` at a time, to the exact tick of each shot. For the last 15 ticks (half a second) before a shot it draws a frame per tick, so soldiers who die just before the shot are mid-fall exactly as a player would see them.
4. The browser reports that the user prefers reduced motion, which turns off the page's CSS transitions and animations (those run on real time, not the fake clock).

No hook in the game was needed: the script uses the existing `window.__battle` debug hook (`S`, `SIM`) and the real buttons.

## Compare mode

```
npm run qa:visual -- <label> --compare <baseline-label>
```

After the run, every shot is compared pixel by pixel with `reports/visual/<baseline-label>/`. The run writes `compare-vs-<baseline>.md` and `.json` into its own folder and, for every shot with any differing pixel, a diff image in `diff-vs-<baseline>/` (red: changed, yellow: differs but under the threshold, grey: identical). It exits 1 if any shot fails, if a shot is missing on either side, or if the run itself had page errors.

Options:

| Option | Default | Meaning |
|---|---|---|
| `--seed <n>` | 7 | battle seed |
| `--threshold <levels>` | 2 | a pixel counts as changed when any channel differs by more than this (0 to 255) |
| `--max-changed <pixels>` | 0 | a shot fails when more pixels than this are changed |
| `--offset-ticks <n>` | 0 | take every battle shot n ticks later; only for checking that the compare catches a real difference |

### Tolerance and why

A shot fails if **any** pixel differs by more than **2 of 255** in any channel. That is the whole tolerance: no changed pixels are allowed above it.

- Three back-to-back runs of `main` on 2026-12-05 (run 2 against run 1, run 3 against run 2) were byte-identical in 31 of 32 shot pairs. The one exception was 4 pixels in the desktop 360 s shot, each off by 1 level, on the border of the semi-transparent unit-card panel where the browser blends HTML over the 3D canvas. That is compositor rounding, not game content.
- A one-tick difference (1/30 s of battle) changes 1,061 to 28,054 pixels per battle shot, with deltas up to 217 (see `2026-12-05-determinism-proof.md`). Any real change to soldiers, terrain, HUD text or layout moves pixels far more than 2 levels.
- What the threshold could hide: a color change of 1 or 2 levels everywhere. The compare table still reports "Any diff" (every pixel that differs at all) and the largest delta, so such a change shows up as `within tolerance` with a non-zero count. Per the QA rules, any non-zero count is reported to the Lead, never waved through.
- Runs on different machines (for example a CI artifact against a local run) may differ more, because SwiftShader can round differently on other CPUs. The refactor check below runs both sides on the same machine. If you must compare across machines, raise `--max-changed` and say so in the report.

## Checking a refactor PR

Both runs on the same machine, same seed:

```
git checkout origin/main && npm ci && npm run build
npm run qa:visual -- main-for-pr-<n>
git checkout <pr-branch> && npm ci && npm run build
npm run qa:visual -- pr-<n> --compare main-for-pr-<n>
```

Then post the table from `reports/visual/pr-<n>/compare-vs-main-for-pr-<n>.md` on the PR, with one line per size saying whether the shots match. Look at every diff image.

Things that legitimately change the shots and are not a refactor failure, but must still be reported: a different `docs/playtest/questions.json` (the briefing card in `1-start` and the strip at the top), or a build with a different `VITE_PR` (the briefing plan is picked per PR). Compare the 1-start shots with that in mind.
