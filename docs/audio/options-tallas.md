# Tallas, three versions (#403)

Eric heard the six pieces of the lands and wrote that the strings "sound too robotic", and asked for three options for each land. These are the three for Tallas. He likes the western feel and wants it kept. No agent can hear: everything here is a measurement or a design choice.

```
python scripts/audio/build.py options-tallas --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_tallas.py`. The three files came out byte for byte the same when built a second time.

## The versions

| | Seconds | What it is |
|---|---|---|
| A, the same tunes, played by a person | 53.9 | The whistle tune and the harmonica of the calm piece (E minor, about 66 beats a minute), then the ocarina and trumpet tunes of the moving piece (A minor, about 104). Every string part is played anew. |
| B, fewer strings | 58.3 | The same tunes with nobody strumming. Wind, bell and whistle, harmonica, hooves that come near, one trumpet, ocarina with whistle, and the hooves go. The guitar plays seven low notes in all. |
| C, real players | 52.7 | E minor. A harmonica player alone, a guitarist's slow riff four times over, the ride of the same guitarist, and 14.3 seconds of a trumpet solo without a cut. Our whistle tune, drums, bells and low strings are fitted to them. |

**What was changed in the strings of A.**

- The guitar is another one: a hollow Gretsch with ten plucked, four muted and two hammered recordings for each fret. A take is never used again within the next three, and often comes from a string one or two frets away.
- Down and up strokes differ in color, in force and in where the pick meets the string. The gallop is one open stroke, then muted ones.
- The left hand slides fret by fret, bends up into notes, hammers on, and leaves the string with a small noise. The tremolo arm moves all strings together, and its speed and depth wander.
- A chord is a hand that falls through the strings. Each string has its own moment and force.
- Violins, violas and cellos sit at two desks. A held note is made of bow strokes of one to three seconds, each from another recording, swelling between the soft and the loud one. The desks turn their bows at different times. Short notes are recorded short strokes. The shake before the canter is a recorded tremolo.
- All players follow one line of time that leans forward in a phrase, settles, and takes a breath before the next one.
- The choir made in code is gone from all three versions.

**The whistle is no longer made from nothing.** In all three versions it takes single notes from three people who whistled: how the pitch and the loudness of each note moved, with the breath in them. Our tune decides which note comes when. None of their tunes is kept.

**How C fits together.** The first guitar is not retuned or stretched. The second lies 0.23 of a half step sharp and is played 1.3 percent slower. The trumpet solo is in F minor and is played 5.8 percent slower, which makes it E minor. The harmonica moves by 0.03 of a half step. One beat of the slow riff lasts almost exactly three strokes of the ride (0.606 s and 3 times 0.201 s), so the change of pace needs no stretching. Hooves, snare and bass drum are set to the second guitarist's own strokes, which run from 148 to 155 beats a minute. There is one edit in his part: his very last stroke came 2.5 seconds later than we play it.

## Sources

All CC0 1.0. The license file of each library was read at the pinned commit, and the page of each Freesound recording was read on Dec 28, 2026. Freesound files are pinned by checksum in `freesound.sha256.json`.

