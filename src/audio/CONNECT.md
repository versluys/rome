# Connecting sound to the game

These are the only lines sound needs outside `src/audio/`. They belong to Render (branch `agent/render/<issue#>-sound-...`). `index.html` does not change: sound builds its own button, panel and styles.

## 1. The listening page: `src/main.ts`

After the `field` branch and before `} else {`:

```ts
} else if (view === 'listen') {
  import('./audio/listen').then(m => m.startListenView()).catch(e => console.error('listening page failed to start', e));
```

Add `?view=listen` to the comment at the top of the file. The page loads no sim, no battle and no 3D engine.

## 2. The battle: `src/render/index.ts`

Under `import { SIM } from '../sim';`:

```ts
import { startBattleSound } from '../audio';
```

Just above the line `// ---------- frame loop ----------`:

```ts
  const sound = startBattleSound(session, camera); // Phase 6: listens only, never changes the battle
```

In the frame loop, directly above `armies.frame(S);`:

```ts
    sound.frame(dt); // before armies.frame, which empties S.dead and S.newStuck
```

`dt` is real seconds, not battle seconds, so fast speeds do not multiply the blows. Pause, restart, replay and first person need no further calls: sound reads them from `session` and `camera`.

A campaign plays its battles one after the other with the same sound object. That is fine: the first `frame()` after a map has had its turn gives the battle its sounds back.

**The battle's music (issue #404) and the officer (issue #405) need no line of their own.** Sound works out which side the player commands: Begin battle calls `SIM.setAI` for his side first, and that is the first `setAI` in `S.orderLog`. A replay repeats it. Whoever changes the order of the calls in `begin()` (`src/render/input/actions.ts`) must then give sound the side itself, as `me` in the object `src/render/sound.ts` passes: `get me() { return turn!.session.me; },`.

