# The music of Morivik (#403)

`music.morivik.calm` is version B of the listening page, which Eric picked on Dec 28, 2026. `music.morivik.travel` is its companion, and he has not heard it yet. On the map the two take turns for hours. No agent can hear: everything here is a measurement or a design choice, and only Eric can say whether it sounds right.

What Eric asked for: "Morivik is heavy drums, flutes, celtic with a native american bent." And of the first versions: "There is no consistent beat with any of the options. Don't increase the tempo later, just keep it chill for the whole song. It's background music."

## Rebuild it

```
python scripts/audio/build.py morivik --cache <dir>
python scripts/audio/build.py check
```

The score and the players are in `scripts/audio/land_morivik.py`. It needs GitHub and nothing else. Both files were built twice and came out byte for byte the same (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3).

## The two pieces

Both stand on A with a bright third and a flat seventh, at 70 beats a minute, in a slow six with two beats to a bar and the same lilt in every beat. The band is the same: a tenor, a small and a low wooden flute, great drums struck softly, a hand drum, a plucked double bass and the drones of a bagpipe. There is no fiddle and no harp. The table counts bars of four beats, which are two bars of six.

| Bars | Calm: the song | Travel: the air |
|---|---|---|
| 1 | groove alone | groove alone |
| 2 to 5 | the song on the tenor flute | the air's second part on the low flute, the small flute an octave above |
| 6 to 9 | the song goes on | the air on the tenor flute |
| 10 and 11 | the low flute answers | the air goes on |
| 12 and 13 | half of the song on the low flute, the small flute an octave above | the air goes on |
| 14 and 15 | the same goes on | the low flute answers |
| 16, 17 | groove alone, last stroke | groove alone, last stroke |

**The calm piece is the picked one, sample for sample, until its last 2.6 seconds.** There the end falls away over 2.6 seconds instead of 2.0. The map begins the next piece 1.8 seconds before the end, and `build.py check` wants the last notes 10 dB down by then. With 2.0 they were only 8.2 down, now they are 10.6. The loudness, 32 kHz and 64 kbit/s follow the other music of the map.

**One runs into the other in time.** The companion is 0.37 seconds shorter and its first beat comes 0.19 seconds sooner, so that its beats fall in with those of the song in both directions, if the next piece begins exactly 1.8 seconds before the end. The game looks ten times a second, so it may begin up to about 0.1 seconds late.

**The drums are not an even row.** Each bar has a low stroke, a middle one and light ones between: low, light, light, middle, light, light. A plucked string comes with both beats. Nothing here imitates the music, language or ceremony of a Native nation. There is no voice and no recording sold or named as Native. The flutes are baroque recorders with the cuts of an Irish player.

## Sources

All are CC0 1.0. The license file of each was read at the pinned commit.

