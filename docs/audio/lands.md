# The soundtrack of the lands (#403)

Each of the three other lands on the campaign map has two pieces of music, `calm` and `travel`. They take turns for as long as the camera is over that land. The valley keeps `music.calm` and `music.travel`. No agent can hear, so everything here is a measurement or a design choice, and only Eric can say whether it sounds right.

| Land | Idea | Beats a minute, home note | Its own page |
|---|---|---|---|
| Almadena | Spanish guitar and ney | 72, A | [land-almadena.md](land-almadena.md) |
| Tallas | a western at an easy walk: trumpet, harmonica, whistle | 70, E | [land-tallas.md](land-tallas.md) |
| Morivik | great drums, wooden flutes, drones | 70, A | [land-morivik.md](land-morivik.md) |

**What Eric asked for.** Dec 27: "Over Almadena, it is a spanish/moorish guitar blended with persian. Tallas is based on ennio morricone, like good the bad and the ugly. Morivik is heavy drums, flutes, celtic with a native american bent. The valley is the roman strings and flute that we have." Dec 28, for all music on the map: "Don't increase the tempo later, just keep it chill for the whole song. It's background music."

**History.** Six first pieces of Dec 27 were replaced. On Dec 28 Eric picked one piece for each land by ear. That piece is `calm`, unchanged but for its end, and `travel` was written to go with it.

## Rebuild it

```
pip install -r scripts/audio/requirements.txt      # and ffmpeg
python scripts/audio/build.py lands --cache <dir>   # or almadena, tallas, morivik for one land
python scripts/audio/build.py check
```

The build needs GitHub and Freesound, and no model. The same versions give the same bytes (ffmpeg 9.0, numpy 2.3.5, scipy 1.16.3). Another ffmpeg may write other bytes.

## How it is built

| File in `scripts/audio` | What is in it |
|---|---|
| `land_almadena.py`, `land_tallas.py`, `land_morivik.py` | one land each: its beat, its players, its tunes, and the two functions `calm` and `travel` |
| `lands.py` | what they share: recorded notes brought in tune, drums, wind, the mix, and the measurements of the check |
| `campaign.py`, `LANDS` | what each file must measure |
| `sources.py`, `*.files.txt`, `freesound.sha256.json` | where every recording comes from, pinned |

`build.py` calls `calm` and `travel` of `land_<land>.py`. The mix sets each player to a wanted loudness against the lead, counted over the moments in which that player plays.

## The rules for every piece

- **One tempo** from the first beat to the last, on one straight grid. No part gets faster, and nobody joins later to build it up.
- **The two pieces of a land are one evening:** same tempo, home note, players and mood, with other tunes or another order.
- **The beat runs on through the join.** The next piece begins 1.8 seconds before the end of the last. Lengths and first beats are chosen so that its first beat falls on a beat of the one before.
- **What `build.py check` asks of each file:** 55 to 62 seconds, -18 LUFS, a peak under -1 dBTP, 40 percent or more of the energy from 500 Hz to 4 kHz (where a phone speaks), no silence longer than half a second, a first second no louder than the piece, and the last 1.8 seconds at least 10 dB under the usual level. All six files together may take 3.1 MB. They are stereo, 32 kHz and 64 kbit/s.
- **Sources are CC0 1.0** or made by our own scripts. License rows name a library as a whole, not each recording in it. The names of the recordings are in the scripts and the lists.

## Original tunes

Each land's page lists its leads note by note, with the steps between the notes. Openings and steps were compared with well known tunes of the same kind, from memory. There was no database to search, so this is a careful check and not a proof.

In Tallas no lead ever rises by a fourth. The best known call of the western that Eric named swings over a fourth and back.

## Morivik and Native music

Nothing in it imitates the music, language or ceremony of a Native nation. There is no voice, no chant and no even row of drum strokes. That heritage is heard only from real speakers and players, if Eric asks for it. [land-morivik.md](land-morivik.md) says what is there instead.

## Under the calls of the map

The seasons play A, D, F, E, with an F sharp in spring and summer. Almadena's scale has an F and a B flat, a half step from their F sharp and A. This is the price of the Moorish scale. The game turns the music down 16 dB under a call.
