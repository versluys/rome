# Spiral 0: the listening test (#241)

Round one comes first, as it was written. What Eric picked and what changed is under "Round two" at the end.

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

(As in round one. Both were rebuilt in round two.)

- `clash.near`: ten single blows of 0.7 seconds or more, a recorded blow and a coded blow layered: five on shields, three blade on blade, two that scrape.
- `clash.crowd`: a 10 second loop, version C's material laid on a circle so the end runs into the start. It is FLAC (compressed without loss), not MP3, because MP3 adds a little silence at each end that some browsers leave in, and that would be heard as a gap on every pass. Chromium decodes it to exactly 441,000 samples. The site caniuse.com lists Safari support in full from version 13, for the plain audio player. It has not been tried on an iPhone.

If Eric picks A or B for the clash, the cues must be rebuilt from that set.

## Measurements, round one

These are the files as Eric first heard them, at commit 5b93968. Round two removed or renamed several. Taken from the finished files with ffmpeg's ebur128 meter. LUFS is loudness as the ear weighs it, and dBTP is the highest peak. Total size of `assets/audio/` is 3.33 MB. Versions inside a group are within 0.2 LU of each other. The loop's join: the step from last to first sample is 0.76 of a usual step, and the level changes by 0.6 dB across it. `python scripts/audio/build.py check` prints this again. Sources and licenses are in `assets/audio/licenses.json`.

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

## Round two

**Eric's picks, Dec 22, 2026.** Clash: A, the recordings. Aquilar and Morivik music: kept. "Hold the line!", "Cavalry, charge!", "They are breaking! After them!" and the war cry by a crowd: Chatterbox. "Our flank is failing!" and the war cry by one man: Qwen. In his words: "Chatterbox is better overall, but a bit too rushed." He also found the battle silent on his iPhone until he zoomed in.

**What changed**
- **Every line now has slower Chatterbox versions,** so one officer can speak them all. On the page, A is the take he heard, unchanged. B is a new, slower take. C is A slowed by the computer with its pitch kept. D, on the two lines where he picked Qwen, is that Qwen take, unchanged. The groups have new ids ending in `-2`, so his answers from round one do not show.
- **Why round one was rushed.** The script ranked takes by clarity and force and never by pace. On all four English lines the winning take came from the highest intensity setting, which also makes Chatterbox speak faster.
- **How B was made.** 12 new takes of each line, with a looser hold on the text, vowels spelled long on the stressed word, and a voice sample that was itself slowed by a quarter. Turning the intensity down cost too much force, so "hold", "flank", "pursue" and the crowd got 12 more with the intensity back up. The ranking now asks for 1.25 to 1.40 times the old length and counts silence between words against a take. B of the one man's war cry is the officer's voice from the other lines, not the younger voice in A.
- **How C was made.** Only the speech is stretched; the silences between words are left nearly as they were. The result is 1.21 to 1.23 times as long, a little under the target.
- **The battle cues come from clash A's recordings only.** `clash.near` keeps ten blows: five on shields, three blade on blade, two where a blade slides off onto a shield (these replace the scrapes, which were made in code).
- **`clash.crowd` is now an MP3** (14 seconds, 160 kbit/s), because FLAC on an iPhone was untested and he heard silence. 77 percent of its energy sits between 500 Hz and 4 kHz and 81 percent above 500 Hz, against 58 percent before, so a phone's small speaker has more to work with. Low drum sounds are held back, not removed.
- **Removed:** clash B and C, the Qwen takes he did not pick, the FLAC loop. The code for clash B is in git at 5b93968.

**The loop's join** was checked by repeating in Python what `src/audio/loop.ts` does: cut quiet ends, fold the last 0.25 seconds into the start. With and without 0.05 seconds of silence at each end, as some browsers leave, 13.75 seconds remain. The step at the join is 0.89 of a usual step. The level moves 0.9 dB across it, where neighbouring tenths of a second inside the loop move 0.8 dB on average.

### Pace and force

Length and silence are of the speech itself, before the outdoor echo. Effort is energy at 1 to 4 kHz against energy below 600 Hz: higher is more like a shout. Attack is how fast consonants rise, and clear is how far the voice's tones stand above the noise between them. Smearing would lower both. For the crowd the numbers are the middle value of single shouts.