| Source | Used for |
|---|---|
| [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) | great drums, plucked double bass |
| [VCSL](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e) | tenor, alto and bass baroque recorders (`recorders.files.txt`), frame drums, bass drum |
| [Bagpipe](https://github.com/freepats/bagpipe/tree/496f2f6e82f226d650e270c0f0ad5febbebec249) | the drones, not the melody pipe |

Made in code: a part of the breath in the flutes, the very soft wind and the room.

**The low drone** is the recording of the higher pipe, `drone_G3_3.flac`, played an octave slower. The recording of the low pipe, `drone_G2_1.flac`, has loud overtones up to 11 kHz, which stood in the music as thin tones that never moved.

## The leads, note by note

A slash is a bar of four beats. "Steps" are the distances from note to note in half steps. C4 is middle C. Short ornaments and octave doublings are left out.

- **The song** (calm). `A4 B4 C#5 E5 / D5 C#5 B4 A4 / B4 D5 G5 E5 / D5 C#5 B4 A4 / C#5 E5 A5 / G5 E5 D5 E5 / G5 E5 D5 B4 D5 / C#5 B4 A4`
  Steps: `+2 +2 +3 -2 -1 -2 -2 +2 +3 +5 -3 -2 -1 -2 -2 +4 +3 +5 -2 -3 -2 +2 +3 -3 -2 -3 +3 -1 -2 -2`
- **Its answer** (calm). `E4 G4 A4 E4 / D4 E4 D4 A3`
  Steps: `+3 +2 -5 -2 +2 -2 -5`
- **The air** (travel). `E5 F#5 C#5 / B4 / B4 D5 C#5 A4 / B4 / E5 F#5 A5 / F#5 E5 / C#5 B4 D5 B4 / A4`
  Steps: `+2 -5 -2 +0 +3 -1 -4 +2 +5 +2 +3 -3 -2 -3 -2 +3 -3 -2`
- **Its second part** (travel), sounding an octave lower, with the small flute at this height. `A4 F#4 A4 B4 / C#5 B4 A4 / F#4 D5 C#5 B4 / A4`
  Steps: `-3 +3 +2 +2 -2 -2 -3 +8 -1 -2 -2`
- **Its answer** (travel), new. `E4 D4 E4 F#4 / E4 C#4 B3 A3`
  Steps: `-2 +2 +2 -2 -3 -2 -2`

The song is the flute tune of the first Morivik pieces, slowed down. The air and its second part are the tunes of the first slow piece, raised from G to A, with each of their bars of three set over four beats. `lands.md` says how those were checked. The two answers were compared from memory with well known airs, reels and film themes. They match none known to us, but they are short and made of common steps. There was no database to search, so this is a careful check and not a proof.

## Is there a steady beat?

"Stray" is how far the beats of any 12 seconds lie from one straight row laid over the whole piece, usual and most. "Felt" is the share of beats with a clear stroke on them. "Strength" is strokes on the beat and halfway against strokes elsewhere, where 1 means no beat.

| | Tempo | Stray, ms | Felt | Strength | Strokes a second, in thirds | Loudness, in thirds, dB |
|---|---|---|---|---|---|---|
| Calm | 70 | 4 (9) | 100% | 4.7 | 2.2, 2.4, 2.6 | -17.8, -18.4, -19.0 |
| Travel | 70 | 1 (4) | 100% | 5.4 | 2.4, 2.2, 2.5 | -18.2, -17.8, -19.7 |
| Calm, then travel | 70 | 4 (10) | 100% | 5.0 | 2.3, 2.5, 2.3 | |
| Travel, then calm | 70 | 4 (11) | 100% | 5.1 | 2.3, 2.4, 2.3 | |

The last two rows are the pieces laid over each other as the map does it. The script finds 70 by itself in all of them. Around the join no half second is a hole, and the peak stays at -1.6 dB.

## The files

| File | Seconds | LUFS | Peak, dBTP | Phone, % | Low, middle, high, % | Last 1.8 s, dB | Largest sample jump | KB |
|---|---|---|---|---|---|---|---|---|
| music-morivik-calm-1.mp3 | 58.56 | -18.0 | -2.0 | 46 | 24, 75, 1 | -10.6 | 4.5 | 458 |
| music-morivik-travel-1.mp3 | 58.19 | -18.0 | -2.1 | 41 | 27, 71, 1 | -11.4 | 5.4 | 455 |

- "Phone" is the share of energy from 500 Hz to 4 kHz, and 40 is asked. No file has a silence inside. The alarm for a click is a jump of 14.
- **Against the picked file,** the calm piece differs by 0.3 dB or less in every octave from 31 Hz to 8 kHz. Above that it has 3.8 dB less, because the map's music is sampled at 32 kHz.
- **Against the calm piece,** the companion differs by 1.1 dB or less up to 4 kHz.
- **Thin steady tones** above 1800 Hz: none over 8 dB in either.
- The tune stands 3 dB over everything else in at least one octave for 84 and 80 parts of 100 of the time.

## Likely weak points

- **Eric has not heard the companion.** Its tune moves in longer notes than the song.
- **The companion on a phone** only just passes, 41 percent where 40 is asked.
- **Four short notes of the air** stand only 0 to 1 dB over the band.
- **The two pieces are very alike** by design: 0.99 of 1.00 in color. Over hours that may wear thin.
- **Morivik and the valley's calm piece** lie at 0.95 in color, a coarse number that does not see which instrument plays.
- **The groove is the same in every bar,** by design.
- **The F sharp of the air** lies a half step from the F of the autumn and winter call. The music leans on such a note for 55 percent of the companion, against 29 for the calm piece. The game turns the music down under a call.
