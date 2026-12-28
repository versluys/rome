# Three versions of Morivik's music, second round (#403)

These are the three for Morivik on the listening page. The game plays none of them. No agent can hear: everything below is a measurement or a design choice, and only Eric can say whether it is steady, calm and human enough.

**What Eric said.** Of the first pieces: "The strings for the three new factions sound too robotic." Of the first round of options, after hearing all nine: "There is no consistent beat with any of the options. Don't increase the tempo later, just keep it chill for the whole song. It's background music."

**What changed.** In the first round the beat leaned, wandered and waited for breaths, and each piece had a slow part and then a faster one. All of that is gone.
- One tempo and one meter from the first stroke to the last. Every player stands on the same straight row of beats.
- A quiet groove starts in the first bar and never stops: great drums struck softly, a hand drum in the manner of a bodhran (the Irish frame drum) and a plucked double bass.
- The quick reel is gone, and so are the runs of sticks and the big last strokes.
- What made the players less even stays: several recordings per note in turn, slurs, slides, cuts, rolled chords, uneven loudness, breath and bow at the start of a note.

## Rebuild them

```
python scripts/audio/build.py options-morivik --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_morivik.py`. It needs GitHub and three Freesound previews, no model. The three files were built twice and came out byte for byte the same (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3).

## The three

| | A | B | C |
|---|---|---|---|
| Beats a minute | 66 | 70 | 68 |
| Meter | three to a bar | a slow six, two beats to a bar | four to a bar |
| Who keeps the beat | harp, plucked bass, drums | plucked bass, drums | recorded guitar, plucked bass, drums |
| Who has the tune | flute, then fiddle | flute, then low flute with a small one | two recorded fiddlers and a flute, in turn |

**A, the slow tune Eric knows (58 s, 21 bars).** Two bars of groove, eight of the flute, four of the fiddle's answer, two of groove, then the second half of the tune on the fiddle.
- The harp plays six notes in every bar and never rests.
- The flute is now the player from B, whose breath gets louder, brighter and softer within a phrase.
- The second half of each beat comes a little late (27 thousandths of a second), the same in every beat.

**B, fewer strings (59 s, 32 bars of six).** The flute tune in A, which used to be quick, now goes at the calm speed with a rocking lilt. Then the low flute answers for four bars, and half of the tune returns on the low flute with a small flute an octave above. The only string is the plucked bass.

**C, real players (57 s, 16 bars).** The old 14-string guitar plays from the first bar to the last. Two violin phrases by one player and two by another take turns over it with two phrases of the flute. In between there is a bar or so of only the groove.
- The recordings were played in free time, so every note start was moved onto the beat. A script finds each stroke of the guitar and each note of the violins. The first 45 thousandths of a second of a note stay as they were played. The sound held after that is made longer or shorter by laying short overlapping pieces down again where their waves meet. The pitch does not change.
- The guitar comes out 5 percent quicker than it was played. The usual change of one note against its played length is 5 percent, one in ten changes by more than 12 to 14, and the most is 19. A small part of the player's own unevenness is kept, 7 thousandths of a second at most.
- The violins: the usual change is 9 percent. Ten of 24 notes change by more than 10: held notes made up to 24 percent longer, a grace note 27 percent longer, short notes up to 16 percent longer or shorter, and one held note a third shorter. This is more than the 8 percent we aimed for.
- The moved sound was compared with the played one at the same place in the music. The loudness of the violins strays by 0.1 to 0.4 dB (one sigma) and dips by 4 dB at most. That of the guitar strays by 1 dB. In a few places it dips by 9 to 12 dB for a moment, probably where a stroke comes a little later than the script expects, but that was not proved.
- The guitar is lowered by 0.15 of a half step and the improvised violin raised by 0.1, to meet the other instruments.

**The drums are not an even row.** Each bar has a low stroke, a middle one and light ones between: low, light, light, middle, light, light in B. They always come together with a plucked string. Nothing in the three imitates the music, language or ceremony of a Native nation. There is no voice and no recording sold or named as Native. The flutes are baroque recorders with the cuts of an Irish player.

## Sources

All are CC0 1.0. The license files on GitHub were read at the pinned commits and the Freesound pages were read on Dec 28, 2026.