| Source | Used for |
|---|---|
| [Black And Green Guitars](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars/tree/b3b3249d37dc977a1a297bd2dc053e6d9b6b805c), Karoryfer Lecolds, recorded by Brian Wood | the guitars of A, the low notes of B |
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | violins, violas, cellos, double bass, trumpet of A and B |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | harmonica of A and B, ocarina, bells, anvil, whip, rattle, wood blocks, snare, bass drum, cymbal |
| [slip the e to g](https://freesound.org/s/417150/), aceinet | C, the slow guitar |
| [rattle that E](https://freesound.org/s/422529/), aceinet, who calls it "more western than country" | C, the ride |
| [hikmet_naturalmin](https://freesound.org/s/417963/), emirdemirel. "Solo trumpet improvisation performance in minor scale", performer Hikmet Altunbaslier | C, the trumpet, from 53.5 to 67.8 s |
| [Harp 01](https://freesound.org/s/456445/), FullMetalJedi. "Me trying some things on my cheap chinese harp" | C, the harmonica |
| [THE WHISTLE](https://freesound.org/s/699254/), beautifuldaymonster1968 | nine single whistled notes. **Its tune is not used:** the page says it is modeled on a film composer |
| [Whistling_Tunes](https://freesound.org/s/369296/), georgisound, and [Cheery Whistling](https://freesound.org/s/411879/), Yin_Yang_Jake007 | sixteen single whistled notes, no tune |

Passed over: a western harmonica and several "wild west" loops that could quote a film or were made with software, and an acoustic guitar with a capo that did not fit the key of the others.

## The leads

The leads of A and B are those of `lands.md`, checked there. New is the whistle of C. A slash is a bar line, a comma a rest.

- **Notes.** `G5 B5, A5 G5 E5 / D6 E6, D6 B5 A5 / (harmonica) / E6 G6 D6, B5 A5 G5 E5`
- **Steps.** `+4 -2 -2 -3 +10 +2 -2 -3 -2 +7 +3 -5 -3 -2 -2 -3`

It never rises by a fourth, so it cannot swing over a fourth and back. By our pitch tracker the trumpet solo falls by a fourth twice and does not come straight back up either time. The new lead, the solo and the riffs were compared from memory with the famous themes of the western and with well known riffs. That is a careful check and not a proof.

## Less robotic, by numbers

"Heard" is the piece Eric knows, rebuilt so that each player can be measured alone. "Real" is the two guitarists' recordings used in C. The strings of C are those recordings, so its numbers are theirs.

| Guitar | Heard calm | Heard moving | A calm | A moving | Real, slow riff | Real, ride |
|---|---|---|---|---|---|---|
| Two strokes on one note, how alike (1.00 is the same) | 0.87 | 0.92 | 0.84 | 0.91 | 0.90 | 0.83 |
| The same, most alike tenth | 0.96 | 0.97 | 0.95 | 0.95 | 0.96 | 0.92 |
| Distance from an even beat, ms | 12 | 12 | 45 | 16 | 36 | 19 |
| Of that, slow drift over the bars, ms | 3 | 4 | 17 | 10 | 15 | 8 |
| Loudness from note to note, dB | 1.9 | 1.8 | 3.4 | 2.8 | 3.1 | 0.8 (driven amplifier) |
| Attack, ms, middle and range | 37 (3 to 68) | 18 (2 to 49) | 3.5 (2 to 40) | 2.1 (2 to 10) | 8.5 (4 to 31) | 25 (2 to 59) |

A third real recording, clean and picked (417156, not used), gives 0.89, 0.97, 2.5 dB and 7.5 ms.

| Whistle, held notes | Heard | A | B | C | Real whistler |
|---|---|---|---|---|---|
| Share of the pitch movement that is one steady wave, % | 96 | 61 | 70 | 58 | 51 |
| How far the loudness wavers inside a note, dB | 0.7 | 3.2 | 3.0 | 3.3 | 3.4 |
| Loudness from note to note, dB | 0.9 | 3.1 | 2.3 | 2.1 | 4.0 |

- **What this says.** The largest gaps between the heard pieces and real players were in time, in loudness and in the steady wave of the whistle. A now lies near the real players in the first two. How alike two strokes are was already close to a real player's: the old guitar had four takes for most notes. So the likeness of the strokes was not the main fault.
- **Trumpet.** Loudness from note to note is 1.9 dB in the heard piece, 2.0 in A, 2.6 in B and 4.3 in the real solo. A and B are still too even.
- **Low strings.** In the heard moving piece a cello held one bow for a whole bar, and two of eight notes began within 5 ms, which a bow cannot do. The short strokes of A take 39 to 113 ms to rise. The same recorded strokes, measured alone, take 65 to 128. There is no recording of a real string player's phrase beside them.

## The files

| | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | First second | Loudest half second | Last 1.8 s | Silence |
|---|---|---|---|---|---|---|---|---|
| A | -18.0 | -1.8 | 64 | 17, 76, 7 | -7.3 | +7.4 | -24.1 | none |
| B | -18.0 | -1.9 | 64 | 19, 76, 5 | -3.3 | +6.2 | -23.7 | none |
| C | -18.0 | -3.3 | 61 | 23, 73, 3 | -2.7 | +7.6 | -26.0 | none |

"Phone" is the share of energy from 500 Hz to 4 kHz. The last four columns are in dB against the piece's usual level. The largest jump from one sample to the next is 8.8 to 9.1 times the usual one around it, where 14 is the alarm. Spectrogram pictures of all three were looked at: no holes, no hard cuts. In B the level falls about 20 dB from second 31 to 34, when only far hooves and wind are left. That is meant.

A lead stands 3 dB over all the rest, in at least one of five octaves, for this share of its time: whistle 95, 91 and 80 percent (A, B, C), harmonica 95 to 100, trumpet 77, 90 and 73, ocarina 65 and 77. The whistle that doubles the ocarina an octave higher in A is covered by the others most of the time.

## Weak points

- **The guitar of A has a harder attack** than the real recordings, 2 to 4 ms against 8. It could sound more clicky than twangy.
- **The trumpet of A and B** is still joined from single notes.
- **The whistle** is a sine wave that moves as a person's did. It is closer to a person by the numbers, but some of its movement comes from a recording with a long hall echo.
- **The ride in C is a driven electric guitar.** It is denser and rougher than the clean twang of A, and it covers the trumpet in about a quarter of its notes.
- **The solo in C was not played to this guitar.** Its phrases float over the beat.
- **Two licenses rest on the word of the person who uploaded.** The trumpet page names a performer who is not the uploader, and the whistler says she recorded hers for a television series. Both pages say CC0.
- The Freesound files are the site's previews (MP3, about 128 kbit/s), as for all our Freesound sources.
