# The soundtrack of the lands (#403)

**Dec 28, 2026.** Eric listened to other versions and picked one each for Almadena and Morivik. Those four pieces are described in [land-almadena.md](land-almadena.md) and [land-morivik.md](land-morivik.md), and what stands below about these two lands is history. Tallas is being made anew. For all music on the map Eric asked for one steady beat and no faster part: "Just keep it chill for the whole song. It's background music."

Six pieces, two each for Almadena, Tallas and Morivik: one calm, one that moves. The valley keeps `music.calm` and `music.travel`, byte for byte. No agent can hear. Everything here is a measurement or a design choice, and only Eric can say whether it sounds right.

What Eric asked for on Dec 27: "Over Almadena, it is a spanish/moorish guitar blended with persian. Tallas is based on ennio morricone, like good the bad and the ugly. Morivik is heavy drums, flutes, celtic with a native american bent. The valley is the roman strings and flute that we have."

## Rebuild it

```
pip install -r scripts/audio/requirements.txt      # and ffmpeg
python scripts/audio/build.py lands --cache <dir>   # or tallas, almadena, morivik for one land
python scripts/audio/build.py check
python scripts/audio/tools/apart.py assets/audio/cues
```

The score is `scripts/audio/lands.py`. It needs GitHub and nothing else: no Freesound, no model. All six pieces were built a second time from the committed code and came out byte for byte the same (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3). Another ffmpeg may write other bytes.

## The six pieces

| Cue | Home note and scale | Beats a minute | Form | Lead | Drums |
|---|---|---|---|---|---|
| `music.almadena.calm` | A, B flat, C sharp, D, E, F, G: Hijaz, or Phrygian dominant | 72, free bars | 13 bars of 4: guitar alone, tremolo over D minor, C, B flat, A, dulcimer over a drone, close | guitar, then dulcimer | large and small frame drum, a slow walk |
| `music.almadena.travel` | the same | rounds of twelve counts, 2.4 s each | 17 rounds: claps and chords, guitar tune, run, dulcimer and lute, run, all, stop | guitar, then dulcimer and lute | darbuka, frame drum, claps, castanets |
| `music.tallas.calm` | E minor with no F | 66 | 12 bars of 4: guitar, whistle, harmonica answers, whistle higher over the choir, guitar | whistle | one low drum, six strokes in all; a rattle |
| `music.tallas.travel` | A minor with no F | 104, each beat in three | 18 bars: riff, tune, riff, trumpet, all, ring | ocarina and whistle, then trumpet | wood and snare as hooves, bass drum |
| `music.morivik.calm` | G with a bright third; an F in the harp in bars 2 and 4 | 63, in threes | 15 bars: drums and drones, flute twice, fiddle with flute above, close | wooden flute, then fiddle | great drums, sticks, hand drum |
| `music.morivik.travel` | A with a bright third and a flat seventh, no F | 112 | 19 bars: drums with a flute call, flute tune, reel, last stroke | wooden flute, then fiddle | great drums in uneven groups, a rolling frame drum |

## What plays

Every source is CC0 1.0. The license file of each was read at the pinned commit on Dec 27, 2026.

