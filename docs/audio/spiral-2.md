# Spiral 2: the music of the battle (#404), and six voice cues (#405)

Ten pieces of music, five for each of two armies, and the six voice files Eric picked in Spiral 0. The music takes 2.67 MB of the 2.8 MB allowed. No agent can hear. Everything here is a measurement or a design choice, and only Eric can say whether it sounds right.

## Rebuild it

```
pip install -r scripts/audio/requirements.txt      # and ffmpeg
python scripts/audio/build.py <target> --cache <dir>
```

| Target | What it does |
|---|---|
| `fight` | renders the ten pieces, copies the six voices, and writes their rows and cues. Needs only GitHub. About 4 minutes in the `audio-build` workflow |
| `fight-try` | renders the ten pieces into the cache only and prints every measurement |
| `fight-rows` | renders nothing. Copies the six voices and writes the rows and cues of all sixteen from the files on disk. Use it after a merge in which `licenses.json` or `manifest.json` conflict: take the other side's two files, then run this. Needs no network |
| `check` | measures the files on disk and fails if one leaves the contract |

The scores are in `scripts/audio/battlemusic.py`. `SPEC` at its top holds the contract.

## How the pieces fit together

- **One bar is 2.5 seconds in all of them,** and beat 1 of bar 1 is the first sample of the file. The game can leave any loop for another at any bar line.
- **One key for each army.** Aquilar is in E, in the Andalusian scale (E, F, G sharp or G, A, B, C, D). Morivik is in D minor over a held D, with D, F, G, A and C as its main notes. A script read every written note: none is outside the scale except the F sharp in the last chord of Morivik's victory, which is meant.
- **A loop is written as a circle.** What rings past the end lands at the start. The file then repeats its first quarter second at the end, shaped so that the fold in `src/audio/loop.ts` gives back the circle. If FOLD changes there, it must change in `march.py`, where this script reads it, and the loops must be rendered again.
- **Held notes are bowed again at least every two bars, on the bar line,** so a cross-fade there meets a fresh stroke.
- **No single event gives a loop away, as far as numbers show.** Every loop is made of phrases of four bars, and each phrase differs from the last. Horn calls, drum fills and the like come back in every phrase or in every other one. The exceptions are tunes: each phrase of a fighting loop has its own.
- **The balance is set by numbers.** Each player is brought to a chosen loudness against the leading player, counted over the moments in which that player plays.

## What each piece is

The players are the ones of the two pieces Eric kept, from the same free libraries (VSCO 2 CE and VCSL, both CC0). The music is our own. It grows out of `listen/music-a.mp3` and `listen/music-b.mp3`.

**Aquilar** keeps the horn call in open fifths, the turning plucked figure that leans on F against E, and the 12-count with its stresses on 1, 4, 7, 9 and 11. The kept piece is slower, 3.1 seconds to a bar.

- **`battle.aquilar.wait`**, 16 bars. The 12-count is spread over two bars, so it runs at half speed. A held low E, eight different plucked phrases of a few notes, a soft frame drum, one pair of hands far off. A distant horn calls in the third bar of every four. Violins tremble on B, then C.
- **`battle.aquilar.close`**, 12 bars. The full 12-count from the first bar, with short bowed strings. Hand claps and a big drum join after four bars, strummed chords and a rope drum after eight. Horns and trombones call at the end of each four.
- **`battle.aquilar.fight`**, 16 bars. All drums, claps and strings. The trumpet has the tune in the first phrase, runs in the second, hands over to horns and trombones in the third and takes the first tune back, changed, in the fourth. Low brass hits all five stresses in every fourth bar.
- **`battle.aquilar.won`**, 11 seconds. The horn call, climbing through G sharp. Brass over A, G and F, three blows on F, then a long E major chord while the claps run out.
- **`battle.aquilar.lost`**, 11.25 seconds. One horn comes down from F to low E. The drum slows. The plucked string stops on F before it settles on E.

