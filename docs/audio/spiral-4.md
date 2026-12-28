# Spiral 4, first part: the campaign map (#340)

Twenty-one cues in 30 files, two of them music, and one pair on the listening page. Together they take 2.48 MB of the 2.5 MB allowed. No agent can hear. Everything here is a measurement or a design choice, and only Eric can say whether it sounds right.

## Rebuild it

```
pip install -r scripts/audio/requirements.txt      # and ffmpeg with its rubberband filter
python scripts/audio/build.py <target> --cache <dir>
```

| Target | What it does |
|---|---|
| `campaign` | builds the cues and the pair, and nothing else. No file of the battle changes. Needs Freesound, so it runs in the `audio-build` workflow, 4 to 20 minutes |
| `campaign-try` | the same into the cache only, with every measurement in the log |
| `search`, `look` | list and measure candidate recordings. The lists are in `look.py` |
| `check` | measures the files on disk and fails if one leaves the contract. Runs anywhere |

The places, carts, oars and buttons are in `scripts/audio/campaign.py`. `SPEC` at its top holds the contract. The seasons, the news and the music are written in `scripts/audio/mapmusic.py`.

## What each cue is made of

Every recording is CC0, from Freesound, VSCO 2 CE or VCSL. The build reads each Freesound page and stops if it no longer says CC0, and every Freesound file is pinned by checksum. `licenses.json` names each one.

**The places** all go through the same steps, because they play for an hour. A machine finds the stretches of each recording in which nothing stands out. Narrow lines in the spectrum, such as a bird or an insect, are pressed down into the noise around them. The stretches get one color, are laid over one another in pieces of 4 to 14 seconds and are evened out in four bands. Slow gusts or waves of nearly one size are then put back in code. The loop is cut where its end and its start are most alike.

- **`map.wind`.** Mountain tops in Arizona and Chile and a ridge near Geneva. Three slow gusts to a round.
- **`map.winter`.** A snowstorm in Kentucky and a howling winter wind, both lowered, with little left above 1.8 kHz. Two long gusts.
- **`map.forest`.** Wind in high pines in France, Sweden and Croatia. Three gusts. No bird.
- **`map.shore`.** Surf in Oregon and California, and the ocean from 250 feet up. Three waves, about 6.7 seconds apart.
- **`map.storm`.** Heavy sea in Brittany, at Bournemouth and on the Baltic, lowered, with the howling wind under it. Five waves, about 4 seconds apart.
- **`map.river`.** A wide river in Poland from 30 meters, a mix of four rivers by the author who recorded them, and rapids from close by. No waves are added.
- **`map.town`.** Two smiths at different speeds, a carpenter, two real carts, goats, sheep and hens. The people are the two crowds of `march.murmur`, cut into pieces of 0.26 to 0.42 seconds, lowered and shuffled.

**What moves** is mono, so the game can place it left or right.

- **`map.wagons`.** A horse cart in France and an ox cart in Brazil lie underneath. Over them four wheels groan at the same point of every turn, and five animals walk. The hooves are a horse's, lowered 4 to 8 half-steps.
- **`map.oars`.** Twenty-six oars, five strokes to a round, about 21 a minute. Each stroke has blades going in, ropes and wood under load, and drips coming out. Water runs along the hull. No drum beats time.

**Buttons and orders** are struck wood and hide from VCSL.

- **`ui.tap`** (3). A drum rim, a hide and a wood block, cut to about an eighth of a second.
- **`ui.order`** (4). One knock on a wooden box with a rim and a drum skin.
- **`ui.refused`** (2). Two dead strokes on slack hide, the second lower.

**The seasons** share four notes: A, D, F, E. The F is sharp in spring and summer, which makes them bright, and plain in autumn and winter.

- **Spring:** a horn, answered by harp and flute. **Summer:** all the brass, with hand claps. **Autumn:** bassoon and horn over a plucked string. **Winter:** one muted horn far off, a bowed lyre and a low cello.

**The news** has no tune of its own.

- **`news.battle`** (2). Roman horns in a bare fifth, called twice over drums. Then a sliding war horn with beaten wood.
- **`news.good`** (2) climbs and ends high, with claps. **`news.bad`** (2) falls and ends low.

**The music** is two pieces that take turns. Both use the four notes of the seasons.