- **Files.** The cues are `battle.<aquilar|morivik>.<wait|close|fight|won|lost>` and `voice.<what he says>`, where up to four files are four ways to say it. Each war cry and each answer is a cue by itself. `src/audio/battle-cues.ts` lists them, how loud their files must be and how loud each is heard. A cue without a file is silent. Music is fetched when it is wanted, and at most two pieces are unpacked.
- **Which music.** His own army's set, or else the enemy's, or else Aquilar's. `wait` until the lines of foot are within 110 m, `close` until 8% of all men (or 150) are in hand-to-hand fight, `fight` until fewer than 5.5% (and fewer than 100 men) have been fighting for 6 seconds. A mood holds for 10 seconds and changes on a bar line, every 2.5 seconds. The end of the battle comes at once. A draw has no music. `src/audio/battle-music.ts` decides.
- **How long.** Three rounds of a loop, then 20 seconds without music, unless the mood changes. In a pause it goes on 4 dB softer.
- **When the page stops drawing the battle** (the campaign's menu, or the end of it) the music fades out after about 2 seconds, and is back with the next frame. Sound cannot tell a menu from the end.
- **The officer.** One line at a time, 8 seconds of silence between two, the same matter at most once in 45, and never twice running in the same words. The more urgent wins: the war cry, the end of the battle, `general`, `flank`, `leader`, `last`, `hold`, `pursue`, `volley`, `charge`. Only for the player's own army. Each of the four armies has three or four war cries in its own tongue, and a battle has another than the one before. Only that one is fetched. A phone holds two ways to say each thing, and other ones the next battle. The Voices slider governs him, and everything smaller steps back while he speaks. `src/audio/voices.ts` decides.

## 3. The campaign map (issue #340): `src/render/map/sound.ts` and `src/render/campaign/index.ts`

These lines are on main since PR 355. The file `src/render/map/sound.ts` builds the `MapView` that sound reads: the camera, what lies at a point, km to the nearest broad river and to the nearest city he has found, the season, and who is on the move. It takes them from the map's own files and from `CampaignArmies.qa`, which lists only what is drawn. **Nothing hidden may ever get into `moving()`.** `src/render/map/sound.test.ts` plays real turns and checks it. Trade ships need one more line there, with the kind `fleet`, once they are drawn.

In `src/render/campaign/index.ts`:

| Where | Line | What it is for |
|---|---|---|
| `openTheMap()`, after `this.map = map;` | `this.sound = joinMapSound(this.files, map.camera, { root, state, places, armies })` | Sound starts. The button goes into the bar at the top (`.cbar`) |
| the same, where a paused map is paused | `this.sound.quiet(true)` | The map opened under the menu or a city |
| `shutMap()`, first | `this.sound?.close(); this.sound = null;` | Every sound of the map is let go |
| `pause(on)` | `this.sound?.quiet(on)` | The place and the news are silent under the menu or a city. Buttons and orders there still answer |
| `show()`, before `armies.play` | `this.sound?.ordered(events, after)` | An order, or the season when the turn has moved on |
| `tell` | `this.sound?.told(e)` | News, at the moment the player is told |
| `refuse()`, and `keep()` when it refuses | `this.sound?.refused()` | An order that cannot be done |

Nothing is called from the map's frame loop. Sound looks at the map ten times a second on a timer of its own. Buttons need no line: sound hears every click on a `button` while the map is open, and stays silent when the click was an order that has just been answered.

## What to expect

- Battle and map share one sound system, one button and one set of volumes (`src/audio/desk.ts`). Whoever opens next puts the other out and frees its sounds. Marching feet are the only cue both load.
- The map unpacks a loop only when it is wanted and drops it 20 seconds after it was last heard. All of them unpacked would take about 80 MB.
- `src/audio/map-cues.ts` lists the map's cues and how loud their files must be. `src/audio/map-mix.ts` says how loud each is heard from which height. The names and numbers come from issue #340.
- **Music needs no line of its own.** `startMapSound` does it all: the two pieces of the land in view (`LAND_TUNES` in `map-cues.ts`) take turns all the time the map is open (Eric, Dec 27), and the next one begins on the last notes of the one before. The first begins as soon as the map can be heard, which is after the first tap or key. `src/audio/map-music.ts` decides when, `src/audio/tune.ts` plays it.
  - It has a way of its own to the speaker, past the limiter of the effects, and takes none of their places. The Music slider governs it and nothing else does, besides the mute.
  - It is heard at -34 LUFS (`MUSIC` in `map-mix.ts`). While a season or news sounds it steps back 16 dB, and none begins until 4 seconds after one.
  - **It follows the land** (#403). `MapView.land` says whose homeland a point is in, whoever holds it now. When he has looked at another people's land for 2 seconds, the piece that is on fades out over 3.2 seconds and one of that land's begins on its last notes. Over the sea it stays as it was. A land whose files are missing has the valley's music.
  - Under the menu or a city (`quiet`), or with a sea battle on show, it goes on, 4 dB softer. When the map closes it fades out over 2.5 seconds, and the other piece is next when it opens anew.
  - A piece is fetched and unpacked 6 seconds before it begins, or when another land is in view, and let go when it is over. One takes up to 18 MB, and there are never more than two.
- One piece of good news and one of bad play in a turn. The rest of that turn's news is silent, also after a battle that opened the map anew.
- **The smaller news needs no line of its own (issue #406).** It comes from `ordered` and `told`, and `src/audio/map-news.ts` decides it from the event and the campaign's state, never from the words of a line.
  - `news.envoy`: an envoy of another faction waits for his answer. `news.elite`: an elite unit of his is ready. `news.town`: a town of his stands. `news.smiths`: his foundry or forge stands, or goes up a level, or his smiths made the first of a good. `news.built`: any other building of his does, or a city of his has grown.
  - At most two of the five play in a turn, each at most once, and the first in that order win. The limit holds when the map opens anew after a battle.
  - They come after a battle, good news and bad news, in the same queue. So they wait until he has been told of all of those that the order brought. They do not wait for the marches after that.
  - A `trained` event does not say which unit it is about. Sound looks at who was in training in that place before the turn and is due now, so `ordered` has to get every state in turn, as it does.
  - They are heard a little softer than good and bad news, and the rest of the map steps back less for them.

- Neither call can throw into the frame loop. After an unexpected error sound turns itself off with one console warning.
- With `assets/audio/` missing or empty, the build works, the battle is silent and the panel says so.
- The manifest may name MP3, M4A and FLAC files. Every one of those under `assets/audio/` is copied into the build, named in the manifest or not. Keep raw recordings out of that folder, or in another format such as WAV.
- A FLAC loop is played exactly as it was made, so its end must already run on into its start. Make it at 48,000 samples a second, the usual rate of phones and computers: at any other rate the browser converts it and may leave a faint tick at the join. MP3 and M4A loops are trimmed and joined by `src/audio/loop.ts`.
- `npm test` fails if `assets/audio/manifest.json` names a file the build cannot find.
- The panel shows "Play on silent" only on a phone whose browser can play over the silent switch (iPhone, Safari 16.4 and later). It is off until the player turns it on, and is the same setting the phone check on the listening page saves.
- A file that does not load or that the browser cannot play is skipped: the console warns, `window.__sound.skipped` lists it, and the sound panel says "Some sounds did not load on this device."
- `src/audio/mix.ts` lists every battle cue, how loud its files must be (LUFS, loudness as the ear judges it), how important it is, and how loud it is heard at each distance. A file made louder or quieter than its number there is heard that much louder or quieter. The names and numbers come from issue #272.
- A cue the manifest does not name is silent, and nothing else changes for it.
- `window.__sound` (`of`, `state`, `playing`, `peak`, `held`, `tune`, `skipped`) is there for QA scripts, beside `window.__battle` and `window.__map`. `of` says whether the battle or the map plays, `held` how many MB of sound are unpacked, and `tune` which piece of music is on. `playing` and `peak` leave music out. `heard` gives the loudness of each cue where the player hears it now, and `moments` the last charges and breaks, or on the map the last orders, seasons and news: how loud, how far above the rest (dB), and from which side (-1 left, 1 right).

## Seeing the levels

Open the battle or a campaign with `?sound=levels` in the address. A small box at the bottom left shows the same numbers four times a second. Tap or click once so the browser lets sound start. In a battle a line above them says what the music is, which side sound takes for the player's, how many men fight, how far apart the lines are, and the officer's last line. For scripts the same is in `window.__sound.now`: `music`, `me`, and `voices`, his last lines with the battle time and the unit. The numbers are worked out from the files' loudness and the volumes in force. They leave out what the limiter takes off when a lot happens at once.
