# Tallas, three versions, second round (#403)

After the first round Eric wrote: "There is no consistent beat with any of the options. Don't increase the tempo later, just keep it chill for the whole song. It's background music." He likes the western feel and wants it kept. Before that he had said that the strings "sound too robotic", and that still counts. No agent can hear: everything here is a measurement or a design choice.

```
python scripts/audio/build.py options-tallas --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_tallas.py`. The three files came out byte for byte the same when built a second time.

## The versions

All three keep one tempo and four beats to a bar, from the first bar to the last. A quiet figure starts in the first bar and stops only with the piece. There is no gallop, no build and no louder end. In the last two seconds everybody goes on in time and gets quieter.

| | Seconds | Beats a minute | What it is |
|---|---|---|---|
| A, the tunes he knows | 58.4 | 74 | A picked guitar plays low note, chord, fifth, chord in every bar, over a plucked bass, a soft drum and a shaker. Whistle, harmonica, one bar of the guitar alone, ocarina, trumpet, and the end of the whistle's tune. |
| B, fewer strings | 58.3 | 70 | A horse at a walk, a low drum and a shaker. The guitar plays one string at a time, two notes to a bar, and nobody strums. Trumpet, harmonica, whistle, one bar of the walk, ocarina with the whistle an octave over it. |
| C, real players | 58.3 | 70 | A guitarist's chords through a trembling amplifier, another guitarist's low riff in every other bar, and a harmonica. Our whistle has the tune twice. Bass, drum, shaker and wood are added softly. |

## What changed

- **The time.** The first round had a line of time that leaned, wandered and waited for breaths, with a slow part and then a canter. All of that is gone. Every player stands on one straight grid (`Beat`). The bass, the drum and the low guitar notes miss it by 2 to 3 ms (one sigma), other players by about 5, and a tune lies up to 15 ms behind.
- **The canter tunes** of A and B (ocarina, trumpet) are played at the walk. Their notes are the same. Notes that skipped in threes now fall on straight half beats.
- **The western feel** now comes from the twang, the whistle, the trembling guitar, the bell and the space around them.
- **What was kept:** several recordings of each note in turn, slides, a tremolo arm, rolled chords, violins that change bow, slurs and tongues, and a whistle made of three people's notes.
- **The guitar's attack.** The first round's table said 2 to 4 ms, against 8 for a real player. Two causes were found. Our recordings had 4 to 22 ms of finger noise before the stroke, so the softening we applied was over before the stroke came, and the strokes themselves lay unevenly on the beat. Now each one is cut at its stroke. And part of the small number was the meter: on a low string it reads the string's own beating. Forty single low strokes, measured by the time from 10 to 90 percent of the first rise: 8.7 ms in round one, 14.3 now, 12.0 for the real player.
- **Wind players start a little early,** by the time their note needs to speak, so that the note and not the breath lies on the beat. The harmonica needs about 75 ms.
- **The trumpet recording of C is gone** (Freesound 417963: its page names a performer who is not the uploader). The only other trumpet we found under CC0 with a clear player and no doubt about the tune is a blues full of notes that do not fit these chords. The trumpet made of single notes stays in A and B. C has none, so nothing covers it any more.
- **The driven second guitar of C is gone too.** It ran in quick strokes and covered the tune.

**How C got onto a beat.** Nothing is stretched or retuned. Each stroke is a cut of the recording, set on the beat, and where we are faster than the player the ring ends a little sooner, under the next stroke.

- The chords were recorded at 60 beats a minute, within 6 ms of a straight line. E minor for four beats, a D over A for two, A minor for two, in three rounds that differ. The rest of the file repeats them.
- The riff was recorded at 99 of its half beats a minute, and we play 140. Its strokes already lay on sixteenths, 1, 5, 9, 10, 11, 12 and 14 of sixteen, within a third of a sixteenth. They now lie on them. Eight takes are used in turn and the first comes back once, in the last bar.
- The harmonica was played at about 65. Two calls are used. The spaces between its notes are within 50 ms of ours, except where it rested.

## Sources

All CC0 1.0. The license file of each library was read at the pinned commit, and the page of each Freesound recording was read on Dec 28, 2026. Freesound files are pinned by checksum in `freesound.sha256.json`. The pins `rider` and `trumpeter` there belong to the first round and are no longer used.

