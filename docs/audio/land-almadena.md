# The music of Almadena (#403)

Two pieces take turns while the camera is over Almadena. `music.almadena.calm` is version B of the listening page, which Eric picked on Dec 28, 2026 without asking for a change. `music.almadena.travel` is its companion: the same players, beat, key and mood, with other tunes and another order. No agent can hear. Everything here is a measurement or a design choice.

```
python scripts/audio/build.py almadena --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/land_almadena.py`. The build needs GitHub and Freesound. Two builds in a row gave the same bytes (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3). Another ffmpeg may write other bytes.

## The two pieces

Both: 72 beats a minute, four beats a bar, 18 bars, home note A, scale A, B flat, C sharp, D, E, F, G (Hijaz, or Phrygian dominant). One guitar plays single notes, and its thumb plays four low notes in every bar. A frame drum plays the same quiet bar 18 times. A ney (the reed flute of Persia and Turkey) takes turns with the guitar. Nothing gets faster, and nobody joins later.

| Bars | `calm` | Bars | `travel` |
|---|---|---|---|
| 1 | thumb and drum | 1 | thumb and drum |
| 2 to 5 | guitar, quick tune, rounds 1 and 2 | 2 to 4 | ney, "dawn" |
| 6 to 8 | ney, "call" | 5 to 8 | guitar, quick tune, rounds 3 and 4 |
| 9 to 11 | guitar, two single notes, then the second half of the slow tune | 9 | guitar, three single notes |
| 12 to 14 | ney, "dance", then two single notes of the guitar | 10 to 12 | ney, "fall" |
| 15, 16 | guitar, quick tune, round 2 | 13, 14 | guitar, first half of the slow tune |
| 17, 18 | ney, "home", then three single notes | 15 to 17 | ney, "turn" |
| | | 18 | guitar, three single notes |

The quick tune was written in rounds of twelve counts. Here each round takes eight beats, so it is no longer quick.

`calm` was compared with version B before it was compressed: no sample differs by more than 0.000000000001. The files differ in sample rate and bit rate only.

## The leads

Steps are half steps from note to note. A# is B flat. Slurs, turns and slides are left out. The ney lines are what a pitch tracker read from the finished phrases, without notes shorter than about an eighth of a second.

**calm**

- **Guitar, bars 2 to 5.** `E4 F4 E4 D4 C#4 D4 E4 C#4 / D4 E4 F4 E4 D4 E4 D4 A#3`
  Steps: `+1 -1 -2 -1 +1 +2 -3 +1 +2 +1 -1 -2 +2 -2 -4`
- **Ney, "call".** `A4 A#4 C#5 A#4 C#5`
  Steps: `+1 +3 -3 +3`
- **Guitar, bars 10, 11.** `A4 G4 F4 E4 F4 D4 / E4 D4 C#4 A#3 A3`
  Steps: `-2 -2 -1 +1 -3 +2 -2 -1 -3 -1`
- **Ney, "dance".** `C#5 E5 C#5 A#4 C#5 A4 A#4 / C#5 A4 A#4 A4 A#4 C#5 A4 A#4 A4`
  Steps: `+3 -3 -3 +3 -4 +1 +3 -4 +1 -1 +1 +3 -4 +1 -1`
- **Guitar, bars 15, 16.** The second half of bars 2 to 5.
- **Ney, "home".** `C#4 A#3 A3`
  Steps: `-3 -1`

**travel**

- **Ney, "dawn".** `C#5 A#4 A4`, the last note held for almost five beats
  Steps: `-3 -1`
- **Guitar, bars 5 to 8.** `E4 F4 G4 A4 G4 F4 E4 / F4 E4 D4 E4 C#4 D4 C#4 A#3 A3`
  Steps: `+1 +2 +2 -2 -2 -1 +1 -1 -2 +2 -3 +1 -1 -3 -1`
- **Ney, "fall".** `A4 A#4 C#5 A#4 A4 / A#4 C#5 A#4 A4 G4 E4 C#4 E4`
  Steps: `+1 +3 -3 -1 +1 +3 -3 -1 -2 -3 -3 +3`
- **Guitar, bars 13, 14.** `E4 F4 E4 D4 C#4 A#3 D4 / C#4 D4 C#4 A#3 A3`
  Steps: `+1 -1 -2 -1 -3 +4 -1 +1 -1 -3 -1`
- **Ney, "turn".** `C#5 D5 A#4 / C#5 A#4 A4`
  Steps: `+1 -4 +3 -3 -1`
- **Guitar, bar 18.** `D4 C#4 A3`
  Steps: `-1 -4`

