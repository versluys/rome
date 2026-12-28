# Three versions of the music of Almadena (#403)

These are three answers for the listening page. The game plays none of them. No agent can hear, so everything here is a measurement or a design choice.

**First round.** Eric had found the strings of the three new lands "too robotic", so the players were given many strokes per note, slides, breath and a tempo that leaned and waited.

**What he said then.** "There is no consistent beat with any of the options. Don't increase the tempo later, just keep it chill for the whole song. It's background music."

**This round.** One tempo and four beats a bar from the first beat to the last, in all three. No free opening, no rounds of twelve, no faster part. A plucked low string and a softly played frame drum start in the first bar and stop only at the end. What made the strings less robotic stays, except the wandering time.

```
python scripts/audio/build.py options-almadena --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_almadena.py`. Two builds in a row gave the same bytes (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3). The build needs GitHub and Freesound.

## What each version is

**A, the known tunes.** 74 beats a minute, 18 bars, in A.
- The guitar's calm tune, then the held tune on the santur (a Persian dulcimer) an octave lower than before, a bar with only the groove, the second half of the quick tune at about half its old speed, the santur once more, and the last calm phrase.
- The held tune used to be a tremolo, eight strokes a second. It is now plain notes, because the tremolo would have been the busiest thing in a calm piece.
- Under it one plucked string sounds on every half beat, in the same figure each bar.

**B, fewer strings.** 72 beats a minute, 18 bars, in A. One guitar, single notes, no chords. Its thumb plays four low notes a bar. The ney (the reed flute of Persia and Turkey) takes every other turn with three phrases of a real player.

**C, a real player.** 66 beats a minute, 16 bars, in E.
- A new recording. The one of the first round was played in free time and could not be set on a beat without heavy stretching. This guitarist played to an even beat: 66 strums half a second apart, 27 ms spread around one straight line over 32 seconds.
- It was played at 60 beats a minute. It is cut just before each stroke, where the last one has died down, and the next stroke comes a tenth sooner. Attacks are untouched and nothing is retuned. The ring of 16 single strokes, where the player was early, is drawn out, by 12 percent once and by 6 or less otherwise. A quarter of the player's own lateness is kept.
- The 32 seconds are used in this order of bars: 1 to 5, two bars made of bare strums, 6 to 8, three bars of bare strums, 5, 8, and the last chord. So bars 5 and 8 and some bare strums are heard twice.
- The santur plays one line in single real strokes over bare chords, and the ney one phrase. Notes that the guitarist plucks very hard were turned down.

## Is there a beat now?

Measured with one tool for all. "Off the line" is how far the beat stands from one straight grid, over windows of 12 seconds.

| | Tempo | Off the line: spread, most, ms | Tempo found in windows | Beats with a clear stroke | Longest run without | Strokes on the beat against between |
|---|---|---|---|---|---|---|
| A before | wandered | 54, 98 | 86 to 102 | 58 % | 6 beats | 1.1 |
| **A now** | 74 | 4, 11 | 73.9 to 74.0 | 99 % | 1 | 15.8 |
| B before | wandered | 67, 147 | 68 to 77 | 47 % | 10 | 1.8 |
| **B now** | 72 | 2, 3 | 72.0 to 72.1 | 100 % | 0 | 17.6 |
| C before | wandered | 60, 125 | 99 to 112 | 40 % | 11 | 1.3 |
| **C now** | 66 | 3, 8 | 66.0 to 66.1 | 98 % | 1 | 9.8 |
| The valley's `music-travel-1`, which Eric likes | 105 | 1, 1 | 105.2 to 105.3 | 87 % | 2 | 17.9 |

Without being told the tempo, the tool finds 74.00, 72.00 and 66.00 by itself.

| Calm all the way? | Strokes a second, in thirds | Loudness, in thirds, dB |
|---|---|---|
| A | 2.9, 2.4, 2.6 | -18, -18, -18 |
| B | 1.9, 2.1, 1.8 | -18, -18, -18 |
| C | 3.5, 3.1, 2.9 | -18, -19, -19 |

In the score, notes of the tunes in A stand around the grid with a spread of 5 to 6 ms, and in B 5 ms. The thumb and drums are set to 3 ms, apart from the rolled chords.

## Is it still not robotic?

The guitar alone. "Real player" is the recording of C before any change.

| | Heard at first, calm and travel | A | B | C | Real player |
|---|---|---|---|---|---|
| Two strokes of the same note, difference in colour, dB (0 is one sample twice) | 2.2 and 3.1 | 9.0 | 9.9 | 5.0 | 5.7 |
| Two strokes of the same note, likeness of the wave (1.00 is one sample twice) | 0.76 and 0.62 | 0.37 | 0.37 | 0.33 | 0.30 |
| Loudness, spread over the piece, dB | 2.4 and 1.9 | 2.8 | 3.8 | 4.2 | 4.8 |
| Loudness from stroke to stroke, usual step, dB | 1.0 and 0.9 | 2.3 | 2.4 | 2.9 | 5.3 |

