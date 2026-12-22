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

## What to expect

- Neither call can throw into the frame loop. After an unexpected error sound turns itself off with one console warning.
- With `assets/audio/` missing or empty, the build works, the battle is silent and the panel says so.
- Every MP3 and M4A under `assets/audio/` is copied into the build, named in the manifest or not. Keep raw recordings out of that folder, or in another format such as WAV.
- `window.__sound` (`state`, `playing`, `peak`) is there for QA scripts, beside `window.__battle`.
