# Spiral 1: battle effects (#272)

Eleven cues, 47 files, and two pairs on the listening page. Together they take 1.7 MB of the 2 MB allowed. No agent can hear. Everything here is a measurement or a design choice, and only Eric can say whether it sounds right.

## Rebuild it

```
pip install -r scripts/audio/requirements.txt      # and ffmpeg with its rubberband filter
python scripts/audio/build.py <target> --cache <dir>
```

| Target | What it does |
|---|---|
| `battle` | builds the eleven cues and the two pairs. Needs Freesound, so it runs in the `audio-build` workflow, about 7 minutes |
| `battle-try` | the same into the cache only, with every measurement in the log. Use it to change a cue without committing tries |
| `look` | measures candidate recordings, about 25 minutes for the list in `look.py` |
| `check` | measures the files on disk and fails if one leaves the contract. Runs anywhere |

The recipes are in `scripts/audio/battle.py`. `SPEC` at its top holds the contract: how many files, lengths, loudness, and the least energy a phone can play. `check` reads it from there.

## What each cue is made of

Every recording is CC0 from Freesound or the VCSL library. The build reads each Freesound page and stops if it no longer says CC0. Every file is pinned by checksum. Nothing is made from nothing in code. Files the game places left or right are mono. The three loops are stereo.

- **`charge.hit`** (5). In the first 35 thousandths of a second: a body thrown against a door, a door slammed open, a heavy fall on dirt, a bass drum, two planks and four shields. Then blocks of wood crash down and 22 smaller blows follow, as the ranks behind run in. A few men's breath is knocked out under it. Hooves plunge on over it, and a horse cries out: version B, the one Eric picked.
- **`charge.roar`** (4). Three shouts recorded at a re-enactment of the Battle of Hastings, copied 26 times at different pitches. A rugby crowd from Gloucester lies behind, lowered. A few men are close by.
- **`rout.break`** (4). Scrap metal, planks and shields go down in the first tenth of a second and keep falling for about a second. Over them two recordings of frightened crowds and six men cry out. Each voice climbs 2 to 5.5 half-steps in under a second, where the charge keeps its pitch.
- **`rout.crowd`** (loop). Ninety men out of step on grass and dirt, about three steps a second each, with gear knocking. A frightened crowd is cut into pieces of 0.28 to 0.5 seconds, lowered and shuffled. About once a second one man cries out farther off.
- **`hooves.run`** (loop). A dozen horses in one recording and six at Palmyra in another, cut into pieces of 1 to 2.4 seconds and laid three deep. Buckles and gear shake over them.
- **`pain.near`** (9). One cry each, by six men. All are under 0.9 seconds.
- **`bow.loose`** (5). Six to eight single bow shots within a fifth of a second, about half of them a real longbow, and arrows leaving.
- **`arrow.pass`** (5). Arrows recorded in flight, and swung bamboo sticks. The pitch falls as each goes by.
- **`arrow.hit`** (8). 1 to 4 go into earth: arrows into a target with a step on dirt. 5 to 8 go into a shield: arrow strikes with struck wood.
- **`javelin.throw`** (4). A grunt, then a swung stick and an arrow's flight.
- **`wind.field`** (loop). The steadiest stretches of wind in tall dry grass in Arizona, desert grass in Chile, and dry stalks. The slow swells are mostly evened out. The three pages mention no birds.

## The two choices

Eric answered on Dec 25: B for the charge, A for the break. The cues hold those. Both pairs left the listening page with #340, and `battle` no longer builds them.

- **`charge-1`.** Hooves and a shout, then the blow, then two more blows alone. A is one heavy blow of wood and shields. B is longer and deeper, with hooves plunging on and a horse's cry.
- **`break-1`.** A unit gives way twice inside the noise of the clash, which steps back for a moment. In A the whole unit cries out at once. In B one man cries out first and the rest follow about a third of a second later.

**Eric's choice, Dec 25 (#338): B for the charge, A for the break.** `PICK` in `battle.py` says so. The target `charge` builds only the blow, so the other files stay as he heard them.
To change a choice, change `PICK` in `battle.py` and run `battle` again.

## Measurements

Taken from the finished files with ffmpeg's ebur128 meter. "Phone" is the share of energy from 500 Hz to 4 kHz. "Front" is the share of energy in the first 0.4 seconds. "Over the clash" compares the first half second of the file with the `clash.crowd` loop, each at the level of its file, in the bands 500 to 1000 Hz, 1 to 2 kHz and 2 to 4 kHz. The game sets its own levels on top.