**Morivik** keeps the drone, the harp in 3+3+2, the flute that slides up into its notes, the bowed lyre, the beaten shields and the bent war horn. The kept piece is a little slower, 92 beats a minute against 96.

- **`battle.morivik.wait`**, 16 bars. The drone breathes and there is a little wind. The harp plays its figure at half speed with two notes left out, never the same two in a row. Flute, then bowed lyre lower down, then one war horn far off, in every four bars.
- **`battle.morivik.close`**, 12 bars. Harp and skin drums at full speed. Shields join after four bars, low drums and trembling cellos after eight. The lyre climbs. War horns call in every fourth bar.
- **`battle.morivik.fight`**, 16 bars. War horns call and answer in the first and third phrase. Lyre and flute sing in the second and fourth. Shields fall on beats two and four all through, and the low drums double their speed in every fourth bar.
- **`battle.morivik.won`**, 11 seconds. The horns climb, lyre and flute rise with them, and the last chord is D major. The men then beat their shields freely until it dies away.
- **`battle.morivik.lost`**, 11.25 seconds. The flute comes down alone. One war horn sounds and sinks. The last harp chord has no third, so it is neither bright nor dark.

There are no voices in any of the music, and no chant.

**Version B for Morivik, on the listening page as `battle-morivik-1`.** On Dec 28, 2026 Eric chose the map music of this land: wooden flutes over soft great drums and plucked bass, with no fiddle and no harp. The five pieces above have a harp and bowed strings, and grew out of an older piece that he kept. So he hears both, each as a battle in a minute: 15 seconds of the wait, 15 of the closing, 20 of the fight, then the victory. The game plays A until he chooses. The defeat is not in the clips.

- The band of B is that of `land_morivik.py`: tenor, small and low flute, great drums, hand drum, plucked double bass, bagpipe drones. There is no harp, nothing bowed, no war horn and no shield. The score is in `battle_flutes.py`.
- A bar stays 2.5 seconds, so it changes from piece to piece as A does. It holds three slow beats, 72 a minute, where the map has 70. The tempo is the same from the wait to the victory. Only the strokes in a beat grow in number and force.
- The tunes are the slow air of `music.morivik.travel` and its second part.
- To put B in the game: `MORIVIK = "b"` in `battlemusic.py`, then `build.py fight`. All five pieces of B were built that way into the cache and pass `battlemusic.check`: 42, 44, 44, 61 and 41 percent of the energy where a phone speaks, every bar line struck, and loops that join.
- Weak points: in the fight the tune stands only 0 to 2 dB over the band in three of sixteen bars, by our measure, and the air is a gentle tune for a battle.

