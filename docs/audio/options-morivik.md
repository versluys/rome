# Three versions of Morivik's music (#403)

Eric, Dec 28: "The strings for the three new factions sound too robotic. Give me a listening page with 3 options for each faction soundtrack so I can dial you in." These are the three for Morivik. The game plays none of them. No agent can hear: everything below is a measurement or a design choice, and only Eric can say which one sounds like people.

## Rebuild them

```
python scripts/audio/build.py options-morivik --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/options_morivik.py`. It needs GitHub and three Freesound previews, no model. The three files were built twice and came out byte for byte the same (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3).

## The three

**A, the same tunes, played by a person (58 s).** The slow tune in G for flute and then fiddle, then the reel in A, both as Eric heard them.
- Every short note of the reel is now a bow stroke that was recorded short, with the bite of the bow in it. There are four takes for each recorded pitch, and those of neighboring pitches are borrowed, so no take comes back soon.
- About half of the notes share a bow with one or two others. The later ones are the left hand only: a held recording, begun at another place each time, joined without a new attack.
- Long notes are turned by a roll (a touch from above and one from below) inside one bow. Strokes on the push are louder and often take an open string with them. The open strings ring on after the bow leaves.
- The harp gives each string its own small faults in pitch, brightness and force, and each pluck lands at another place on the string. The strings of a chord are not struck together.
- Nobody plays to a clock. The fiddle leads, leans forward and settles over two bars, and takes a breath. The others follow it.

**B, fewer strings (59 s).** Great drums and wooden flutes over pipe drones. The slow flute tune in G, then the quick one in A, which returns with a second flute an octave higher. A low flute answers in the gaps. The only string is one held double bass note, about 7 seconds with its fade, that carries the change from G to A.
- One breath pressure drives the flutes. Blown harder, a note is louder, brighter, a little higher and has more air. Phrases swell and fall over two bars, notes that lead are pushed, and passing notes are soft.
- Seven soft flute notes are held up a little, because the pipes, the low flute or a drum would bury them.

**C, real players (60 s).** Whole phrases from three recordings of people playing.
- From 2.3 s: 29 seconds of a slow fiddle air in A minor, in two long phrases, in the player's own free time. The great drums strike where the fiddle comes to rest.
- From 29 s: 28 seconds of an old 14-string guitar tuned D A D G A D, up to the player's own ending. It repeats a figure of sixteen pulses, and the player's pulse wanders by about 15 thousandths of a second. The script finds every pulse in the recording and sets each drum stroke and flute note there.
- Twice a second fiddler comes in over the guitar, with two improvised phrases.
- The flutes are played as in B. Seven notes are held up over the guitar.
- Nothing is stretched. Only the improvised phrases are retuned, by a tenth of a half step.
- The harp and the sampled fiddle of A are left out.

## Sources

All are CC0 1.0. The license files on GitHub were read at the pinned commits and the Freesound pages were read on Dec 28, 2026.