| File | Seconds | LUFS | Peak, dBTP | Phone, % | Front, % | Over the clash, dB |
|---|---|---|---|---|---|---|
| hooves-run.mp3 | 14.25 | -20.0 | -9.8 | 82 |  |  |
| charge-hit-1.mp3 | 1.22 | -16.0 | -5.9 | 58 | 77 | +7, +9, +8 |
| charge-hit-2.mp3 | 1.21 | -16.0 | -6.7 | 75 | 74 | +7, +10, +9 |
| charge-hit-3.mp3 | 1.35 | -16.0 | -6.7 | 73 | 76 | +6, +10, +10 |
| charge-hit-4.mp3 | 1.19 | -16.0 | -5.5 | 66 | 83 | +8, +10, +10 |
| charge-hit-5.mp3 | 1.20 | -16.0 | -7.3 | 68 | 75 | +7, +9, +8 |
| charge-roar-1.mp3 | 2.70 | -19.0 | -11.3 | 95 | 20 | +5, +6, +2 |
| charge-roar-2.mp3 | 2.00 | -19.0 | -11.6 | 94 | 27 | +5, +6, +1 |
| charge-roar-3.mp3 | 2.90 | -19.0 | -11.0 | 95 | 20 | +5, +6, +1 |
| charge-roar-4.mp3 | 2.70 | -19.0 | -11.2 | 95 | 19 | +5, +6, +1 |
| bow-loose-1.mp3 | 0.70 | -20.0 | -6.5 | 57 | 97 | +2, +4, +5 |
| bow-loose-2.mp3 | 0.60 | -20.0 | -7.0 | 58 | 99 | +1, +3, +5 |
| bow-loose-3.mp3 | 0.74 | -20.0 | -6.4 | 65 | 95 | +2, +4, +6 |
| bow-loose-4.mp3 | 0.74 | -20.0 | -6.5 | 59 | 97 | +3, +4, +5 |
| bow-loose-5.mp3 | 0.71 | -20.0 | -7.3 | 71 | 96 | +2, +4, +5 |
| arrow-pass-1.mp3 | 0.58 | -22.0 | -4.8 | 72 | 100 | +2, -3, -6 |
| arrow-pass-2.mp3 | 0.56 | -22.0 | -7.5 | 57 | 99 | -8, -4, +2 |
| arrow-pass-3.mp3 | 0.48 | -22.0 | -5.5 | 67 | 100 | +3, -5, -8 |
| arrow-pass-4.mp3 | 0.46 | -22.0 | -5.4 | 94 | 100 | +3, -2, -8 |
| arrow-pass-5.mp3 | 0.62 | -22.1 | -7.6 | 74 | 96 | -10, -4, +4 |
| arrow-hit-1.mp3 | 0.46 | -20.0 | -5.1 | 68 | 100 | +1, +1, +1 |
| arrow-hit-2.mp3 | 0.46 | -20.0 | -5.3 | 64 | 100 | +1, +1, +0 |
| arrow-hit-3.mp3 | 0.46 | -20.1 | -5.2 | 64 | 100 | +1, +1, +1 |
| arrow-hit-4.mp3 | 0.46 | -20.0 | -5.1 | 60 | 100 | +1, +1, +1 |
| arrow-hit-5.mp3 | 0.46 | -19.9 | -3.5 | 79 | 100 | -1, +2, +1 |
| arrow-hit-6.mp3 | 0.46 | -20.1 | -5.6 | 71 | 100 | -5, +0, +2 |
| arrow-hit-7.mp3 | 0.46 | -20.0 | -4.5 | 61 | 100 | -1, +3, -1 |
| arrow-hit-8.mp3 | 0.46 | -20.0 | -4.6 | 84 | 100 | +1, +2, -0 |
| javelin-throw-1.mp3 | 0.64 | -21.0 | -6.2 | 74 | 99 | +7, +3, -5 |
| javelin-throw-2.mp3 | 0.68 | -21.0 | -8.1 | 67 | 97 | +2, +3, -2 |
| javelin-throw-3.mp3 | 0.59 | -21.0 | -8.6 | 71 | 99 | +5, -2, -6 |
| javelin-throw-4.mp3 | 0.62 | -21.0 | -7.4 | 61 | 98 | +4, +2, -1 |
| pain-near-1.mp3 | 0.48 | -20.0 | -9.5 | 89 | 100 | -0, +3, +2 |
| pain-near-2.mp3 | 0.86 | -20.0 | -10.5 | 100 | 77 | +1, +8, +0 |
| pain-near-3.mp3 | 0.46 | -20.0 | -8.5 | 99 | 100 | -3, +5, +1 |
| pain-near-4.mp3 | 0.62 | -20.0 | -10.2 | 97 | 99 | +5, +4, -4 |
| pain-near-5.mp3 | 0.46 | -20.1 | -7.7 | 80 | 100 | +4, -0, -0 |
| pain-near-6.mp3 | 0.85 | -20.0 | -11.8 | 99 | 57 | +2, +5, +2 |
| pain-near-7.mp3 | 0.77 | -19.9 | -11.7 | 100 | 71 | +1, +6, -1 |
| pain-near-8.mp3 | 0.75 | -20.0 | -8.9 | 99 | 93 | +5, +6, -4 |
| pain-near-9.mp3 | 0.49 | -20.1 | -10.1 | 99 | 100 | -5, +4, +2 |
| rout-break-1.mp3 | 2.80 | -18.0 | -10.0 | 86 | 35 | +6, +7, +7 |
| rout-break-2.mp3 | 2.30 | -18.0 | -9.5 | 90 | 37 | +4, +7, +9 |
| rout-break-3.mp3 | 2.70 | -18.0 | -9.7 | 87 | 39 | +5, +7, +9 |
| rout-break-4.mp3 | 2.80 | -18.0 | -9.5 | 89 | 38 | +5, +8, +9 |
| rout-crowd.mp3 | 14.25 | -20.0 | -12.2 | 84 |  |  |
| wind-field.mp3 | 24.25 | -26.0 | -16.0 | 82 |  |  |