- **`music.calm`** is calm and wide, 44.5 seconds: a low held D, a harp chord every four seconds, a flute, a far horn.
- **`music.travel`** is a slow pulse of travel, 43.2 seconds: plucked strings, a hand drum and a few claps, with horn and then flute above.

They were the pair `map-music-1` on the listening page. On Dec 25 Eric asked for background music without choosing one, so he hears both on the map. The files were moved, not encoded again. Until Dec 27 there were 40 to 75 seconds of silence after each. Eric: "the music should be playing on the campaign map at all times". So the next piece now begins 1.8 seconds before the one before it ends, when its last notes have died away.

## The one choice

`map-seasons-1` is first on the listening page. `charge-1` and `break-1` are off it, because Eric answered them on Dec 25, and `map-music-1` because both pieces are in the game.

- **`map-seasons-1`.** The figure in spring, then in winter. A is carried by horns, and is what the cues hold. B is carried by plucked strings and a flute.

## Measurements

Taken from the finished files with ffmpeg's ebur128 meter. "Phone" is the share of energy from 500 Hz to 4 kHz. For single sounds it is the lower of two readings: one weighs the first and last moments less, the other counts every moment alike. For loops, "Seconds" is what one round plays. The files are 0.25 seconds longer, because the player folds the end into the start. The meter needs 0.4 seconds, so a shorter file is set in silence and its loudest 0.4 seconds count.

| File | Seconds | LUFS | Peak, dBTP | Phone, % | Middle of the spectrum, Hz | KB |
|---|---|---|---|---|---|---|
| map-wind.mp3 | 20.25 | -26.0 | -14.8 | 57 | 590 | 141 |
| map-winter.mp3 | 20.25 | -26.0 | -16.1 | 48 | 489 | 141 |
| map-forest.mp3 | 20.25 | -26.0 | -16.3 | 73 | 902 | 141 |
| map-shore.mp3 | 20.25 | -24.0 | -12.6 | 62 | 950 | 141 |
| map-storm.mp3 | 20.25 | -23.0 | -13.4 | 47 | 595 | 141 |
| map-river.mp3 | 14.25 | -26.0 | -16.3 | 84 | 1050 | 100 |
| map-town.mp3 | 22.25 | -26.0 | -15.6 | 54 | 976 | 154 |
| map-wagons.mp3 | 14.00 | -21.8 | -8.6 | 66 | 1135 | 84 |
| map-oars.mp3 | 14.00 | -22.0 | -9.4 | 89 | 1211 | 84 |
| ui-tap-1.mp3 | 0.13 | -27.9 | -6.0 | 64 | 1025 | 2 |
| ui-tap-2.mp3 | 0.14 | -28.0 | -6.9 | 66 | 1049 | 2 |
| ui-tap-3.mp3 | 0.12 | -28.0 | -5.9 | 92 | 1179 | 2 |
| ui-order-1.mp3 | 0.46 | -24.0 | -7.1 | 55 | 932 | 5 |
| ui-order-2.mp3 | 0.46 | -24.0 | -7.2 | 55 | 1069 | 5 |
| ui-order-3.mp3 | 0.44 | -23.9 | -6.4 | 67 | 1119 | 5 |
| ui-order-4.mp3 | 0.46 | -24.0 | -7.3 | 47 | 1055 | 5 |
| ui-refused-1.mp3 | 0.32 | -26.1 | -7.5 | 52 | 500 | 4 |
| ui-refused-2.mp3 | 0.35 | -26.0 | -6.6 | 67 | 563 | 4 |
| turn-spring-1.mp3 | 3.00 | -22.0 | -10.4 | 72 | 594 | 30 |
| turn-summer-1.mp3 | 2.70 | -22.1 | -7.9 | 72 | 960 | 27 |
| turn-autumn-1.mp3 | 3.20 | -22.0 | -9.6 | 68 | 641 | 32 |
| turn-winter-1.mp3 | 3.90 | -22.0 | -12.0 | 51 | 937 | 39 |
| news-battle-1.mp3 | 2.70 | -20.0 | -9.6 | 68 | 535 | 27 |
| news-battle-2.mp3 | 2.90 | -20.0 | -11.2 | 78 | 835 | 29 |
| news-good-1.mp3 | 2.00 | -21.0 | -6.0 | 64 | 1195 | 20 |
| news-good-2.mp3 | 2.30 | -21.0 | -5.9 | 52 | 763 | 23 |
| news-bad-1.mp3 | 2.30 | -21.0 | -9.8 | 68 | 647 | 23 |
| news-bad-2.mp3 | 2.40 | -21.1 | -7.4 | 69 | 544 | 24 |
| music-calm-1.mp3 | 44.50 | -18.0 | -2.1 | 44 | 471 | 435 |
| music-travel-1.mp3 | 43.20 | -18.0 | -1.5 | 43 | 760 | 422 |