| Line | Version | Seconds | Against A | Silence | Effort, dB | Attack, dB | Clear, dB | Recognizer heard |
|---|---|---|---|---|---|---|---|---|
| Hold the line! | A, as heard | 0.81 | 1.00x | 0.00 | +7.6 | 12.2 | 16.8 | Hold the line! |
| Hold the line! | B, new take | 1.06 | 1.31x | 0.07 | +7.7 | 13.5 | 17.3 | Hold the line! |
| Hold the line! | C, stretched | 0.99 | 1.22x | 0.07 | +8.3 | 15.3 | 17.7 | Hold the line! |
| Cavalry, charge! | A, as heard | 1.31 | 1.00x | 0.35 | +5.4 | 18.2 | 16.9 | Cavalry charge! |
| Cavalry, charge! | B, new take | 1.94 | 1.48x | 0.41 | +7.9 | 16.4 | 18.9 | Cavalry! Charge! |
| Cavalry, charge! | C, stretched | 1.61 | 1.23x | 0.33 | +6.3 | 23.1 | 17.7 | Cavalry Charge! |
| Our flank is failing! | A, as heard | 1.11 | 1.00x | 0.23 | +5.8 | 20.7 | 15.8 | Our flake is failing! |
| Our flank is failing! | B, new take | 1.40 | 1.26x | 0.26 | +4.0 | 18.4 | 16.9 | Our flank is failing! |
| Our flank is failing! | C, stretched | 1.36 | 1.23x | 0.31 | +6.9 | 23.4 | 16.7 | Our flake is failing! |
| Our flank is failing! | D, Qwen | 1.83 | 1.65x | 0.46 | +9.7 | 26.0 | 15.7 | Our flank is failing! |
| They are breaking! After them! | A, as heard | 1.95 | 1.00x | 0.46 | +6.1 | 22.7 | 16.1 | They are breaking after them! |
| They are breaking! After them! | B, new take | 2.72 | 1.39x | 0.46 | +4.7 | 16.8 | 16.0 | They are BREAKING! After them! |
| They are breaking! After them! | C, stretched | 2.38 | 1.22x | 0.58 | +5.3 | 23.7 | 16.5 | They are BREAKING! After them! |
| Ad arma!, one man | A, as heard | 1.28 | 1.00x | 0.26 | +11.4 | 20.5 | 14.6 | Adarma! Adarma! |
| Ad arma!, one man | B, new take | 1.70 | 1.33x | 0.10 | +9.9 | 19.6 | 16.9 | Adarma! Adarma! |
| Ad arma!, one man | C, stretched | 1.58 | 1.23x | 0.25 | +11.5 | 24.0 | 15.1 | Adarma! Adarma! |
| Ad arma!, one man | D, Qwen | 1.82 | 1.42x | 0.19 | +10.8 | 14.3 | 18.6 | Adarma! Adarma! |
| Ad arma!, a crowd | A, as heard | 0.67 | 1.00x | 0.00 | +7.6 | 17.4 | 14.0 | Adarma! Adarma! Adarma! |
| Ad arma!, a crowd | B, new take | 0.95 | 1.42x | 0.00 | +12.3 | 14.2 | 16.7 | Adarma! Adarma! Adarma! |
| Ad arma!, a crowd | C, stretched | 0.81 | 1.21x | 0.00 | +7.7 | 19.9 | 14.5 | Adarma! |

**What the numbers say.** C is not smeared by these measures or in its spectrograms (pictures of pitch over time): attack and clear are never lower than in A. B keeps its force within 2 dB of A on every line, and gains some on "charge" and the crowd.

**Weak points**
- "Our flank is failing!" loses 1.8 dB of effort in B. In A and C the recognizer hears "flake" for "flank".
- "They are breaking! After them!" loses 1.3 dB of effort in B.
- "Cavalry, charge!" in B is nearly half as long again as A, past the length asked for. It was the clearest and most forceful take.
- The crowd in A and C ends on a stray shout, because one of its five takes runs on. B does not have it. The recognizer wrote C down as one shout.

