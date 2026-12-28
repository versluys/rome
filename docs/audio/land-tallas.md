# The music of Tallas (#403)

Two pieces take turns while the camera is over Tallas. `music.tallas.calm` is version A of the listening page, "warm trumpet", which Eric picked on Dec 28, 2026 without asking for a change. `music.tallas.travel` is its companion, and he has not heard it yet: the same players, beat, key and mood, with other tunes and another order. No agent can hear. Everything here is a measurement or a design choice.

```
python scripts/audio/build.py tallas --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/land_tallas.py`. The build needs GitHub and Freesound. Two builds in a row gave the same bytes (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3). Another ffmpeg may write other bytes.

## The two pieces

Both: 70 beats a minute, four beats a bar, 17 bars, E minor. A low drum, a plucked double bass, a horse at a walk and a shaker play the same quiet bar 17 times. A guitar brushes one faint chord to a bar and a lighter one in every other bar. Four times violas hold a thin note, and a bell sounds three times. Nothing gets faster, and nobody joins later to build it up.

| Bars | `calm` | Chords | Bars | `travel` | Chords |
|---|---|---|---|---|---|
| 1 | ground and bell | E | 1 | ground and bell | E |
| 2 to 5 | trumpet, climbs | E G D E | 2 to 5 | whistle, comes down from the top | C A G E |
| 6, 7 | harmonica answers | G A | 6 to 9 | trumpet | A C G E |
| 8 | ground and bell | E | 10 | ground and bell | E |
| 9 to 12 | whistle | E C A E | 11, 12 | harmonica | A G |
| 12 to 16 | trumpet, goes home | G D E A from bar 13 | 13 to 16 | trumpet, low close | C G D E |
| 17 | last note, bell | E | 17 | last note, bell | E |

`calm` was compared with the picked version before the end fade and before it was compressed: no sample differs by more than a hundred-billionth of the loudest one. The end falls away over 3 seconds instead of 2, because the next piece begins there. Sample rate and bit rate follow the other music of the map.

## The leads

A slash is a bar line. Steps are half steps from note to note. These are the sounding notes.

**calm**

- **Trumpet, bars 2 to 5.** `G4 A4 B4 D5 / B4 D5 E5 G5 / F#5 E5 D5 / B4 D5 E5`
  Steps: `+2 +2 +3 -3 +3 +2 +3 -1 -2 -2 -3 +3 +2`
- **Harmonica, bars 6, 7.** `D4 B3 / C4 A3`
  Steps: `-3 +1 -3`
- **Whistle, bars 9 to 12.** `E5 G5 D6 / C6 B5 G5 / A5 C6 B5 / E5`
  Steps: `+3 +7 -2 -1 -4 +2 +3 -1 -7`
- **Trumpet, bars 12 to 16.** `E4 G4 / D5 B4 A4 / G4 B4 A4 F#4 / E4 G4 A4 B4 / D5 B4 A4 E4`
  Steps: `+3 +7 -3 -2 -2 +4 -2 -3 -2 +3 +2 +2 +3 -3 -2 -5`

**travel**

- **Whistle, bars 2 to 5.** `E6 D6 B5 C6 / A5 G5 A5 / B5 D6 C6 B5 / G5 E5`
  Steps: `-2 -3 +1 -3 -2 +2 +2 +3 -2 -1 -4 -3`
- **Trumpet, bars 6 to 9.** `E5 D5 C5 A4 / C5 D5 E5 G5 / D5 B4 C5 D5 / B4 G4 A4 E4`
  Steps: `-2 -2 -3 +3 +2 +2 +3 -5 -3 +1 +2 -3 -4 +2 -5`
- **Harmonica, bars 11, 12.** `A3 C4 / B3 G3`
  Steps: `+3 -1 -4`
- **Trumpet, bars 13 to 16.** `G4 E4 G4 A4 / B4 C5 B4 G4 / A4 F#4 A4 B4 / G4 F#4 G4 E4`
  Steps: `-3 +3 +2 +2 +1 -1 -4 +2 -3 +3 +2 -4 -1 +1 -3`