On the listening page: `map-seasons-a` -18.0, -6.6 dBTP peak. `map-seasons-b` -18.2, -3.4.

### The music against the rest

Recorded in Chrome from the running map at 1440 x 900 and at 844 x 390, with the sliders where they start, effects and music each by itself. LUFS at the player's ear. "At that moment" compares the loudest 0.4 seconds of a sound with the music under it.

| | Desktop | Phone size |
|---|---|---|
| Two places together, a town by the sea | -32.4 | -31.8 |
| `music.calm`, the whole piece, with a season in it | -34.6 | -34.9 |
| An order over the music, at that moment | 5.6 dB | 5.2 dB |
| A season over the music, at that moment | 32.6 dB | 32.4 dB |
| News of a battle over the music, at that moment | 29.6 dB | 30.3 dB |
| Highest sample of everything together | -9.2 dBFS | -10.3 dBFS |

By design the music is heard at -34. An order stands 7.5 dB above that, a season 9.5, good and bad news 11, a battle 12. For a season or news the music also steps back 16 dB. Worked out from the files, in third octaves from 250 Hz to 8 kHz with the map at its opening height: a place and the wind are louder than the music in 88 to 89 parts of 100 for `music.calm` and 70 to 76 for `music.travel`, while at least one band of the music stands 3 dB clear in 67 to 81 parts of the time. So the numbers say that both can be heard at once. From high up, over the bare wind, the music leads.

### How the loops join, and what stands out

The join is checked by repeating in Python what `src/audio/loop.ts` does, with and without 0.05 seconds of silence at each end. Both ways give the same numbers. "Step" is the jump at the join against a usual step from one sample to the next. The last column is how far the loudest quarter second rises over the usual level, in four bands: 100 to 400 Hz, 400 to 1200 Hz, 1.2 to 3.5 kHz and 3.5 to 9 kHz. `check` holds each loop to a limit there, `rise` in `SPEC`. That limit is ours, not the contract's.

| Loop | Plays, s | Step | Level change at the join, dB | Usual change inside, dB | Loudest quarter second, dB over the usual |
|---|---|---|---|---|---|
| map.wind | 20.25 | 0.07 | -0.4 | 0.5 | 2.8, 3.6, 2.0, 5.1 |
| map.winter | 20.25 | 0.29 | +0.2 | 0.6 | 2.5, 2.5, 2.8, 3.5 |
| map.forest | 20.25 | 0.28 | +0.6 | 0.4 | 1.9, 2.2, 2.4, 2.6 |
| map.shore | 20.25 | 1.68 | +0.3 | 0.4 | 2.8, 3.9, 4.5, 5.9 |
| map.storm | 20.25 | 0.02 | +0.2 | 0.5 | 2.4, 3.1, 3.9, 4.5 |
| map.river | 14.25 | 0.93 | -0.1 | 0.5 | 1.6, 0.7, 0.7, 0.8 |
| map.town | 22.25 | 0.36 | -0.1 | 1.6 | 3.2, 2.0, 3.6, 7.0 |
| map.wagons | 14.00 | 0.78 | -0.1 | 2.7 | 2.0, 3.0, 2.1, 3.9 |
| map.oars | 14.00 | 0.43 | 0.0 | 0.9 | 8.0, 5.2, 4.9, 5.7 |

### Words

`map.town` is the only file with people in it. An open speech recognizer listened to it five times, told to expect a different language each time. For English, Dutch, Italian and German it writes nothing. For Spanish it writes a row of thirteen times "y", the kind of loop it falls into when there is no speech. On earlier tries of the same recipe it once wrote a row of "e" for Italian, and twice a subtitle credit, "Sottotitoli a cura di", which it is known to make up over noise.

## Tried and dropped