**No agent can judge whether these still feel rushed.** The pace is measured, and the target of 25 to 40 percent longer is a guess at what he meant.

### Levels, round two

The three kept pieces and every A and D are the same files, byte for byte, as in round one. Total size is 2.58 MB.

| File | Seconds | LUFS | dBTP |
|---|---|---|---|
| cues/clash-crowd.mp3 | 14.0 | -20.0 | -11.8 |
| cues/clash-near-1.mp3 | 0.7 | -19.7 | -1.8 |
| cues/clash-near-10.mp3 | 0.7 | -19.7 | -1.9 |
| cues/clash-near-2.mp3 | 0.7 | -19.5 | -3.3 |
| cues/clash-near-3.mp3 | 0.7 | -19.5 | -3.6 |
| cues/clash-near-4.mp3 | 0.7 | -19.6 | -4.2 |
| cues/clash-near-5.mp3 | 0.7 | -19.5 | -3.7 |
| cues/clash-near-6.mp3 | 0.7 | -19.7 | -1.3 |
| cues/clash-near-7.mp3 | 0.7 | -19.7 | -1.5 |
| cues/clash-near-8.mp3 | 0.7 | -19.7 | -1.8 |
| cues/clash-near-9.mp3 | 0.7 | -19.6 | -1.7 |
| listen/clash-a.mp3 | 8.5 | -18.0 | -1.9 |
| listen/music-a.mp3 | 30.5 | -18.0 | -1.7 |
| listen/music-b.mp3 | 29.5 | -18.0 | -1.7 |
| listen/voice-charge-current.mp3 | 1.89 | -15.9 | -5.4 |
| listen/voice-charge-slower.mp3 | 2.52 | -16.0 | -6.0 |
| listen/voice-charge-stretched.mp3 | 2.16 | -16.0 | -6.6 |
| listen/voice-crowd-current.mp3 | 4.77 | -16.0 | -6.9 |
| listen/voice-crowd-slower.mp3 | 5.53 | -16.0 | -7.9 |
| listen/voice-crowd-stretched.mp3 | 5.08 | -16.0 | -7.2 |
| listen/voice-cry-current.mp3 | 1.84 | -16.0 | -5.5 |
| listen/voice-cry-qwen.mp3 | 2.39 | -15.9 | -8.3 |
| listen/voice-cry-slower.mp3 | 2.26 | -16.0 | -6.9 |
| listen/voice-cry-stretched.mp3 | 2.13 | -16.0 | -6.2 |
| listen/voice-flank-current.mp3 | 1.66 | -16.1 | -6.9 |
| listen/voice-flank-qwen.mp3 | 2.41 | -16.0 | -6.2 |
| listen/voice-flank-slower.mp3 | 1.95 | -16.1 | -7.1 |
| listen/voice-flank-stretched.mp3 | 1.91 | -16.0 | -6.5 |
| listen/voice-hold-current.mp3 | 1.37 | -16.0 | -7.3 |
| listen/voice-hold-slower.mp3 | 1.62 | -16.0 | -8.2 |
| listen/voice-hold-stretched.mp3 | 1.54 | -16.2 | -7.9 |
| listen/voice-pursue-current.mp3 | 2.48 | -16.0 | -6.6 |
| listen/voice-pursue-slower.mp3 | 3.24 | -16.0 | -5.5 |
| listen/voice-pursue-stretched.mp3 | 2.93 | -16.0 | -6.3 |

## Marching loops (after round two)

Eric: "I want a layer of murmur and marching/clanking that starts when troops start moving." Two loops, built by `build.py march` from `scripts/audio/march.py`. All recordings are CC0 from Freesound. The build read each page again and found CC0.

| | `cues/march-feet.mp3` | `cues/march-murmur.mp3` |
|---|---|---|
| Length after the player's fold | 16.36 s, exactly 30 steps | 16.0 s |
| LUFS, dBTP | -20.0, -12.3 | -19.8, -11.4 |
| Energy from 300 Hz to 4 kHz | 78 percent | 88 percent |
| Energy above 500 Hz | 85 percent | 50 percent |
| Level change across the join (usual change inside) | -0.2 dB (1.3) | -0.2 dB (1.1) |

