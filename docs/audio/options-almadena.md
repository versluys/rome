# Three versions of the music of Almadena (#403)

Eric found the strings of the three new lands "too robotic". These are three answers for the listening page. The game plays none of them. No agent can hear, so everything here is a measurement or a design choice.

```
python scripts/audio/build.py options-almadena --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_almadena.py`. Two builds in a row gave the same bytes (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3). The build needs GitHub and Freesound.

## What each version is

**A, the same tunes, played by a person.** The guitar phrases, the tremolo, the quick tune and the falling steps of the pieces Eric has heard, 57 seconds, from free time into rounds of twelve.
- Each guitar note uses the recording of its own pitch and of those one or two half steps away, in turn. The library has one take per pitch, so this is how a repeated note gets up to five different strokes.
- Thumb, forefinger, middle, ring and little finger each have their own weight, colour and plucking place. Tremolo strokes are uneven. Chords roll string by string, and some fan out in four strokes (a rasgueado). Turns are one stroke and two slurs, and weak notes are often hammered or pulled.
- The tempo leans forward inside a phrase, settles at its end and waits for a breath. All players follow it.
- The zither is gone. The dulcimer is made of 11 real hammer strokes cut out of two santur phrases. Long notes are struck again by a strong and a weak hand.

**B, fewer strings.** One guitar, 60 seconds: single notes, no chords, and the hum of its open strings in the silences. A ney (the reed flute of Persia and Turkey) answers with four phrases of a real player. Frame drum, then darbuka. No dulcimer, no lute, no bowed strings.

**C, real players.** 51 of the 60 seconds are filled by one guitarist's recording, in his own time. Two whole santur phrases answer him, and the ney joins twice. The drums follow 52 beats measured in his playing. A low string is held under him.
- Guitar, seconds of the recording: 3.79 to 14.20, 14.28 to 18.72, 32.66 to 71.90. Played a half step higher and 6 percent faster. The first two stretches are turned down by 2 to 3 dB, nothing else in his playing is changed except tone and echo.
- Santur: a phrase of 5.9 seconds and one of 8, two half steps lower, each stroke at its own moment.
- He plays over D, then A with B flat and C sharp, which is the scale of Almadena. So C stands in B flat, a half step over A and B.

## Sources

All CC0 1.0. An agent read each page or license file on Dec 28, 2026. Freesound files are pinned by number and checksum, GitHub files by commit in `sources.py`.

