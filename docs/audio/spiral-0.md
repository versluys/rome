# Spiral 0: the listening test (#241)

What was made, how, what it measures, and what was dropped. Nobody on the agent side can hear. Everything here is a measurement or a design choice. Only Eric can say whether any of it sounds right.

## Rebuild it

```
pip install -r scripts/audio/requirements.txt      # and ffmpeg
python scripts/audio/build.py <target> --cache <dir>
```

| Target | Makes | Runs where |
|---|---|---|
| `music` | two scores | anywhere that reaches GitHub |
| `clash`, `cues` | three clashes; the files for the battle | the `audio-build` workflow (needs Freesound) |
| `voices` | every voice line (`voices-qwen` and `voices-chatterbox` only record takes) | the `audio-build` workflow (needs Hugging Face, about 40 minutes the first time) |
| `all` | all of it | the `audio-build` workflow |
| `check` | nothing; measures what is in `assets/audio/` and fails if a rule is broken | anywhere |

Sources are pinned: GitHub sample libraries and voice models to a commit, Freesound files to a checksum (`scripts/audio/freesound.sha256.json`). The build also re-reads each Freesound page and stops if it no longer says CC0. Voice models choose at random from a fixed seed, so a rebuild on another kind of processor may give a slightly different take.

## Clash: three versions, 8.5 seconds

All three follow one script (`clash.py`, `fight`), so only the material differs: running feet for 1.9 seconds, 46 shield blows and 16 blade blows along the line in about half a second, then pairs of men trading flurries, thinning out at the end. Each blow gets a distance of 9 to 34 metres, which makes it quieter and duller and adds one bounce off the ground.

- **A, recordings.** Eight CC0 recordings from Freesound (a public sound library) plus drums, a box drum and struck iron from VCSL. Single blows are cut out by finding sudden jumps in level. The blades were small and recorded close, so they are lowered 2 to 6 half-steps and choked. A shield blow is a wooden knock, a muted drum and a little iron together. The crowd is about 11 to 16 seconds of volunteers at a game sound conference in 2024, copied and lowered.
- **B, code only.** Struck wood and iron are sums of dying tones at the uneven spacing real plates and bars have, plus short noise. Voices are a buzzing source through mouth-shaped filters.
- **C, both.** The two sets share the same scene.

**Likely weak points.** A: the crowd was recorded in a room, includes women, and says "charge" in American English. The blades are knives, a machete and garden tools, not swords. No free recording of a sword on a wooden shield with a clear license was found. B: calculated voices tend to sound like a machine or a swarm, and no measurement here can rule that out.

## Music: one piece for each army, about 30 seconds

These are not rivals. The page shows them as two groups, so the answer for each is "good enough to build on" or not.

Original scores in `music.py`, played by a small sample player on VSCO 2 CE and VCSL. Both build and then stop on a last blow, because the lines are about to meet.