- **Feet.** About 260 men. Seven in ten keep roughly to 110 steps a minute, the rest walk as they like. The steps are a man in chain mail on forest floor, and feet on grass and dirt. The clanks are shuffled gear, plates, a buckle, and struck iron lowered for shield rims. The beat shows as a 3.3 dB swing in level, strongest at 110. The loudest hundredth of a second is 4.8 dB over the middle one, so no single step or clank stands far out.
- **The feet depend on the player's fold.** The file is 0.25 seconds longer than it plays, because `src/audio/loop.ts` folds that much of the end into the start. If FOLD changes there, change it in `march.py` too, or the march skips part of a step at every turn.
- **Murmur.** A theatre foyer, and a conference hall in Delft. The recordings are cut into pieces of a quarter to under half a second, lowered 3.5 to 6.5 half-steps in pitch and body size, shuffled, and laid six deep. Faint breath under them is made in code.
- **Words.** The recognizer hears nothing when told to expect English, Dutch or Spanish. For Italian it writes a subtitle credit, a stock phrase it is known to invent for sound without speech. Short single words could still be caught by a person.
- **Women's voices.** Neither page says who is talking, and both recordings are public crowds, so women are surely among them. Lowering moves them towards men's voices. The balance between the usual pitch of men and of women moved 1.9 dB towards men, which is only a rough guide.

## Round three: a tougher officer (#269)

Eric: "One more run. The chatterbox voices need to have a bit more toughness like the queen voices, a bit of desperation." (He means Qwen.)

**Why they sounded softer.** Chatterbox speaks in the voice of a sample it is given. In rounds one and two that sample was a middle-pitched soldier, while the Qwen lines he liked used a deep, hoarse officer. Round three gives Chatterbox a hoarse, desperate officer: a made-up voice, and no recording of a real person.

- **A** is the version he picked in round two, unchanged.
- **B** is a new Chatterbox take in the new voice.
- **C** is the same take as B with roughness, strain and breath added in code. The crowd has no C.

Effort compares energy from 1 to 4 kHz with energy below 600 Hz: a man who strains harder scores higher. Tone over noise falls as a voice gets hoarser. Measured on the finished files.

| Line | Seconds A, B, C | Effort dB A, B, C | Tone over noise dB A, B, C |
|---|---|---|---|
| Hold the line! | 1.06, 0.92, 0.91 | 7.7, 8.6, 9.5 | 13.0, 11.4, 7.9 |
| Cavalry, charge! | 1.61, 1.73, 1.73 | 6.3, 11.1, 12.1 | 9.3, 11.5, 6.6 |
| Our flank is failing! | 1.11, 1.40, 1.39 | 5.8, 8.6, 9.9 | 8.8, 5.6, 3.4 |
| They are breaking! After them! | 1.95, 2.09, 2.08 | 6.1, 10.7, 12.1 | 8.6, 7.1, 3.9 |
| Ad arma!, one man | 1.82, 1.76, 1.76 | 10.8, 14.4, 14.7 | 8.6, 4.3, 2.7 |
| Ad arma!, crowd (one shout) | 0.67, 0.72 | 7.6, 14.1 | 8.5, 3.5 |

**One man.** A free tool that scores how alike two voices are gives 0.78 on average across the five lines for B, against 0.75 for his mixed picks and for C. The difference is small.

**Likely weak points**
- "Our flank is failing!" is heard by the recognizer as "flake" in all three versions.
- "Hold the line!" B and C are shorter than the pace he picked (0.9 against 1.1 seconds), so they may feel rushed again.
- "Cavalry, charge!" B measures no hoarser than A, only more forceful.

**No agent can judge desperation.** These numbers show more strain. Whether it sounds like a man losing a battle is for Eric. If it does not, the plan is real people recorded on a phone, not a fourth round.

Levels: every voice file is within 0.2 LU of its group, at -16 LUFS. `build.py check` passes. Total size is 3.08 MB. The run that built this took 93 minutes on GitHub's runner.