| Source | Used in | What its page says |
|---|---|---|
| [Spanish guitar for middle east people, yunclas](https://freesound.org/s/847641/) | C, guitar | "a demo project track. Flamenco guitar with some kind of water sound at the bottom. Recorded with a Zoom H1" |
| [ney-1.wav, avnonsen](https://freesound.org/s/440815/) | B, C | "home record" |
| [Santur Phrase I, nsmusic](https://freesound.org/s/258090/) | A, single strokes | "Short phrase played on the persian santur, with strings dampened" |
| [Santur Phrase II, nsmusic](https://freesound.org/s/258079/) | A strokes, C whole | "Short phrase played on a persian santur" |
| [Santur Phrase III, nsmusic](https://freesound.org/s/256998/) | C, whole | "A short phrase played on my persian santur" |
| Spanish classical guitar (FreePats) | A, B | CC0 license file |
| World percussion (FreePats), VCSL, VSCO 2 CE | drums, claps, bass, cello | CC0 license files |

A fourth santur recording by the same player (259692) is CC BY and was not used.

**Changed in the ney.** Its second and third steps lie between our half steps. Note by note they were moved to B flat and C sharp, by 1.8 half steps at most in B and 2.1 in C. The slides, breath and timing are his. Steady hiss was turned down by up to 10 dB.

**Made in code:** the hum of open strings, the scratch of a nail, the hand sliding on low strings, the echo.

## Tunes

A and B play the leads listed in `lands.md`. New are two short runs up and down the scale. In B the ney plays, after retuning:
- `A4 Bb4 C#5 Bb4 C#5`
- `G4 F4 E4 C#4 Bb3 C#4 E4`
- `C#5 E5 C#5 Bb4 C#5 A4 Bb4 C#5 Bb4 A4 Bb4 A4 Bb4 C#5 Bb4 A4`
- `C#4 Bb3 A3`

The guitarist of C circles D, E, F and C sharp over an open D, then A, B flat, G sharp, F sharp and E over an open A. No known tune was recognised in his notes, the ney's or the santur's. That was done from memory, without a database.

## Is it less robotic?

Measured on the guitar alone, before the mix, with the same tool for all. "Real player" is the part of the guitarist's recording that C does not use (72 to 221 seconds), and in brackets a second recording by him, a [solea](https://freesound.org/s/549083/), which is in none of the versions.

| | Heard, calm | Heard, travel | A | B | C | Real player |
|---|---|---|---|---|---|---|
| Two strokes of the same note, difference in colour, dB (0 is one sample twice) | 2.2 | 3.1 | 7.0 | 8.5 | 6.4 | 6.1 (5.3) |
| Two strokes of the same note, likeness of the wave (1.00 is one sample twice) | 0.76 | 0.62 | 0.46 | 0.47 | 0.43 | 0.44 (0.45) |
| Loudness from stroke to stroke, usual step, dB | 1.0 | 0.9 | 2.3 | 2.0 | 3.8 | 3.2 (1.9) |
| Loudness, spread over the piece, dB | 2.4 | 1.9 | 2.8 | 4.3 | 5.4 | 4.1 (2.8) |
| Time for a stroke to rise, ms (middle half) | 6.2 (2 to 12) | 6.5 (4 to 10) | 8.2 (4 to 14) | 7.4 (3 to 13) | 7.7 (5 to 16) | 7.3 (4 to 14) |

| Starts of notes against a local steady pulse | Spread, ms | Tempo wanders, % |
|---|---|---|
| Real player, picked chords, 139 to 188 s | 43 (half within 24) | 16 |
| Real player in C, quick part | 45 (half within 35) | 15 |
| Heard: tremolo chords / quick piece | 6 / 4 | 0.2 / 0.4 |
| A: tremolo chords / quick tune / quick chords | 15 / 14 / 20 | 1 / 3 / 9 |
| A and B: the guitar alone at the start | 77 and 118 | 9 and 6 |
| B: quick tune | 21 | 6 |

The player's starts were found in the sound, which adds errors of its own, so his true spread is smaller than it says. The starts of our own pieces come from the score as it is played, with nothing to find.

- A and B now repeat a note no more alike than the player does. B, and A a little, differ more than he does.
- **A and B are still steadier in time than he is** once the drums play. He plays alone, and claps and drums have to stay together.
- C is the real player himself, a half step up.

## The files

| | Seconds | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | Largest jump | First second, dB | Last 1.8 s, dB | Silence |
|---|---|---|---|---|---|---|---|---|---|
| almadena-a.mp3 | 57.3 | -18.0 | -1.9 | 43 | 21, 73, 6 | 10.4 | -5.6 | -26.6 | none |
| almadena-b.mp3 | 59.9 | -18.0 | -2.2 | 41 | 11, 88, 2 | 9.5 | -4.9 | -12.9 | none |
| almadena-c.mp3 | 59.5 | -18.0 | -1.8 | 45 | 23, 72, 5 | 10.7 | -1.7 | -13.5 | none |

"Phone" is the share of energy from 500 Hz to 4 kHz (40 asked, so B only just passes). "Largest jump" is the biggest step between two samples against its neighbours (14 is the alarm, the piece Eric heard has 10.2). In the spectrogram pictures no hole, hard cut or level jump was found beyond the attacks of notes.

## Weak points

- **The recordings of C say little about their making.** The guitar page does not say in so many words that the uploader plays, but it is one of 13 of his recordings, several of which he calls his own improvisations. The ney page says only "home record".
- **C is in B flat.** Before the game could use it, it would have to move down a half step, or it rubs against the calls of the seasons.
- **The ney carries a lot of breath and some hiss,** and moving it onto our scale takes away the steps between the steps that make it Persian or Turkish.
- **A borrows neighbouring pitches.** The wood of the guitar moves with them, by up to a tenth. It may sound like a changing guitar on a long repeated note.
- **The santur in A rests on 11 strokes,** several damped by the player and brightened by us.
- **The drums of C follow beats found by a tracker.** Where he plays freely, a stroke may fall beside what a drummer would choose.
- **Freesound gives us MP3 previews,** so C is compressed twice.