| Source | By | Used in | What the page says |
|---|---|---|---|
| [mournful violin2.aif](https://freesound.org/s/90061/) | cottager | C | "I played this violin for background music for a book on tape." |
| [balalaika-esque.aiff](https://freesound.org/s/91983/) | cottager | C | "me playing a small antique 14-string guitar tuned dadgad to make it sound like an ethnic instrument" |
| [violin improv.wav](https://freesound.org/s/276887/) | christopherbrooks | C | "This is a recording on an old italian violin of me improvising" |
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | Versilian Studios | A, B, C | solo violin short and long, great drums, plucked double bass |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | Versilian Studios | A, B, C | baroque recorders short and long, folk harp, frame drums, bass drum |
| [Bagpipe](https://github.com/freepats/bagpipe/tree/496f2f6e82f226d650e270c0f0ad5febbebec249) | FreePats project | A, B, C | the drones, not the melody pipe |

`strokes.files.txt` and `breaths.files.txt` list more files of the first two libraries, at the same commits as before.

**Found and not used in the music.**
- [Irish Trad music Navvy on the shore](https://freesound.org/s/819225/) by studioste, CC0, opens with ten seconds of a fiddle reel and is the closest thing to what Eric describes. The tune is called traditional, but the earliest trace a search turned up is a record of 1973. That does not show it is old enough to be free everywhere, and the page does not name the players. It was only measured.
- [Arkansas Traveler](https://freesound.org/s/135127/) by ecfike, CC0, is played by the uploader's teacher and not by the uploader. It was only measured.
- Wikimedia Commons holds fiddlers recorded by Swedish Radio in the 1950s, for example a [reel from 1957](https://commons.wikimedia.org/wiki/File:Reel_-_SMV_-_SVA_BB_5364_30.wav), given out under CC0 by the Swedish Performing Arts Agency. The players did not upload them, so our rule leaves them out. It is the best place to look if that rule is ever relaxed for archives.

## The leads

A and B play the leads listed in `lands.md`. Two short lines are ours and not listed there. A slash is a bar.

- **B, the low flute's answer.** `E4 G4 A4 E4 / D4 E4 D4 A3`. Steps: `+3 +2 -5 -2 +2 -2 -5`
- **C, flute over the guitar** (from the first round). `A4 D5 E5 F5 E5 D5 C5 A4 / G4 A4 C5 E5 D5 / F5 E5 D5 E5 G5 F5 E5 / D5 C5 A4 C5 D5`. Steps: `+5 +2 +1 -1 -2 -2 -3 -2 +2 +3 +4 -2 +3 -1 -2 +2 +3 -2 -1 -2 -2 -3 +3 +2`

Both were compared from memory with well known airs, reels and film themes and match none known to us. The recorded violin phrases (`A B C B A B C D`, `C B A E`, `A B C D E D`, `A B C A C E`, `A B G D`) and the guitar figure (`F E D C D A`) were written down by a pitch tracker and compared in the same way. There was no database to search, so this is a careful check and not a proof.

## Is there a steady beat?

One script read every file. "Stray" is how far the beats of any 12 seconds lie from one straight row laid over the whole piece, usual and most. "Own tempo" is the tempo found in each 12 seconds alone. "Felt" is the share of beats with a clear stroke on them, and "gap" the longest run of beats without one. "Strength" is strokes on the beat and halfway against strokes elsewhere, where 1 means no beat.

| | Tempo | Stray, ms | Own tempo | Felt, gap | Strength | Strokes a second, in thirds | Loudness, in thirds, dB |
|---|---|---|---|---|---|---|---|
| A, first round | 111 at best | 31 (67) | 111 to 125 | 49%, 8 | 2.7 | 1.8, 3.7, 4.8 | -20, -19, -17 |
| **A, now** | 66 | 1 (3) | 66.0 to 66.1 | 100%, 0 | 9.9 | 2.3, 2.5, 2.4 | -19, -18, -19 |
| B, first round | 110 at best | 34 (63) | 100 to 123 | 39%, 8 | 1.8 | 1.7, 2.6, 3.8 | -20, -20, -17 |
| **B, now** | 70 | 4 (9) | 70.0 | 100%, 0 | 4.7 | 2.4, 2.2, 2.6 | -18, -18, -18 |
| C, first round | 65 at best | 59 (156) | 63 to 72 | 48%, 9 | 2.0 | 1.5, 3.6, 5.2 | -21, -19, -17 |
| **C, now** | 68 | 3 (7) | 67.9 to 68.1 | 100%, 0 | 7.1 | 4.9, 4.4, 4.5 | -19, -18, -18 |

The script finds the same tempo by itself when it is not told. With everything under 450 Hz taken away, as on a phone, the beat is still felt on every beat (strength 10.2, 5.5 and 6.8). B's strength is lower because its light strokes lie on the thirds of a beat, which the script counts as off the beat.

## Has it become robotic again?

The same script as in the first round, on each player alone with its echo. "Alike" compares every two notes of one pitch, the middle pair and the most alike tenth: 1.00 would be the same sound twice. "Same" is the share of pairs over 0.98.

| Player | Alike | Same | Usual step in loudness from note to note, dB |
|---|---|---|---|
| Heard piece, slow fiddle | 0.87, 0.93 | 0.5% | 1.7 |
| A, fiddle | 0.71, 0.91 | none | 2.1 |
| C, recorded air | 0.85, 0.92 | none | 1.9 |
| Heard piece, slow flute | 0.92, 0.95 | none | 2.5 |
| A, flute | 0.88, 0.95 | none | 4.3 |
| B, flute and low flute | 0.92, 0.96 and 0.85, 0.92 | 0.2%, none | 4.2 and 3.9 |
| C, flute | 0.87, 0.94 | none | 4.8 |
| A [real recorder](https://freesound.org/s/324085/) | 0.91, 0.97 | 3.6% | 7.6 |
| Heard piece, harp | 0.87, 0.95 | 0.8% | 3.4 |
| A, harp | 0.85, 0.93 | 0.6% | 2.7 |
| C, guitar as played | 0.57, 0.79 | none | 4.9 |
| C, guitar moved onto the beat | 0.58, 0.81 | 0.2% | 4.8 |
| Plucked bass, A, B and C | 0.89 to 0.92, 0.96 | 1.1 to 1.5% | 4.1 to 5.7 |

Notes of a tune stand about 8 thousandths of a second (one sigma) round the beat and 4 behind it, drums and bass 3, harp 4. In C the violin's slurred notes slide into place, so their pitch arrives up to about 35 thousandths after the beat, and once 50.

The air between the overtones of the flute, which may have been heard as hiss, is 7 dB lower in B and 5 dB lower in C than in the first round.

## The files

| File | Seconds | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | Largest sample jump | KB |
|---|---|---|---|---|---|---|---|
| morivik-a.mp3 | 57.95 | -18.0 | -2.2 | 41 | 24, 69, 6 | 5.1 | 793 |
| morivik-b.mp3 | 58.56 | -18.0 | -1.9 | 46 | 24, 75, 1 | 4.8 | 801 |
| morivik-c.mp3 | 57.24 | -18.0 | -2.1 | 53 | 18, 77, 6 | 7.2 | 784 |

"Phone" is the share of energy from 500 Hz to 4 kHz. No file has a silence inside. The jump is against the usual jump around it, and the alarm for a click is 14. Bars with only the groove are 2 to 5 dB softer than those with a tune. The tune stands 3 dB over everything else in at least one octave for 88, 83 and 98 parts of 100 of the time.

## Thin tones that never moved

A and B at first had thin tones at fixed pitches from start to end, for example 4215 Hz in A and 4732 Hz in B, 28 and 29 dB over their surroundings. They came from the bagpipe drone: the recording of the low pipe, `drone_G2_1.flac`, has a row of loud overtones up to 11 kHz. The low drone is now the recording of the higher pipe, `drone_G3_3.flac`, played an octave slower, and in A and B the drones are cut gently above 1300 Hz. The strongest such tone above 1800 Hz is now 10 dB over its surroundings in A. In B and C there is none over 8 dB. C never used the low pipe and did not change.

## Likely weak points

- **C's violins were bent to the beat.** They were played freely, and ten notes were changed by 11 to 32 percent. The numbers show no holes, but they do not say whether the phrasing still sounds natural.
- **C's guitar was played to sound like a balalaika.** It may sound more eastern than Celtic, and now it is there from start to end. From the eighth bar on, much of what it played before comes again.
- **C's two violinists and the guitarist never met.** They are laid over each other in the same key. Their recordings are preview files from Freesound (MP3), and the slow air has an echo of its own.
- **A's harp and the plucked basses are the least varied players.** The harp's loudness is more even than in the first piece, and in the first round of A no two of its notes were nearly the same.
- **The groove is the same in every bar,** by design. In a long session it may wear thin.
- **A's fiddle is still built from pieces,** and B's flutes are recorders with breath added in code.
- **The drums are soft.** If Morivik should feel heavier, they can come up without touching the tempo.