- **Places evened out as far as they would go.** Nothing rose more than 2 dB, and the surf had no waves left. Slow swells were put back.
- **Splitting the bands gently.** Most of what was in the top band came from below it, so evening it out made it jump: 8.4 dB in the forest. Steep splits brought that to 2.8 dB.
- **The first build that was committed.** Pictures of the spectrum showed faint calls near 8 kHz in the forest and near 2.2 and 3.5 kHz in the wind, which the numbers had missed. Most of those recordings are from Europe, so the birds would be too. The cleaning step was added and the seven places were built again. The new pictures of the wind and the forest show no such calls.
- **More oxen and more wheels.** With seven animals and six wheels the level stayed within about 1 dB, so no single step or groan was left.
- **A hull with little water along it.** Between strokes the level fell 15 dB. It now falls about 7.
- **Recordings we may not or should not take.** Rowing recorded for a film. Uploads that look like old Hollywood effects. Winds made by a synthesizer or by AI.

## Likely weak points

- **The places may be too alike.** Wind, winter, forest, river and sea are all shaped noise. Wind and winter are closest: the middles of their spectra are 590 and 489 Hz.
- **`map.river` is the steadiest file.** It moves about half a dB, so it could be taken for hiss.
- **The gusts and waves are partly ours.** The air and water are real, but the rise and fall is drawn in code. The waves are nearly equal on purpose, and could sound mechanical.
- **`map.town` could give its loop away.** The anvils ring near 4 and 5 kHz, up to 7 dB over the usual level there, and a goat or sheep can be seen twice in the pictures.
- **`map.wagons` has horse hooves,** lowered, because no clean recording of an ox walking was found. The wheel creaks are floor boards.
- **`map.oars` is built from small splashes,** a paddle, a ferry's mooring rope and floor boards. No recording of a galley exists. It could pass for waves on a jetty.
- **`turn.winter` is lifted by 8 dB near 1.2 kHz** so that a phone can play it. That may cost it some of its darkness.
- **Size.** Only about 25 KB of the 2.5 MB is left. The loops are at 48 and 56 kbit/s and the music at 80, where the battle's music has 160. When Eric has chosen a season, that pair leaves the page and frees 0.13 MB. If he drops one of the two pieces of music, that frees 0.43 MB.
- **One wind does not say how it was made.** The page of "winter wind 01c" (Freesound 117513), used in `map.winter` and `map.storm`, says CC0 and nothing about the method. The page of "river rushing rapids" (454154) in `map.river` has no description either.
- **License rows list every recording a cue may draw from,** so a few rows name a take that did not end up in that file.

# Spiral 4, the rest: news of towns, buildings, smiths, elites and envoys (#406)

Five cues in six files, 0.20 MB of the 0.35 MB allowed. The older news is played on instruments. These are small scenes made of recordings. Only the elite has an instrument in it.

| Target | What it does |
|---|---|
| `mapnews` | builds the six files, their license rows and the manifest. Needs Freesound. About a minute, on any machine whose ffmpeg writes MP3 |
| `mapnews-rows` | writes the license rows and the manifest again from the files on disk. No network, no new sound. For after a merge |
| `mapnews-hear` | a speech recognizer listens for words in the town, in six languages. Runs in the `audio-build` workflow |

Everything is in `scripts/audio/mapnews.py`: the contract (`SPEC`), the recordings with their checksums, what each cue is made of (`USES`) and the check. A cue that uses a recording not named in `USES` stops the build.

## What each cue is made of

- **`news.town`.** Two men drive stakes in turn, one near and one farther off. The second blow of each sounds a little higher, as a stake does when less of it stands out. Then a mooring rope is drawn tight, and a small crowd is glad.
- **`news.built`** (2). Three quick dry blows of a hammer and a heavy beam put down. In the second file there are two blows and another beam. The beam is a thrown log and a dropped batten.
- **`news.smiths`.** One breath of bellows, two blows on an anvil and the small one a smith lets fall after them, then hot metal in water.
- **`news.elite`.** Ten shields struck together three times on an even beat, then one low horn that holds one note.
- **`news.envoy`.** One horse comes near, slows and stops. A bridle moves, the horse blows, and a small bell is struck once. The contract allows a bell or a staff on stone. The bell was taken because a staff is one more knock beside the hammers and stakes.

## Sources