**The six voices** are `voice.hold`, `voice.flank`, `voice.charge`, `voice.pursue`, `voice.cry` and `voice.crowd`. They are byte for byte the files Eric picked last, on Dec 28, 2026 on his iPhone (the comment is on PR 414). For `voice.hold`, `voice.charge` and `voice.flank` that is version B, `listen/voice-*-tough.mp3`. For `voice.pursue`, `voice.cry` and `voice.crowd` it is version A, `listen/voice-*-picked.mp3`. Before, he had picked B for all six (#269). The list is `VOICES` in `battlemusic.py`, and `check` compares the files. The three A files are spoken by other voices than B, while the other lines below all have the voice of B. So "They are breaking! After them!" and the war cry of Aquilar can now change voice from one time to the next.

## Measurements

Taken from the finished files with ffmpeg's ebur128 meter. "Phone" is the share of energy from 500 Hz to 4 kHz. For a loop, "Plays" is one round, and the file is 0.25 seconds longer.

| File | Plays, s | LUFS | Peak, dBTP | Phone, % | KB |
|---|---|---|---|---|---|
| battle-aquilar-wait.mp3 | 40.00 | -18.1 | -1.4 | 56 | 394 |
| battle-aquilar-close.mp3 | 30.00 | -18.0 | -2.2 | 45 | 296 |
| battle-aquilar-fight.mp3 | 40.00 | -18.0 | -1.9 | 47 | 394 |
| battle-aquilar-won-1.mp3 | 11.00 | -18.0 | -6.0 | 58 | 108 |
| battle-aquilar-lost-1.mp3 | 11.25 | -18.0 | -5.7 | 70 | 111 |
| battle-morivik-wait.mp3 | 40.00 | -18.0 | -4.2 | 55 | 394 |
| battle-morivik-close.mp3 | 30.00 | -18.0 | -4.2 | 47 | 296 |
| battle-morivik-fight.mp3 | 40.00 | -18.0 | -4.0 | 54 | 394 |
| battle-morivik-won-1.mp3 | 11.00 | -18.0 | -1.3 | 45 | 108 |
| battle-morivik-lost-1.mp3 | 11.25 | -18.0 | -6.1 | 83 | 111 |

All are stereo MP3 at 80 kbit/s and 32 kHz, like the music of the map. In the last quarter second the four endings are 57 to 69 dB under their own level, so they end by themselves. All of `assets/audio/` takes 9.99 MB without the music of the lands (#403), and the limit in `check` is now 14 MB.

### How the loops join

The join is checked by repeating in Python what `src/audio/loop.ts` does, with and without 0.05 seconds of silence at each end. Both ways give the same numbers.

The earlier loops had to join without a change in level. These cannot, because the join is a bar line and a drum or a string is struck on it. So the check asks something else: the level may step up at the join no more, and no less, than it does at the other bar lines of the same loop, give or take 1.5 dB. "Step" is the jump from the last sample to the first against a usual one.

| Loop | Step | Level change at the join, dB | At its other bar lines, least, usual, most |
|---|---|---|---|
| battle.aquilar.wait | 1.52 | +8.6 | 3.6, 9.2, 11.4 |
| battle.aquilar.close | 1.22 | +4.2 | 2.7, 7.1, 11.3 |
| battle.aquilar.fight | 1.78 | +4.4 | 3.1, 6.3, 7.7 |
| battle.morivik.wait | 0.07 | +6.2 | -0.1, 3.4, 5.8 |
| battle.morivik.close | 0.51 | +0.0 | 0.3, 3.8, 6.2 |
| battle.morivik.fight | 3.42 | +3.0 | 2.6, 3.9, 7.8 |

Every loop has a stroke on every bar line, which `check` also asks for. The step of 3.42 in `battle.morivik.fight` is the attack of the big drum on beat 1, close to the limit of 4.

### Cross-fades

Worked out from the finished files: every way to fade over one second from a bar line of one loop into a bar line of another of the same army, 2,560 in all. The level of that second is compared with the two loops. The usual change is -0.8 to +1.0 dB. The worst dips are -4.3 dB, from `battle.morivik.close` to its `wait`, and -4.2 dB for the same move in Aquilar. The highest is +5.4 dB, from Morivik's `wait` to its `close`. No fade falls into a hole. This was done in Python and not in the game.

### What stands out, and how a loop grows

"Once" is how far the loudest quarter second of one phrase rises over that of the usual phrase, in four bands: 100 to 400 Hz, 400 to 1200 Hz, 1.2 to 3.5 kHz and 3.5 to 9 kHz. A thing that happens once in a loop would show there. `check` allows 5 dB, which is our own limit and not the contract's.

| Loop | Once, dB | Softest and loudest bar against the loop, dB |
|---|---|---|
| battle.aquilar.wait | 0.2, 1.5, 1.3, 1.9 | -3.0, +2.7 |
| battle.aquilar.close | 1.0, 0.5, 3.2, 3.7 | -3.8, +2.2 |
| battle.aquilar.fight | 0.2, 1.1, 0.3, 0.1 | -0.4, +0.5 |
| battle.morivik.wait | 0.3, 1.0, 0.4, 1.8 | -2.7, +3.3 |
| battle.morivik.close | 1.5, 2.3, 2.6, 1.3 | -3.3, +2.9 |
| battle.morivik.fight | 0.5, 1.8, 0.2, 1.3 | -1.2, +1.3 |

## Tried and changed

- **Louder drums and claps while the armies wait.** Single claps rose 15 dB over the quiet around them near 5 kHz. They are 5 dB lower now, and the drums 2 dB.
- **A steeper climb in the two `close` loops.** From the last bar back to the first the level fell about 7 dB. It now falls 5.4 in Aquilar and 6.2 in Morivik.
- **More bass drum in Morivik.** The first draft held 35 percent of its energy where a phone speaks in `close` and 39 in `fight`.
- **An empty last beat in Morivik's `wait`.** The join stepped up 9.5 dB where no other bar line passed 5.7. The harp now plays in that beat.

## Likely weak points

- **The two `close` loops build and then start over.** A fight that takes long to begin will hear the climb restart every 30 seconds, about 5 to 6 dB softer. If that bothers him, the last phrase can be kept as a loop of its own.
- **Whether the tune can be heard over the drums is not known.** The balance was set player by player. Nobody measured the finished mix for what leads, and these pieces have many players at once.
- **The fighting loops are dense and even.** Their bars differ by 1 to 2.5 dB. That helps them stay under the clash, and could tire the ear.
- **Aquilar plays faster than the piece Eric kept,** 2.5 seconds to a bar against 3.1, because the contract asks for one bar length. The 12-count in `close` and `fight` may feel hurried.
- **Morivik's bowed lyre plays in two octaves at once** and reaches A5, and C6 in the victory. High bowed strings can be shrill on a phone.
- **The war horns are one old trombone, bent.** They call in half of the fighting loop, so any falseness in them comes back often.
- **The bright last chord of `battle.morivik.won`** is the only F sharp in Morivik's music. It could sound borrowed.
- **The shields that die away in `battle.morivik.won`** could be taken for clapping.
- **80 kbit/s is half of what the listening page has.** Cymbal-like sounds, here the rope drum and the claps, suffer first.
- **A new render may differ slightly** on another version of ffmpeg. `fight-rows` keeps the files as they are.

## The officer's other lines and the war cries

Eric chose all of them on Dec 28, 2026: "All the voices and lines. Base sound and timing on what we did before." They are the lines of `lore/pitches/2026-12-27-battle-voices.md`: 36 in English and 14 war cries for the four armies, 10 of them with the ranks who answer in the same words. The other four cries are too long for a crowd to say together, and the ranks answer those with a shorter cry of the same army. `scripts/audio/officer.py` lists them all.

**The same man.** They are spoken by Chatterbox from a sample of the version B voice, `scripts/audio/voice/officer.flac`. The sample was made again with the recipe of round three, and its two takes measure the same as in that round's log. The treatment is the same too: his voice raised where it is low, roughened, and set 14 m away out of doors.

**The same pace.** Version B takes about 0.30 seconds a syllable. Twelve takes were made of each line. One is chosen that a speech recognizer understands and that keeps that pace, between 0.75 and 1.4 of it. For each file `licenses.json` holds how long it is, how long it should be, what the recognizer heard, and how much the voice is like the sample.

**What cannot be measured.** No tool speaks Latin, Greek, Parthian or Gaulish. The cries are spelled so that an Italian or French voice comes near them, and nobody has checked how they sound. "Boudi!" is a rebuilt word: no text has it.

| Target | What it does |
|---|---|
| `officer-voice` | makes the sample again, and refuses when it is not the one of round three |
| `officer-1` to `officer-4` | nine English lines each |
| `officer-5`, `officer-6` | the war cries and the ranks |
| `officer-rows` | renders nothing. Writes the rows and cues from the files on disk, as `fight-rows` does |

Each of the six has to run on a branch of its own, about an hour each. Afterwards merge the sounds, lay each branch's `licenses.json` in `<cache>/rows/` as `1.json` to `6.json`, and run `officer-rows`.