All guitar tunes come from the two earlier Almadena pieces, written for this game (#403). Each half of the slow tune and the rounds 1, 3 and 4 of the quick one are heard in one of the two pieces only. Openings and steps were compared with well known guitar pieces and tunes of the region, from memory. None was recognised. There was no database to search, so this is a careful check and not a proof. The ney lines are the player's own. The page of the recording names no tune, and none was recognised.

## Sources

All CC0 1.0. An agent read each page or license file on Dec 27 or 28, 2026. The Freesound file is pinned by number and checksum, the others by commit in `sources.py`.

| Source | Used for |
|---|---|
| [ney-1.wav, avnonsen](https://freesound.org/s/440815/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), "home record" | the ney, three phrases in each piece, no phrase in both |
| [Spanish classical guitar, FreePats](https://github.com/freepats/spanish-classical-guitar/tree/6f4eb1b092acc88f5448cea1a0001bd07b971af8) | the guitar, tune and thumb |
| [VCSL, Versilian Studios](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | the frame drum, low strokes and edge |
| [World percussion, FreePats](https://github.com/freepats/world-percussion/tree/e54eb2912a0d6d4444ab205d52f778e27da0fc96) | the one light finger stroke before each bar |
| Made in code | the hum of open strings, the scratch of a nail, the hand on low strings, the echo |

**Changed in the ney.** The player's second and third steps lie between our half steps. Note by note they were moved, by 1.4 half steps at most in `calm` and 1.6 in `travel`. Then the notes were moved onto the beat: lengths changed by 16 percent at most in `calm` and 12 in `travel`. The first long note of "call" lost 2.5 seconds of its middle. Attacks keep their own speed. The breath between the overtones is turned down by 34 dB above 3 kHz, and by 40 in the three phrases of `travel`, where the player breathes louder.

## Is the beat steady?

"Off the line" is how far the beat stands from one straight grid, over windows of 12 seconds. The tool finds 72.00 by itself in both files.

| | Off the line: spread, most, ms | Tempo in windows | Beats with a clear stroke | Longest run without | On the beat against between | Strokes a second, in thirds | Loudness in thirds, dB |
|---|---|---|---|---|---|---|---|
| Version B as picked | 2, 3 | 72.0 to 72.1 | 100 % | 0 | 17.6 | 1.9, 2.1, 1.8 | -18, -18, -18 |
| `calm` | 2, 3 | 72.0 to 72.1 | 100 % | 0 | 17.1 | 1.9, 2.1, 1.7 | -18, -18, -18 |
| `travel` | 2, 4 | 71.9 to 72.1 | 100 % | 0 | 15.1 | 1.8, 1.8, 2.2 | -18, -18, -18 |

## The files

| | Seconds | LUFS | Peak, dBTP | Phone, % | First second, dB | Loudest half second, dB | Last 1.8 s, dB | Silence | Largest jump | KB |
|---|---|---|---|---|---|---|---|---|---|---|
| music-almadena-calm-1.mp3 | 60.22 | -18.0 | -2.8 | 47 | -6.9 | +6.4 | -5.9 | none | 8.5 | 471 |
| music-almadena-travel-1.mp3 | 60.05 | -18.0 | -1.9 | 42 | -6.3 | +7.4 | -10.4 | none | 8.1 | 470 |

"Phone" is the share of energy from 500 Hz to 4 kHz (40 asked). The three levels are against the usual level of the piece. "Largest jump" is the biggest step between two samples against its neighbours, and 14 is the alarm.

- **`calm` against the picked file,** octave by octave from 63 Hz to 8 kHz: no octave differs by more than 0.1 dB.
- **`travel` against `calm`:** no octave differs by more than 0.9 dB.
- **Thin steady tones** above 1.8 kHz: none found in either.
- **Hiss of the ney.** Noise between the overtones from 3 to 8 kHz, phrases of the ney against the rest of the piece: 1 dB over at most in `calm`, 2 to 4 dB under in `travel`. In the quietest tenth of the moments, up to 2 dB over in `calm` and up to 4 in `travel`.

## From one piece to the other

The next piece begins 1.8 seconds before the end of the last. `travel` is 60.05 seconds long and its first beat comes after 33 thousandths of a second. So the first beat of each piece falls on a beat of the one before it, and the bar starts anew two beats early.

Both joins were made as the game makes them and measured over 32 seconds. The beat stays on one line, 4 ms off at most, with no beat missing. In the 2.5 seconds after the join the level falls about 11 dB at most under the usual level, as in any bar where only the thumb and the drum play. The peak near the join is 0.36 of full scale. The spectrogram shows no hole and no pile-up.

The game starts the next piece on a drawn frame, so the real join can be late by one frame, about 16 thousandths of a second at 60 frames.

## Weak points

- **The check reports the end of `calm`.** Its last 1.8 seconds lie 5.9 dB under its usual level, and the check asks for 10. That is the end of the picked version, and it was not touched. At the join its last notes fade under the first bar of `travel`, which has only thumb and drum.
- **The first bar of each piece is bare,** so the tune pauses for about a bar at every join.
- **Two minutes repeat for hours.** The two pieces share the drum's bar and the thumb's figure.
- **The guitar tunes of `travel` are kin to those of `calm`.** They were written as parts of the same tunes. That is meant, but some may hear one long piece.
- **The ney has lost most of its air above 3 kHz,** in `travel` a little more than in `calm`. It may sound rounder than a real one. Moving it onto our scale takes away the steps between the steps that make it Persian or Turkish.
- **The loudest single notes of `travel`** stand 7.4 dB over its usual level, in `calm` 6.4.
- **Freesound gives us an MP3 preview,** so the ney is compressed twice.
