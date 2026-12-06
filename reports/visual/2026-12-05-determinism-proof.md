# Visual determinism proof, 2026-12-05 (issue #67)

Build: `main` at 0631abf (after PR #69), `npm run build`. Chrome for Testing 158.0.8127.88 headless, SwiftShader software WebGL, Playwright 1.65.2, Node 22.23.5, 2 CPU cores. Seed 7. Tolerance: a pixel is changed if a channel differs by more than 2 of 255; a shot fails above 0 changed pixels (reasons in `README.md`).

Commands, run back to back on the same build:

```
npm run qa:visual -- main-a
npm run qa:visual -- main-b --compare main-a
npm run qa:visual -- main-c --compare main-b
npm run qa:visual -- shift1 --offset-ticks 1 --compare main-a
```

Each run took about 2 minutes for both sizes.

## Run 2 against run 1: PASS at both sizes

15 of 16 shots byte-identical. The desktop 360 s shot had 4 pixels off by 1 level (inside the tolerance), at (353, 866), (1085, 866), (1086, 866) and (1085, 874): the border of the unit-card panel, where HTML is blended over the 3D canvas.

| Shot | Result | Changed pixels | Any diff | Largest delta |
|---|---|---|---|---|
| phone-844x390-1-start | identical | 0 | 0 | 0 |
| phone-844x390-1b-start-screen | identical | 0 | 0 | 0 |
| phone-844x390-2-advance | identical | 0 | 0 | 0 |
| phone-844x390-3-contact | identical | 0 | 0 | 0 |
| phone-844x390-4-selected | identical | 0 | 0 | 0 |
| phone-844x390-5-formation | identical | 0 | 0 | 0 |
| phone-844x390-6-fullmap | identical | 0 | 0 | 0 |
| phone-844x390-7-late | identical | 0 | 0 | 0 |
| desktop-1440x900-1-start | identical | 0 | 0 | 0 |
| desktop-1440x900-1b-start-screen | identical | 0 | 0 | 0 |
| desktop-1440x900-2-advance | identical | 0 | 0 | 0 |
| desktop-1440x900-3-contact | identical | 0 | 0 | 0 |
| desktop-1440x900-4-selected | identical | 0 | 0 | 0 |
| desktop-1440x900-5-formation | identical | 0 | 0 | 0 |
| desktop-1440x900-6-fullmap | identical | 0 | 0 | 0 |
| desktop-1440x900-7-late | within tolerance | 0 | 4 | 1 |

## Run 3 against run 2: PASS at both sizes

All 16 shots byte-identical (0 differing pixels in every shot, phone and desktop).

## The compare catches a one-tick difference: FAIL, as it should

`--offset-ticks 1` takes every battle shot one tick (1/30 s) later. The start shots, taken before the battle, stay identical; every battle shot fails.

| Shot | Phone changed pixels (largest delta) | Desktop changed pixels (largest delta) |
|---|---|---|
| 1-start | 0, identical | 0, identical |
| 1b-start-screen | 0, identical | 0, identical |
| 2-advance | 28,054 (201) | 27,866 (217) |
| 3-contact | 11,963 (204) | 11,483 (202) |
| 4-selected | 11,963 (204) | 11,483 (202) |
| 5-formation | 11,707 (204) | 11,483 (202) |
| 6-fullmap | 1,061 (31) | 3,479 (92) |
| 7-late | 6,246 (176) | 4,977 (201) |

The smallest real difference seen (1,061 pixels on the phone full map) is more than 250 times the noise seen between identical runs (4 pixels, delta 1).

## What this does not prove

- Runs on another machine (a GitHub runner) were not compared with these local runs. SwiftShader may round differently on a different CPU. Refactor checks run both sides on one machine, so this does not affect them.
- One seed (7) only. Other seeds use the same code path.
- Same-build determinism says nothing about whether the game looks right. The shots themselves were looked at: the HUD, cards, formation menu and full map render at both sizes. On the phone the order bar and the card row scroll sideways (CSS overflow-x: auto); in `5-formation` the order bar is scrolled to the right because tapping Formation scrolls it into view first, as a finger would have to. Eric still has to judge how it looks and feels on his phone.

## Side finding

The HUD clock reads 0:59 at exactly tick 1800 (60 s) in `3-contact` at both sizes, and 0:20 at tick 600 and 6:00 at tick 10800. Battle time is a running sum of 1/30 s steps (`S.t += dt` in `src/sim/battle.ts`), which lands just under 60 after 1800 steps, and `fmtTime` in `src/render/hud/hud.ts` rounds down. Filed for Render as issue #74.