- **Aquilar** (`music-a.mp3`). E in the Andalusian scale (E F G# A B C D), a 12-count with flamenco stresses, hand claps, box drum, plucked strings, frame drum. Horns, trombones, tuba and trumpets call in open fifths.
- **Morivik** (`music-b.mp3`). D minor on five main notes over a held drone. A folk harp stands in for a lyre, a recorder for a bone flute, a bowed psaltery for a bowed lyre. An old trombone, bent and overdriven, stands in for the carnyx (the tall Gaulish war horn). Shields are beaten on beats 2 and 4 near the end.
- **A ready-made CC0 piece** was not used. A ready-made piece would show what someone else can write, not what we can build on.

**Likely weak points.** Sampled brass has one player's attack repeated, so the quick calls may sound stiff. The trombone may not pass as a carnyx.

## Voices: five lines, two tools

| | A: Qwen3-TTS 1.7B VoiceDesign | B: Chatterbox |
|---|---|---|
| License, code and model | Apache-2.0 | MIT |
| Voice | made from our own written description; no recording of a person was used | copies a made-up voice that tool A spoke |
| Note | | puts an inaudible mark in its output that says it is computer speech. We leave it in. |

Each English line and the war cry had five takes, the crowd's cry ten. An open speech recognizer (Whisper small, MIT) wrote down what it heard. Takes it misread were ranked down. Among the rest the script prefers a voice near 250 to 350 Hz with more energy at 1 to 4 kHz than below 600 Hz, which is how a man's shout differs from his speech. The best three were treated, heard again, and the first still understood was kept. The treatment is the same for both tools: less chest, more edge, light squeeze, set 14 metres away outdoors with a faint echo.

**War cry: "Ad arma!" ("To arms!"), said ahd AR-mah.** Caesar, who was there, says a Roman army in Spain raised this shout in 49 BC as it hurried out to cut him off (*Civil War* 1.69, "conclamatur ad arma"). They were his enemies in a civil war, not his own men. Livy, writing about 20 to 30 BC, quotes the words as shouts in the street (3.15), but of an event more than 400 years before his time, so that scene is his telling. It is a call to arms, not a cry known from the moment of contact. Ancient writers describe that roar but give no words we can rely on. Eric may want another line.

**Tried and dropped**
- **"Miles, faciem feri!"** ("Soldier, strike the face!", Caesar at Pharsalus in Florus 2.13, written well over a century later). Both tools said it well, but the recognizer wrote English swearing for "faciem" again and again. An English ear may do the same.
- **Parler-TTS Mini v1.1** (Apache-2.0). It ran, but read the lines instead of shouting: it had less energy at 1 to 4 kHz than below 600 Hz in nearly every take, where the other two mostly had more. "Cavalry" also came out as "Calvary".
- **Bark** (its page says research purposes only) and **Dia** (research and education) were ruled out on their model pages.
- **Freesound files under CC BY**, which would need a credit in the game, and a set of old Hollywood effects posted as CC0, because we take nothing from films.

## Cues for the battle

- `clash.near`: ten single blows of 0.7 seconds or more, a recorded blow and a coded blow layered: five on shields, three blade on blade, two that scrape.
- `clash.crowd`: a 10 second loop, version C's material laid on a circle so the end runs into the start. It is FLAC (compressed without loss), not MP3, because MP3 adds a little silence at each end that some browsers leave in, and that would be heard as a gap on every pass. Chromium decodes it to exactly 441,000 samples. The site caniuse.com lists Safari support in full from version 13, for the plain audio player. It has not been tried on an iPhone.

If Eric picks A or B for the clash, the cues must be rebuilt from that set.

## Measurements

Taken from the finished files with ffmpeg's ebur128 meter. LUFS is loudness as the ear weighs it, and dBTP is the highest peak. Total size of `assets/audio/` is 3.33 MB. Versions inside a group are within 0.2 LU of each other. The loop's join: the step from last to first sample is 0.76 of a usual step, and the level changes by 0.6 dB across it. `python scripts/audio/build.py check` prints this again. Sources and licenses are in `assets/audio/licenses.json`.

| File | Seconds | LUFS | dBTP | Recognizer heard |
|---|---|---|---|---|
| cues/clash-crowd.flac | 10.0 | -20.0 | -11.5 |  |
| cues/clash-near-1.mp3 | 0.7 | -19.4 | -2.5 |  |
| cues/clash-near-10.mp3 | 0.7 | -19.5 | -2.2 |  |
| cues/clash-near-2.mp3 | 0.7 | -19.7 | -1.7 |  |
| cues/clash-near-3.mp3 | 0.7 | -19.5 | -2.0 |  |
| cues/clash-near-4.mp3 | 0.7 | -19.5 | -3.5 |  |
| cues/clash-near-5.mp3 | 0.7 | -19.6 | -4.3 |  |
| cues/clash-near-6.mp3 | 0.7 | -19.7 | -1.7 |  |
| cues/clash-near-7.mp3 | 0.7 | -19.7 | -1.2 |  |
| cues/clash-near-8.mp3 | 0.7 | -19.4 | -1.8 |  |
| cues/clash-near-9.mp3 | 0.7 | -19.5 | -2.2 |  |
| listen/clash-a.mp3 | 8.5 | -18.0 | -1.9 |  |
| listen/clash-b.mp3 | 8.5 | -18.0 | -4.6 |  |
| listen/clash-c.mp3 | 8.5 | -18.0 | -2.3 |  |
| listen/music-a.mp3 | 30.5 | -18.0 | -1.7 |  |
| listen/music-b.mp3 | 29.5 | -18.0 | -1.7 |  |
| listen/voice-charge-a.mp3 | 2.56 | -16.0 | -7.9 | Cabaret, charge! |
| listen/voice-charge-b.mp3 | 1.89 | -15.9 | -5.4 | Cavalry charge! |
| listen/voice-crowd-a.mp3 | 5.43 | -16.0 | -7.1 | Adarma! |
| listen/voice-crowd-b.mp3 | 4.77 | -16.0 | -6.9 | Adarma! Adarma! Adarma! |
| listen/voice-cry-a.mp3 | 2.39 | -15.9 | -8.3 | Adarma! Adarma! |
| listen/voice-cry-b.mp3 | 1.84 | -16.0 | -5.5 | Adarma! Adarma! |
| listen/voice-flank-a.mp3 | 2.41 | -16.0 | -6.2 | Our flank is failing! |
| listen/voice-flank-b.mp3 | 1.66 | -16.1 | -6.9 | Our flake is failing! |
| listen/voice-hold-a.mp3 | 2.01 | -16.0 | -8.8 | Hold the line! |
| listen/voice-hold-b.mp3 | 1.37 | -16.0 | -7.3 | Hold the line! |
| listen/voice-pursue-a.mp3 | 2.99 | -16.0 | -8.6 | They are breaking after them! |
| listen/voice-pursue-b.mp3 | 2.48 | -16.0 | -6.6 | They are breaking after them! |

Two finished lines were misheard once: "Cavalry, charge!" by tool A as "Cabaret, charge!" and "Our flank is failing!" by tool B as "Our flake is failing!". The crowd by tool A was written down as one shout, though it holds three. The recognizer guesses from context and is not a person, so a pass is not proof that a line is clear either.