| Source | Used for |
|---|---|
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | trumpet, solo violin, violins, violas, cellos, double bass, the great drums |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | ocarina, harmonica, tenor and alto recorder, folk harp, bells, anvil, whip, shaker, wood block, snare, bass drum, frame drums, tambourine, finger cymbal, cymbal |
| [Spanish classical guitar](https://github.com/freepats/spanish-classical-guitar/tree/6f4eb1b092acc88f5448cea1a0001bd07b971af8) | the guitar of Almadena, the soft second guitar of Tallas |
| [Electric Guitar FSBS (clean)](https://github.com/freepats/electric-guitar-FSBS-clean/tree/192cf0d9bf2c4ba6ead8e3524ba3f78818e4fe91) | the twanging guitar of Tallas |
| [World percussion](https://github.com/freepats/world-percussion/tree/e54eb2912a0d6d4444ab205d52f778e27da0fc96) | darbuka, hand claps, castanets |
| [Hungarian zither](https://github.com/sfzinstruments/hungarian_zither/tree/973d9445ba890661a4f4cd8e417d36134fb5f337) | the dulcimer of Almadena |
| [Bagpipe](https://github.com/freepats/bagpipe/tree/496f2f6e82f226d650e270c0f0ad5febbebec249) | the drones of Morivik, not its melody pipe |

**The guitars are recorded, not made.** No synthetic string was needed.

**Made in code:** the whistle (a sliding sine wave with breath around it), the wordless choir (rows of pulse waves sent through the resonances of a mouth; no voice was recorded or copied), the wind, the breath added to the flutes, the trembling and the spring echo of the electric guitar, and every room.

**Not what the name says:** the dulcimer is a plucked zither string, doubled a hair out of tune and struck again and again. The low lute is the Spanish guitar, played four half steps slower and in pairs, with slides. The wooden flute is a baroque recorder.

Each recording is measured and brought in tune when it is loaded. The zither lay up to a third of a half step flat, some ocarina and violin notes a fifth to a third of one off.

## The leads, note by note

A slash is a bar line. "Steps" are the distances from note to note in half steps. C4 is middle C. These are the sounding notes, with short ornaments and the octave doublings left out.

- **Tallas calm, whistle.** `E5 G5 D6 / C6 B5 G5 / A5 C6 B5 / E5 / E6 D6 B5 C6 / A5 G5 A5 / B5 D6 C6 B5 / G5 E5`
  Steps: `+3 +7 -2 -1 -4 +2 +3 -1 -7 +12 -2 -3 +1 -3 -2 +2 +2 +3 -2 -1 -4 -3`
- **Tallas calm, harmonica.** `D5 B4 / C5 A4`
  Steps: `-3 +1 -3`
- **Tallas travel, ocarina and whistle.** `A4 B4 C5 / G5 E5 D5 / C5 E5 D5 B4 / A4 C5 D5 E5 / G5 E5 D5 A4`
  Steps: `+2 +1 +7 -3 -2 -2 +4 -2 -3 -2 +3 +2 +2 +3 -3 -2 -5`
- **Tallas travel, trumpet.** `C5 D5 E5 G5 / E5 G5 A5 C6 / B5 A5 G5 / E5 G5 A5`
  Steps: `+2 +2 +3 -3 +3 +2 +3 -1 -2 -2 -3 +3 +2`
- **Almadena calm, guitar.** `E4 F4 E4 D4 C#4 A#3 D4 / C#4 D4 C#4 A#3 A3 / A4 G4 F4 E4 F4 D4 / E4 D4 C#4 A#3 A3`
  Steps: `+1 -1 -2 -1 -3 +4 -1 +1 -1 -3 -1 +12 -2 -2 -1 +1 -3 +2 -2 -1 -3 -1`
- **Almadena calm, tremolo.** `F5 E5 D5 F5 / E5 F5 G5 E5 / D5 F5 D5 A#4 / C#5 A#4 C#5 E5 C#5`
  Steps: `-1 -2 +3 -1 +1 +2 -3 -2 +3 -3 -4 +3 -3 +3 +3 -3`
- **Almadena calm, dulcimer.** `A5 A#5 A5 G5 F5 G5 / F5 G5 F5 E5 D5 E5 C#5`
  Steps: `+1 -1 -2 -2 +2 -2 +2 -2 -1 -2 +2 -3`
- **Almadena travel, guitar.** `E4 F4 E4 D4 C#4 D4 E4 C#4 / D4 E4 F4 E4 D4 E4 D4 A#3 / E4 F4 G4 A4 G4 F4 E4 / F4 E4 D4 E4 C#4 D4 C#4 A#3 A3`
  Steps: `+1 -1 -2 -1 +1 +2 -3 +1 +2 +1 -1 -2 +2 -2 -4 +6 +1 +2 +2 -2 -2 -1 +1 -1 -2 +2 -3 +1 -1 -3 -1`
- **Almadena travel, dulcimer and lute.** `A5 A#5 A5 G5 F5 A5 G5 F5 E5 / G5 A5 G5 F5 E5 G5 F5 E5 D5 / F5 G5 F5 E5 D5 F5 E5 D5 C#5 / E5 F5 E5 D5 E5 D5 C#5 A#4 C#5 A4`
  Steps: `+1 -1 -2 -2 +4 -2 -2 -1 +3 +2 -2 -2 -1 +3 -2 -1 -2 +3 +2 -2 -1 -2 +3 -1 -2 -1 +3 +1 -1 -2 +2 -2 -1 -3 +3 -4`
- **Morivik calm, flute.** `D5 E5 B4 / A4 / A4 C5 B4 G4 / A4 / D5 E5 G5 / E5 D5 / B4 A4 C5 A4 / G4`
  Steps: `+2 -5 -2 +0 +3 -1 -4 +2 +5 +2 +3 -3 -2 -3 -2 +3 -3 -2`
- **Morivik calm, fiddle.** `G4 E4 G4 A4 / B4 A4 G4 / E4 C5 B4 A4 / G4`
  Steps: `-3 +3 +2 +2 -2 -2 -3 +8 -1 -2 -2`
- **Morivik travel, flute.** `E5 / D5 C#5 A4 / A4 B4 C#5 E5 / D5 C#5 B4 A4 / B4 D5 G5 E5 / D5 C#5 B4 A4 / C#5 E5 A5 / G5 E5 D5 E5 / G5 E5 D5 B4 D5 / C#5 B4 A4`
  Steps: `-2 -1 -4 +0 +2 +2 +3 -2 -1 -2 -2 +2 +3 +5 -3 -2 -1 -2 -2 +4 +3 +5 -2 -3 -2 +2 +3 -3 -2 -3 +3 -1 -2 -2`
- **Morivik travel, the reel.** `A4 E5 A4 C#5 E5 A5 G5 E5 D5 E5 C#5 A4 B4 C#5 / D5 B4 D5 G4 B4 D5 B4 G5 E5 D5 B4 G4 A4 B4 / C#5 B4 A4 C#5 E5 A4 C#5 E5 A5 B5 A5 G5 E5 D5 C#5 B4 / D5 B4 G4 B4 D5 G5 E5 D5 C#5 A4 B4 G4 A4 / A5 E5 A5 C#5 E5 A5 B5 G5 E5 G5 D5 E5 C#5 A4 / B4 D5 G5 D5 B5 G5 D5 B4 A4 B4 D5 E5 G5 E5 D5 B4 / C#5 E5 A5 E5 C#5 A4 E4 A4 C#5 E5 A5 B5 A5 G5 E5 / D5 G5 E5 D5 B4 D5 A4 B4 C#5 A4 E4 G4 A4`

### How they were checked

- **By counting.** In Tallas no lead ever rises by a fourth (+5), so nothing in it can swing over a fourth and back. The best known call of the western that Eric named does exactly that. The longest back and forth of any Tallas lead is four notes over a third, in the trumpet, and one of them is held for almost two beats.
- **By comparing** the openings and their steps with the well known themes of that composer, and with well known airs, reels and guitar pieces. This was done from memory. There was no database of tunes to search, so it is a careful check and not a proof.
- **Two leads were changed on the way.** The first trumpet line opened A, B, C, B, G, E, which was too close for comfort to the shape of another famous theme by the same composer. The first tremolo opened A, D, F, E, which is the season figure of the valley. Both were written anew.
- **What is only style** and belongs to nobody: the falling chords D minor, C, B flat, A; rounds of twelve stressed on 1, 4, 7, 9 and 11; a chord broken upward at the head of a reel.

### Morivik and Native music

Nothing in it imitates the music, language or ceremony of a Native nation. There is no voice and no chant. There is no even row of drum strokes: in the calm piece the strokes after the first fall in other places in each bar, and in the other piece they lean 1, the half after 2, and 4, then shift. The flute plays the scale of the bagpipe with the short cuts of an Irish flute player, not the minor five-note scale sold as "Native flute". What Eric asked for is in two things only: the size of the drums and the breath in the flute.

## Measurements

From the finished files, as in `spiral-4.md`. "Phone" is the share of energy from 500 Hz to 4 kHz. "Low" is under 250 Hz, "middle" 250 Hz to 2 kHz, "high" over 2 kHz.

| File | Seconds | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | KB |
|---|---|---|---|---|---|---|
| music-almadena-calm-1.mp3 | 46.80 | -18.0 | -2.7 | 54 | 20, 72, 8 | 366 |
| music-almadena-travel-1.mp3 | 43.40 | -18.0 | -1.8 | 48 | 22, 69, 9 | 425 |
| music-tallas-calm-1.mp3 | 46.60 | -18.0 | -4.0 | 71 | 18, 74, 8 | 365 |
| music-tallas-travel-1.mp3 | 43.80 | -18.0 | -4.8 | 63 | 22, 71, 7 | 429 |
| music-morivik-calm-1.mp3 | 45.20 | -18.0 | -2.2 | 42 | 25, 71, 4 | 354 |
| music-morivik-travel-1.mp3 | 44.30 | -18.0 | -2.0 | 42 | 31, 64, 4 | 433 |

Together 2.43 MB. The calm pieces are at 64 kbit/s and the others at 80. All six are sampled at 32 kHz.

**How they run.** In dB against each piece's own usual level.

| Piece | First second | Loudest half second | Last 1.8 s | Silence inside |
|---|---|---|---|---|
| almadena calm | -4.8 | +6.3 | -36.7 | none |
| almadena travel | -8.3 | +6.0 | -32.6 | none |
| tallas calm | -4.9 | +5.1 | -33.7 | none |
| tallas travel | -6.5 | +5.4 | -24.9 | none |
| morivik calm | -4.9 | +5.0 | -39.1 | none |
| morivik travel | -6.9 | +5.8 | -24.7 | none |

- **Clicks.** The largest jump from one sample to the next is 6.5 to 8.8 times the usual jump around it. None passes 14, which was the alarm.
- **Lead and ground,** measured on the players before they are mixed. While a lead plays, it stands 3 dB or more over everything else together in at least one of five octaves (250 Hz to 8 kHz) for 88 to 97 parts of 100 of the time.
- **Quick notes.** In the reel the level rises 6 dB at a usual note and in the guitar tune 5 dB. Before the bow was made to leave each note the reel had no rise at all.

### Apart from each other

`apart.py` compares the first three seconds. 1.00 is the same.

| Pair | Notes | Color |
|---|---|---|
| Almadena calm and Tallas calm | 0.47 | 0.38 |
| Almadena calm and Morivik calm | 0.03 | 0.45 |
| Tallas calm and Morivik calm | 0.18 | 0.80 |
| Almadena travel and Tallas travel | 0.58 | 0.76 |
| Almadena travel and Morivik travel | 0.46 | 0.74 |
| Tallas travel and Morivik travel | 0.62 | 0.77 |
| Tallas calm and Morivik travel | 0.71 | 0.88 |
| Valley calm and Tallas travel | 0.89 | 0.85 |

"Color" is coarse: energy in 24 bands, not which instrument plays. The closest pairs differ most in what the number cannot see. Over a whole piece the two calm ones of Tallas and Morivik share their notes (0.93), because E minor without F and G without F are the same six notes. Home note, drums and lead tell them apart, not the scale.

### Under the calls of the map

The seasons play A, D, F, E, with an F sharp in spring and summer. The table counts the seconds in which one of the three strongest notes of the music is a half step from a note of the call and not in the call itself.

| | Valley calm | Valley travel | Almadena calm | Almadena travel | Tallas calm | Tallas travel | Morivik calm | Morivik travel |
|---|---|---|---|---|---|---|---|---|
| Spring, summer, good news, % | 43 | 66 | 86 | 85 | 52 | 44 | 60 | 64 |
| Autumn, winter, % | 17 | 20 | 50 | 54 | 23 | 15 | 5 | 52 |

- **Tallas and Morivik** lie where the valley lies, except the moving piece of Morivik in autumn and winter: its C sharp is a half step from D.
- **Almadena clashes in spring and summer and with good news.** Its F meets their F sharp, and its B flat their A. This is the price of the Moorish scale, and any home note has it somewhere. In autumn and winter D, E, F and A are all in the scale.
- The game already turns the music down 16 dB under a call, which should hide most of it. That was not measured with the new pieces.

## For whoever connects them

- The cues are in the manifest under the names in the first table, one file each, named like `cues/music-tallas-calm-1.mp3`.
- Same loudness as the valley's pair, so the same gain should fit.
- The last notes are 25 to 39 dB down in the last 1.8 seconds, so the next piece can begin there as it does today.
- Unpacked, 46.8 seconds of stereo take about 18 MB at 48 kHz. Two at once is what the map holds today.

## Likely weak points

- **The whistle and the choir are the riskiest sounds,** because they are made in code. The whistle could pass for a synthesizer and the choir for an organ.
- **The zither may sound more like a harpsichord** than a santur when it is struck quickly.
- **The recorder is a clean instrument.** The breath is noise we added, and it may sound laid on.
- **The violin was recorded in long notes.** In the reel each is cut to about a tenth of a second, so the bow has no real attack.
- **The guitar has one recording for each note.** Repeated notes, as in the tremolo, differ only in loudness, brightness and time.
- **Morivik on a phone** only just passes: 42 percent where 40 is asked. The low strokes are there as their overtones.
- **License rows name a library as a whole,** not each recording in it. The names of the recordings are in the `*.files.txt` lists and in `lands.py`.