All CC0. An agent read each Freesound page on Dec 27, 2026, and the build reads it again.

| Cue | Recordings (Freesound number, author) | Libraries |
|---|---|---|
| `news.town` | hammer on a wooden pillar (154465, lucaslara), tree stump hit with a hammer (386226, ldezem), about twenty people cheering (264377, HowardV), mooring rope (145721, Rmutt) | VCSL: frame drum |
| `news.built` | hammer on wood (125531, krissyeliot), heavy logs (734628, Vrymaa), wooden batten (577455, Manim8) | none |
| `news.smiths` | bellows of a children's accordion with no key pressed (522208, fthrll), blacksmith at work on a glowing iron (609757, LarsErikErtzgaardRingen), hot pan dipped in water (45579, burriss) | VCSL: anvil |
| `news.elite` | wooden thud (449955, Breviceps), shaken gear (180231, juryduty) | VCSL: box, rim, brake drum. VSCO 2 CE: horn, trombone, tuba |
| `news.envoy` | two horses on a dirt road (159498, davilca), a horse that comes to a stop (343165, theatertech455), bridle (870711, CHallSmith), snort (538697, bruno.auzet) | VCSL: Nepalese hand bell |

## Measurements

Measured as in the first part. "Nearest" is the most similar other news or season cue. It is the mean difference in level over 12 bands and 3 seconds, in dB, after the best fit in time within 0.15 seconds. It is our own yardstick and does not say what an ear would confuse. For scale: among the older cues, the closest two with different meanings are `turn.autumn` and `news.battle`, 4.6 dB apart. No new cue is nearer than 6.3 to an older one or to another new cue. The two files of `news.built` are 5.1 apart.

| File | Seconds | LUFS | Peak, dBTP | Phone, % | KB | Nearest |
|---|---|---|---|---|---|---|
| news-town-1.mp3 | 2.95 | -21.0 | -8.2 | 78 | 41 | news-battle-2, 8.5 |
| news-built-1.mp3 | 1.60 | -22.7 | -10.2 | 77 | 23 | news-bad-2, 6.7 |
| news-built-2.mp3 | 1.75 | -23.0 | -10.1 | 59 | 25 | news-envoy-1, 6.3 |
| news-smiths-1.mp3 | 2.40 | -22.0 | -13.1 | 89 | 34 | news-built-1, 6.8 |
| news-elite-1.mp3 | 2.80 | -21.0 | -9.1 | 41 | 39 | turn-autumn-1, 6.3 |
| news-envoy-1.mp3 | 2.45 | -22.0 | -10.6 | 75 | 34 | news-built-2, 6.3 |

## Words

The recognizer listened to the finished `news.town` six times, told to expect a different language each time. For English, Dutch and German it writes nothing. For Italian and French it writes a subtitle credit, and for Spanish "¡Suscríbete!" (subscribe). Those are phrases it is known to make up over noise. So the test found no word, but it does not prove that there is none.

## Tried and dropped

- **Clapping in the town.** `news.good` has hand claps, so the crowd with applause was left out.
- **A fifth stake.** It fell under the rope and the crowd.
- **Hooves from the dirt road alone.** Wind and road noise filled the gaps between the steps. Each step is now cut short and has a cleaner hoof under it.
- **A real recording of hot metal in water** (Freesound 395864). Only 7 percent of its energy is where a phone speaks, and its author calls it noisy.
- **Uploads that look like old Hollywood effects,** as in the first part.

## Likely weak points

- **`news.built` and `news.town` both begin with blows on wood.** The town's are slower, lower and come from two sides, but the first half second may not tell them apart. The crowd and the beam do.
- **`news.elite` has a low horn, as `turn.autumn` and `news.battle` do.** The autumn figure is the nearest by our yardstick. The difference rests on the three strokes before it and on the horn holding one note.
- **The horn is thinned for phones.** Its low notes are turned down and 900 Hz is lifted by 10 dB, to reach the 40 percent. It may sound less deep than the word "low" promises.
- **The hiss is a pan, the bellows an accordion,** and the shields are boxes, rims and brake drums. None is the real thing.
- **The page of "Clomping.wav" (343165) says "a horse running in a straight line".** Its five steps are so clean that it could be made by hand.
- **The crowd is cut into pieces of a third to half a second.** That removes words, but could make it flutter.