Some fell back from the first round: the loudness of B spreads 3.8 dB (4.3 before), and C, which is another player now, has a spread of 4.2 (5.4), a step of 2.9 (3.8) and a colour difference of 5.0 (6.4). The step of C fell because its hardest notes were turned down. A and B differ in colour more than a real player does.

## The files

| | Seconds | LUFS | Peak, dBTP | Phone, % | Largest jump | Last 1.8 s, dB | Silence |
|---|---|---|---|---|---|---|---|
| almadena-a.mp3 | 58.6 | -18.0 | -1.8 | 46 | 11.4 | -8.7 | none |
| almadena-b.mp3 | 60.2 | -18.0 | -3.0 | 47 | 10.0 | -5.9 | none |
| almadena-c.mp3 | 58.4 | -18.0 | -2.9 | 54 | 15.2 | -11.6 | none |

"Phone" is the share of energy from 500 Hz to 4 kHz (40 asked). "Largest jump" is the biggest step between two samples against its neighbours, and 14 is the alarm. The 15.2 of C is a tick of the player's hand on the strings: the untouched recording has the same 15.2 at 10.85 seconds. In the spectrogram pictures no hole, hard cut or level jump was found beyond the attacks of notes and the chopped chords of C.

## Sources

All CC0 1.0. An agent read each page or license file on Dec 28, 2026. Freesound files are pinned by number and checksum, GitHub files by commit in `sources.py`.

| Source | Used in | What its page says |
|---|---|---|
| [Spanishy Guitar Thing.wav, TheScriabin](https://freesound.org/s/404952/) (new) | C, guitar | "I'm playing a simple Emaj to Fmaj accompaniment and noodling over the top trying to sound vaguely Spanish. Recorded mono with a Rode NT5 condenser microphone." Tagged improvisation |
| [ney-1.wav, avnonsen](https://freesound.org/s/440815/) | B, C | "home record" |
| [Santur Phrase I, nsmusic](https://freesound.org/s/258090/) | A, C, single strokes | "Short phrase played on the persian santur, with strings dampened" |
| [Santur Phrase II, nsmusic](https://freesound.org/s/258079/) | A, C, single strokes | "Short phrase played on a persian santur" |
| Spanish classical guitar (FreePats) | A, B | CC0 license file |
| World percussion (FreePats), VCSL, VSCO 2 CE | drums, bass, cello | CC0 license files |

No longer used: the flamenco recording 847641 and Santur Phrase III (256998).

**Changed in the ney.** Its second and third steps lie between our half steps. Note by note they were moved, by 1.4 half steps at most in B and 0.8 in C. Phrases were then moved onto the beat: most stretches changed by 9 percent or less, one held note by 16. In B the first long note lost 2.5 seconds of its middle. Attacks keep their own speed.

**The ney's hiss.** At first a band of blown air from 2.5 to 8 kHz came and went with each phrase. Now the pitch is followed, the overtones are kept, and the breath between them is turned down: by 4 to 11 dB up to 1.5 kHz and by 34 dB above 3 kHz, less in the first tenth of a second of each note. The amount depends on pitch and time, never on loudness, so it does not pump. The breath fades in over 0.32 seconds and out over 0.6. Noise between the overtones from 3 to 8 kHz, bars with the ney against bars without it: in B 26 dB over before, 5 under now; in C 7 over before, 2 under now. In the quietest tenth of the moments, B was 30 over and is 4 over, C was 15 over and is 3 over. Its quick changes (under half a second) spread by 1.8 to 3.1 dB, against 1.8 to 2.8 in the untouched recording, so the filter adds little flutter.

**Made in code:** the hum of open strings, the scratch of a nail, the hand sliding on low strings, the echo.

## Tunes

A and B play leads listed in `lands.md`. The quick tune counts twelve; here each round takes eight beats. New is the santur line of C: `A4 B4 A4 G#4 | F4 G#4 F4 E4`, later `G#4 A4 G#4 E4`. The guitarist of C says the tune is improvised. No known tune was recognised in it or in the new line. That was done from memory, without a database.

## Weak points

- **C is in E, not in A.** A and D cannot be reached within two half steps. The season calls (A, D, F, E) all lie in its scale in autumn and winter. In spring and summer their F sharp rubs against its F chords. That was read from the notes and not tested in the game.
- **C repeats itself.** There are only 32 seconds of this player, so two bars with a tune come twice.
- **C is slower than the 72 to 76 planned for this land.** Faster would mean cutting off more of every ring.
- **The guitarist of C calls it "vaguely Spanish".** It is a guitar between a classical and a steel string one, not a flamenco guitar.
- **The recording of C is quiet,** so its hiss comes up with it. In its silences it stays about 20 dB under the playing.
- **The ney has lost most of its air above 3 kHz.** That is the price of a quiet background, and it may sound rounder than a real one. Moving it onto our scale takes away the steps between the steps that make it Persian or Turkish.
- **A borrows neighbouring pitches.** The wood of the guitar moves with them, by up to a tenth.
- **The santur rests on 11 strokes,** several damped by the player and brightened by us.
- **A and B were made brighter for a phone.** The tunes lie low, with most of their energy under 500 Hz by nature.
- **Freesound gives us MP3 previews,** so C is compressed twice.