**No lead rises by a fourth (+5).** The best known call of the western that Eric named swings over a fourth and back, so nothing here can do the same. The whistle of `travel` is the second half of the whistle tune written for the first Tallas piece of this game (#403), and the whistle of `calm` is its first half. The other tunes of `travel` are new. Openings and steps were compared from memory with well known western themes and songs. Two sketches were dropped, one that opened like a carol and one too near a famous theme. There was no database to search, so this is a careful check and not a proof.

## Sources

All CC0 1.0. An agent read each page or license file on Dec 27 or 28, 2026. The Freesound files are pinned by number and checksum, the others by commit in `sources.py` and `land_tallas.py`.

| Source | Used for |
|---|---|
| [VSCO 2 CE, Versilian Studios](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | trumpet (its softest recordings only), violas, plucked double bass |
| [VCSL, Versilian Studios](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | harmonica, bass drum, wood blocks as hooves, shaker, bell |
| [Black And Green Guitars, Karoryfer Lecolds](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars/tree/b3b3249d37dc977a1a297bd2dc053e6d9b6b805c) | the guitar |
| [THE WHISTLE.wav, beautifuldaymonster1968](https://freesound.org/s/699254/), [Whistling_Tunes.wav, georgisound](https://freesound.org/s/369296/), [Cheery Whistling.mp3, Yin_Yang_Jake007](https://freesound.org/s/411879/) | how single whistled notes move in pitch and loudness. None of the tunes on them is used |
| Made in code | the tone of the whistle, the vibrato and soft filter of trumpet and harmonica, the amplifier and spring of the guitar, the wind, the echoes |

## Is the beat steady?

"Off the line" is how far the beat stands from one straight grid, over windows of 12 seconds. The tool finds 70.00 by itself in both files.

| | Off the line: spread, most, ms | Tempo in windows | Beats with a clear stroke | Longest run without | On the beat against between | Strokes a second, in thirds | Loudness in thirds, dB |
|---|---|---|---|---|---|---|---|
| Version A as picked | 2, 4 | 69.9 to 70.0 | 100 % | 0 | 14.6 | 1.6, 1.8, 1.5 | -18, -18, -18 |
| `calm` | 2, 4 | 70.0 to 70.0 | 100 % | 0 | 14.1 | 1.7, 1.8, 1.6 | -18, -18, -18 |
| `travel` | 1, 2 | 69.9 to 70.1 | 100 % | 0 | 13.0 | 1.8, 1.7, 1.9 | -19, -18, -17 |

The thirds of `travel` lie 1.4 dB apart, those of `calm` 0.6.

## The files

| | Seconds | LUFS | Peak, dBTP | Phone, % | First second, dB | Loudest half second, dB | Last 1.8 s, dB | Silence | Largest jump | KB |
|---|---|---|---|---|---|---|---|---|---|---|
| music-tallas-calm-1.mp3 | 58.33 | -18.0 | -1.9 | 52 | -2.0 | +4.8 | -13.1 | none | 5.3 | 456 |
| music-tallas-travel-1.mp3 | 58.41 | -18.1 | -2.0 | 50 | -2.6 | +5.2 | -14.9 | none | 5.9 | 457 |

"Phone" is the share of energy from 500 Hz to 4 kHz (40 asked). The three levels are against the usual level of the piece. "Largest jump" is the biggest step between two samples against its neighbours, and 14 is the alarm.

- **`calm` against the picked file,** octave by octave from 63 Hz to 8 kHz: 0.1 dB apart at most up to 4 kHz, and 0.9 dB less at 8 kHz.
- **`travel` against `calm`:** no octave differs by more than 0.8 dB.
- **Thin steady tones:** none found in either.

What Eric asked of the sound was warmth, more warble, and a guitar that stays back. Measured on the players before they are mixed:

| | `calm` | `travel` |
|---|---|---|
| Edge of the trumpet against its body, dB (lower is mellower) | -26.4 | -28.4 |
| Edge of the harmonica against its body, dB | -15.5 | -14.5 |
| Guitar against the tune, dB | -15.8 | -14.9 |
| Warble in held notes, trumpet, harmonica, whistle, hundredths of a half step either way | 14, 6, 24 | 15, 8, 30 |
| Share of its time in which the lead stands 3 dB over the rest: trumpet, harmonica, whistle, % | 93, 87, 92 | 94, 76, 94 |

The meter for the warble reads low, by a third for trumpet and harmonica. It serves to compare the two pieces.

## From one piece to the other

The next piece begins 1.8 seconds before the end of the last. The first beat of `calm` comes at 0.3 seconds, that of `travel` at 0.343, and `travel` is 58.41 seconds long. So the first beat of each piece falls on a beat of the one before it, and the bar starts anew two beats early.

Both joins were made as the game makes them and measured over 32 seconds. The beat stays on one line, 2 ms off at most. One beat in the join from `travel` to `calm` has no clear stroke. The first bar of the new piece is bare, so between its strokes single half seconds lie up to 15 dB under the usual level going into `travel`, and 12 going into `calm`. The peak near the join is 0.78 of full scale, no higher than inside the piece. The spectrogram shows no hole and no pile-up.

The game starts the next piece on a drawn frame, so the real join can be late by one frame, about 16 thousandths of a second at 60 frames.

## Weak points

- **The harmonica of `travel` is low and short.** It stands clear of the rest for 76 percent of its time, in `calm` for 87. A higher line stood no clearer and had 4.5 dB more edge than the harmonica of `calm`, so the lower one stayed.
- **The tune pauses for about a bar at every join,** because the first bar of each piece is only the ground.
- **The whistle opens `travel` on its highest note,** E6, a whole step over the highest note of `calm`.
- **The whistle is still a sine wave** that moves as people whistle. It may pass for a synthesizer.
- **Two minutes repeat for hours.** The two pieces share the bar of the ground and the chords of the guitar.
- **Freesound gives us MP3 previews.** Only the movement of the notes is taken from them, not the sound.