| Source | Used for |
|---|---|
| [Black And Green Guitars](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars/tree/b3b3249d37dc977a1a297bd2dc053e6d9b6b805c), Karoryfer Lecolds, recorded by Brian Wood | the guitars of A, the single strings of B |
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | violins and violas of A, plucked double bass of A and C, trumpet of A and B |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | harmonica of A and B, ocarina, bells, anvil, shaker, wood blocks, bass drum |
| [Dark loops 000 guitar long loop 60 bpm tremolo reverb](https://freesound.org/s/560583/), SimpleSamplesGuitar. New | C, the trembling chords |
| [slip the e to g](https://freesound.org/s/417150/), aceinet. "clean tone, blues style of riff" | C, the low riff |
| [Harp 01](https://freesound.org/s/456445/), FullMetalJedi. "Me trying some things on my cheap chinese harp" | C, the harmonica |
| [THE WHISTLE](https://freesound.org/s/699254/), beautifuldaymonster1968 | nine single whistled notes. **Its tune is not used:** the page says it is modeled on a film composer |
| [Whistling_Tunes](https://freesound.org/s/369296/), georgisound, and [Cheery Whistling](https://freesound.org/s/411879/), Yin_Yang_Jake007 | sixteen single whistled notes, no tune |

Passed over in this round: a banjo loop at 75 beats a minute whose page says it is based on a known song (756411), a trumpet melody that might be someone's tune (651203), and guitar loops in other keys or without a steady pulse.

## The leads

The leads of A and B are those of `lands.md`, checked there. The whistle of C has the notes of the first round, in a new rhythm that fits the chords. A slash is a bar line, a comma a rest.

- **Notes.** `G5 B5, A5 G5 / E5, D6 E6 / , D6 B5 / A5, E6 G6 D6 B5 / A5 G5 E5`
- **Steps.** `+4 -2 -2 -3 +10 +2 -2 -3 -2 +7 +3 -5 -3 -2 -2 -3`

It never rises by a fourth, so it cannot swing over a fourth and back. In the first round the lead and the riff were compared from memory with the famous themes of the western and with well known riffs. That is a careful check and not a proof.

## The beat, before and now

Measured on the finished files by one script for all lands. "Line" is how far the beats stand from one straight grid over the whole piece, in windows of 12 seconds: spread and most. "Own" is the tempo found in each window. "Felt" is the share of beats with a clear stroke within 40 ms, and "gap" the longest run without one. "Pulse" is how much stronger the strokes are on the half beats than between them, where 1 is no beat. Density is strokes a second in the three thirds of the piece.

| | Tempo found | Line, ms | Own | Felt | Gap | Pulse | Density | Loudness of thirds, dB |
|---|---|---|---|---|---|---|---|---|
| A before | 102.85 | 59, 127 | 96.9 to 103.6 | 52% | 13 | 2.1 | 1.4, 2.3, 3.6 | -21, -20, -17 |
| **A now** | 74.00 | 2, 4 | 73.9 to 74.0 | 96% | 1 | 9.4 | 3.2, 3.5, 3.5 | -18, -17, -19 |
| B before | 102.05 | 43, 108 | 94.5 to 107.9 | 46% | 46 | 1.8 | 0.5, 1.8, 3.8 | -21, -19, -17 |
| **B now** | 70.00 | 1, 2 | 70.0 to 70.0 | 100% | 0 | 17.3 | 1.5, 1.7, 1.6 | -19, -18, -18 |
| C before | 73.55 | 30, 67 | 72.5 to 74.7 | 53% | 7 | 1.8 | 1.4, 3.5, 4.5 | -20, -19, -17 |
| **C now** | 70.00 | 4, 7 | 69.9 to 70.1 | 92% | 1 | 4.3 | 5.4, 5.1, 5.2 | -18, -19, -18 |

The script finds the same tempo by itself as we gave it, in all three. C has the weaker pulse because the amplifier trembles in its own time, about five times a second.

## Less robotic, by numbers

"Heard" is the calm piece Eric knows. "Real" is the riff player's whole recording. The riff of C is that recording, cut.

| Guitar | Heard | Round one, A | A | B | C, riff | Real |
|---|---|---|---|---|---|---|
| Two strokes on one note, how alike (1.00 is the same) | 0.87 | 0.84 | 0.88 | 0.91 | 0.97 | 0.89 |
| The same, most alike tenth | 0.96 | 0.95 | 0.93 | 0.94 | 0.98 | 0.96 |
| Loudness from stroke to stroke, dB | 1.9 | 3.4 | 2.4 | 3.1 | 1.9 | 3.1 |

| Whistle, held notes | Heard | A | B | C | Real whistler |
|---|---|---|---|---|---|
| Share of the pitch movement that is one steady wave, % | 96 | 67 | 64 | 53 | 51 |
| How far the loudness wavers inside a note, dB | 0.7 | 3.2 | 3.3 | 3.3 | 3.4 |
| Loudness from note to note, dB | 0.9 | 3.3 | 2.3 | 3.1 | 4.0 |

Trumpet, loudness from note to note: 1.9 dB in the heard piece, 2.0 and 2.6 in A and B of round one, 2.7 and 2.5 now, 4.3 for a real solo.

The riff of C has takes that are very alike because its player repeats the same figure evenly. No take of the riff is used twice before the last bar.

## The files

| | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | First second | Loudest half second | Last 1.8 s | Silence |
|---|---|---|---|---|---|---|---|---|
| A | -18.0 | -2.0 | 58 | 24, 71, 5 | -2.2 | +4.9 | -7.2 | none |
| B | -18.0 | -1.9 | 55 | 24, 71, 5 | +1.4 | +6.3 | -9.2 | none |
| C | -18.0 | -3.9 | 61 | 33, 62, 5 | -0.4 | +5.6 | -5.8 | none |

"Phone" is the share of energy from 500 Hz to 4 kHz. The last four columns are in dB against the piece's usual level. The largest jump from one sample to the next is 5.7 to 6.5 times the usual one around it, where 14 is the alarm. Spectrogram pictures of all three were looked at: no holes, no hard cuts, and the picture of the first ten seconds is like that of the last ten.

A lead stands 3 dB over all the rest, in at least one of five octaves, for this share of its time: whistle 77, 73 and 81 percent (A, B, C), harmonica 100, 89 and 83, trumpet 92 and 90, ocarina 80 and 80. The whistle that doubles the ocarina in B does so for 43 percent.

## Weak points

- **C repeats.** Its chords come from three rounds of 6.9 seconds that go round about three times. One chord movement fills the whole piece.
- **In C the ring of a chord ends sooner** than its player let it. The joins show no jump in the numbers, but an ear may notice a chord that stops.
- **The trumpet of A and B** is still joined from single notes and more even than a real solo.
- **The tunes that used to ride** are now played at 70 to 74 beats a minute. They may sound slow, or lose their swing.
- **The whistle** is a sine wave that moves as a person's did.
- **Whose hands.** That the uploader played the trembling chords is inferred from the user's name and the series of guitar loops. The page does not say it in words. The whistler of 699254 says that recording was made for a television series. Both pages say CC0.
- The Freesound files are the site's previews (MP3, about 128 kbit/s), as for all our Freesound sources.