The four files on the listening page are 7 seconds each, -18.0 LUFS, with peaks from -7.6 to -5.3 dBTP.

**Against version B,** first file of each:

| | Front, % | Phone, % | Over the clash, dB |
|---|---|---|---|
| `charge.hit` A | 85 | 69 | +7, +10, +9 |
| `charge.hit` B | 77 | 58 | +7, +9, +8 |
| `rout.break` A | 35 | 86 | +6, +7, +7 |
| `rout.break` B | 35 | 85 | +5, +7, +7 |

### How the loops join

Checked by repeating in Python what `src/audio/loop.ts` does, with and without 0.05 seconds of silence at each end. Both ways give the same numbers. "Step" is the jump at the join against a usual step from one sample to the next.

| Loop | Plays, s | Step | Level change at the join, dB | Usual change inside, dB |
|---|---|---|---|---|
| hooves-run | 14.0 | 0.73 | -0.8 | 1.6 |
| rout-crowd | 14.0 | 0.08 | +0.3 | 0.8 |
| wind-field | 24.0 | 0.78 | -0.1 | 0.5 |

Like the march, the loops are 0.25 seconds longer than they play. If FOLD changes in `loop.ts`, change it in `march.py` too.

### Words

An open speech recognizer, told to expect English, listened to every file with voices except the listening pairs. In the finished `rout.crowd`, `charge.roar` and `rout.break` it writes nothing. It is not steady: on earlier runs of `battle-try` it wrote "You" for two of the same files, which it is known to do for sound without speech. For `pain.near` it writes "Oh!", "Ugh.", "Agh!" and the like. There were ten. For one of them it wrote "No!" once and "YAH!" twice, so that one is out and the others were numbered again.

## Tried and dropped

- **A roar the recognizer wrote down as "NOOOOO!".** Another throw of the dice took its place. One early break came out as "Wow!", and the recipe has changed since.
- **A first break that began softly.** Its first 0.4 seconds held about 20 percent of the energy. The falling gear was brought forward and the slow starts of the voices were evened out, and it now holds 35 to 39 percent.
- **More layers of horses.** They smooth the hoofbeats away. The level moved 2.7 dB from moment to moment with four layers and 3.3 dB with three, against 4.4 and 6.2 dB in the two recordings.
- **"Hit Impact" (Freesound 369711).** CC0, but its author does not recall how it was made.
- **A Viking crowd taken from an audio drama, and old Hollywood effects posted as CC0.** We take nothing from records or films.
- **"Horses running final" (583261).** The page says it is fingers tapped on a comforter, and it holds almost nothing above 100 Hz.
- **A marathon crowd and a line of archers.** Not CC0.

## Likely weak points

- **`charge.hit` is built from doors, planks and falls,** not from a horse hitting men. No free recording of that was found. It could pass for a building coming down.
- **`rout.break` and `clash.crowd` share shields.** The break is 4 to 9 dB over the clash loop in every band a phone plays, but the voices may be what tells them apart. That the shout "rises" is how it was made. It was not measured in the mix of voices.
- **`charge.roar` may sound like sport.** Part of it is a rugby crowd.
- **Women's voices.** The panic crowd is men and women by its own page, and the other two crowds do not say. Lowering moves them towards men's voices, not all the way.
- **`wind.field` is very even.** Its level moves half a decibel from one tenth of a second to the next, so it could be taken for hiss.
- **`arrow.hit` is short.** The blow is over in about 0.2 seconds, and a shaft quivering in wood was not found.
- **`arrow.pass` 1, 2 and 5 hold real arrows,** and 2 and 5 are thin and high. 3 and 4 are only sticks.
- **`pain.near` is six men acting.** With nine files, a long fight will repeat them.
- **License rows list every recording a cue may draw from,** so a few rows name a take that did not end up in that file.