| Source | By | Used in | What the page says |
|---|---|---|---|
| [mournful violin2.aif](https://freesound.org/s/90061/) | cottager | C | "I played this violin for background music for a book on tape." |
| [balalaika-esque.aiff](https://freesound.org/s/91983/) | cottager | C | "me playing a small antique 14-string guitar tuned dadgad to make it sound like an ethnic instrument" |
| [violin improv.wav](https://freesound.org/s/276887/) | christopherbrooks | C | "This is a recording on an old italian violin of me improvising" |
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | Versilian Studios | A, B, C | solo violin short and long, great drums, cellos, double bass |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | Versilian Studios | A, B, C | baroque recorders short and long, folk harp, frame drums, bass drum |
| [Bagpipe](https://github.com/freepats/bagpipe/tree/496f2f6e82f226d650e270c0f0ad5febbebec249) | FreePats project | A, B, C | the drones, not the melody pipe |

`strokes.files.txt` and `breaths.files.txt` list more files of the first two libraries, at the same commits as before.

**Found and not used in the music.**
- [Irish Trad music Navvy on the shore](https://freesound.org/s/819225/) by studioste, CC0, opens with ten seconds of a fiddle reel and is the closest thing to what Eric describes. The tune is called traditional, but the earliest trace a search turned up is a record of 1973. That does not show it is old enough to be free everywhere, and the page does not name the players. It was only measured.
- [Arkansas Traveler](https://freesound.org/s/135127/) by ecfike, CC0, is played by the uploader's teacher and not by the uploader. It was only measured.
- Wikimedia Commons holds fiddlers recorded by Swedish Radio in the 1950s, for example a [reel from 1957](https://commons.wikimedia.org/wiki/File:Reel_-_SMV_-_SVA_BB_5364_30.wav), given out under CC0 by the Swedish Performing Arts Agency. The players did not upload them, so our rule leaves them out. It is the best place to look if that rule is ever relaxed for archives.

## The new lead

A and B play the leads listed in `lands.md`. C has one new lead, the flute over the guitar. A slash is a round of sixteen pulses.

- **C, flute.** `A4 D5 E5 F5 E5 D5 C5 A4 / G4 A4 C5 E5 D5 / F5 E5 D5 E5 G5 F5 E5 / D5 C5 A4 C5 D5`
  Steps: `+5 +2 +1 -1 -2 -2 -3 -2 +2 +3 +4 -2 +3 -1 -2 +2 +3 -2 -1 -2 -2 -3 +3 +2`

It was compared from memory with well known airs, reels and film themes and matches none known to us. It does not open with the season figure A, D, F, E. The two recorded fiddle phrases (`A B C B A B C D`, then `A B C D E D C B C D C B A B C E A`) and the guitar figure (`F E D C D A`) were written down by a pitch tracker and compared in the same way. There was no database to search, so this is a careful check and not a proof.

**Morivik and Native music.** Nothing in the three imitates the music, language or ceremony of a Native nation. There is no voice, no recording sold or named as Native, and no even row of drum strokes. The flutes are baroque recorders that play bagpipe scales, or natural D minor in C, with the cuts of an Irish player.

## Is it less robotic?

The same script read every line. The reels were read on the fiddle alone, before the mix. "Real reel" is the solo opening of the Navvy recording. "Real teacher" is three stretches of 15 seconds of Arkansas Traveler.

| Fiddle reel | Heard piece | A | Real reel | Real teacher |
|---|---|---|---|---|
| Two strokes of one note, how alike (middle, and the most alike tenth) | 0.90, 0.96 | 0.73, 0.86 | 0.81, 0.91 | 0.71 to 0.88, 0.89 to 0.94 |
| Pairs of strokes that are nearly the same sound (over 0.98) | 1.7% | none | none | none |
| Note starts around the beat, spread in ms | 4.9 | 9.7 | 9.6 | 7.4 to 8.9 |
| Drift of the beat over a phrase, ms (widest) | 2 (14) | 13 (55) | 18 (80) | 19 to 22 (79 to 90) |
| Loudness, usual step from note to note, dB | 3.5 | 3.1 | 3.0 | 2.9 to 4.4 |
| Time to full sound of a short stroke, ms | 15 | 30 | 29 | 40 to 50 |
| Loudness over a phrase, spread in dB | 1.7 | 1.9 | 1.9 | 2.8 to 3.2 |

| Other lines | Heard piece | New | Real |
|---|---|---|---|
| Harp against C's guitar: how alike | 0.80, 0.94 | A: 0.81, 0.92 | 0.58, 0.78 |
| Harp against C's guitar: pairs nearly the same | 2.4% | A: none | none |
| Harp against C's guitar: spread around the beat, ms | 5.7 | A: 11.0 | 14.6 |
| Slow fiddle against C's air: how alike | 0.87, 0.93 | A: 0.72, 0.90 | 0.82, 0.91 |
| Flute against a [real recorder](https://freesound.org/s/324085/): how alike | 0.88, 0.96 | B: 0.85, 0.93 | 0.91, 0.97 |

The flutes of B and C were played again after a first version whose loudness was too even. This table reads each note that the score asks for, 66 in B and 25 in C. The recorder has no score, so a script had to find its notes.

| Flute | B, first | B, now | C, first | C, now | Real recorder |
|---|---|---|---|---|---|
| Loudness, usual step from note to note, dB | 2.5 | 5.6 | 1.6 | 5.6 | 7.5 |
| Loudness, softest to loudest note, leaving out a twentieth at each end, dB | 8.2 | 14.1 | 5.7 | 13.3 | 22.4 |
| Brighter for each dB louder, dB | -0.41 | 0.23 | 0.04 | 0.41 | 0.60 |
| Higher for 10 dB louder, hundredths of a half step | 2.7 | 6.9 | 0.0 | 6.2 | 0.0 |
| Weakest note against the rest of the band, dB | 1.3 | 1.0 | -7.0 | 0.2 | |
| Notes weaker than the band in every octave | 0 | 0 | 2 | 0 | |

If the script has to find the notes in B's quick tune too, it cuts the 47 notes into 115 pieces and reads a step of 4.5 dB. The first version read 3.1 that way, and the recorder reads 7.6.

How it was read. "Alike" is the correlation of two pictures of the first tenth of a second, 5 steps by 28 bands from 200 Hz, in dB. The beat is the best row of evenly bending steps through the note starts. The time to full sound runs from a tenth to nine tenths of the rise.

## The files

| File | Seconds | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | Largest sample jump | KB |
|---|---|---|---|---|---|---|---|
| morivik-a.mp3 | 58.12 | -18.0 | -2.0 | 49 | 27, 67, 7 | 5.0 | 795 |
| morivik-b.mp3 | 59.09 | -18.0 | -1.8 | 47 | 20, 79, 2 | 5.4 | 809 |
| morivik-c.mp3 | 59.73 | -18.0 | -1.9 | 58 | 18, 77, 6 | 5.9 | 818 |

"Phone" is the share of energy from 500 Hz to 4 kHz. No file has a silence inside. The jump is against the usual jump around it. The alarm for a click is 14. The lead stands 3 dB over everything else in at least one octave for 93, 82 and 99 parts of 100 of the time. In B the drums share the lead by design.

## Likely weak points

- **A's fiddle is still built from pieces.** The numbers lie near a real player's, but they do not measure whether a slur sounds like a finger or like a cross-fade. A real player also drifts more than A does.
- **A's strokes vary a little more than a real reel's.** Takes from neighboring pitches are borrowed, which may sound uneven.
- **C's fiddler plays a sad, slow air and already has an echo on the recording.** It is a real person, but it is not a reel.
- **C's guitar was played to sound like a balalaika.** It may sound more eastern than Celtic.
- **C's two fiddlers and the guitarist never met.** They are laid over each other in the same key, not playing together.
- **C's recordings are preview files** from Freesound (MP3), not the originals, which need an account.
- **B's flutes are recorders,** with breath added in code. Their loudness still covers a smaller range than the real recorder's, and on loud notes they carry far more air than it does.
- **B's flutes stand further forward than in the first version.** The file has a set loudness, so the great drums came out 1.6 dB softer.
- **A's flute still has the even breath** of the first version. A was not touched.
