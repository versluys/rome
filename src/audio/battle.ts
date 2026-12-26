// Connects sound to the battle view. Render calls startBattleSound once and frame() once per drawn
// frame, before armies.frame(S); the exact lines are in CONNECT.md. Nothing here can stop the battle:
// the first unexpected error turns sound off for the visit and the battle goes on.
import type { BattleStateView } from '../render/sim-view';
import { BattleListener, LOOPS, NEAR, type Ear } from './battle-listener';
import { Levels, watchLevels } from './levels';
import { audioSessionType, followOverSilent, isPhone, onGesture, openContext } from './device';
import { SoundEngine } from './engine';
import { loadManifest } from './manifest';
import { SoundPanel } from './panel';
import { SoundSettings } from './settings';

/** Sounds at once, and single blows a second. */
export const LIMITS = { desktop: { cap: 26, blows: 14 }, phone: { cap: 14, blows: 8 } } as const;

/** The parts of the battle view's Session that sound reads. */
export interface SessionLike { readonly S: BattleStateView; readonly speed: number; readonly replaying: boolean; readonly atLiveEnd: boolean }
/** The parts of the battle camera that sound reads: Babylon's orbit camera. */
export interface CameraLike { readonly cam: { readonly target: { readonly x: number; readonly y?: number; readonly z: number }; readonly radius: number; readonly alpha: number; readonly beta: number } }

export interface BattleSound { /** dt in real seconds. */ frame(dt: number): void }

/** Where the camera is, as an ear. y is its height above the ground; the camera's target is held 1 m above it. */
export function earOf({ cam }: CameraLike): Ear {
  const flat = cam.radius * Math.sin(cam.beta), up = cam.radius * Math.cos(cam.beta), ca = Math.cos(cam.alpha), sa = Math.sin(cam.alpha);
  return { x: cam.target.x + flat * ca, y: up + 1, z: cam.target.z + flat * sa, fx: -ca, fz: -sa, h: (cam.target.y ?? 1) + up };
}

/** The battle on screen is moving: begun, not paused, and not a replay catching up behind the results. */
export function isLive(s: SessionLike): boolean { return s.speed > 0 && s.S.started && (s.atLiveEnd || s.replaying); }

export function startBattleSound(session: SessionLike, camera: CameraLike): BattleSound {
  let engine: SoundEngine | null = null, listener: BattleListener | null = null, levels: Levels | null = null, off = false, woken = false, ctx: AudioContext | null = null;
  const stop = (e: unknown): void => { off = true; console.warn('[sound] turned off after an error; the battle goes on', e); try { engine?.silence(); } catch { /* already failing */ } };
  try {
    const settings = new SoundSettings(), limits = isPhone() ? LIMITS.phone : LIMITS.desktop;
    // Test sound plays one blow the way the battle does.
    const panel = new SoundPanel(settings, () => { engine?.play(NEAR, { gain: 0.9, pan: 0 }); });
    // The first tap opens the browser's sound system at once, even while the files are still loading:
    // phones allow it only inside a tap.
    const wake = (): void => {
      if (off) return;
      try { if (!woken) ctx = openContext(); woken = true; if (engine) engine.wake(); else if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined); } catch (e) { stop(e); }
    };
    // The switch-over may stop sound for a moment on some phones; waking it again is harmless.
    followOverSilent(settings, () => { if (woken && !document.hidden) wake(); });
    onGesture(wake, () => void ctx?.suspend().catch(() => undefined), () => void ctx?.resume().catch(() => undefined));
    loadManifest().then(m => {
      const e = engine = new SoundEngine(m.cues, settings, limits.cap, LOOPS, { open: () => ctx });
      listener = new BattleListener(e, limits.blows);
      e.preload();
      panel.ready(e, Object.keys(m.cues));
      if (woken) e.wake();
      if (watchLevels()) levels = new Levels(e, limits.cap);
      (window as unknown as { __sound: unknown }).__sound = { get playing() { return e.playing; }, get peak() { return e.peak; }, get state() { return e.state; }, get skipped() { return [...e.skipped]; }, get levels() { return Object.fromEntries(LOOPS.map(c => [c, e.levelOf(c)])); },
        /** Loudness of each cue where the player hears it, LUFS, and the last big moments with how far each stood above the rest, dB. */
        get heard() { return e.heard(); }, get moments() { return [...e.moments]; }, get session() { return audioSessionType(); }, get context() { return ctx?.state; } }; // for QA scripts, like __battle
    }).catch(stop);
  } catch (e) { stop(e); }
  return {
    frame(dt) {
      if (off || !listener) return;
      try { listener.frame(session.S, earOf(camera), dt, isLive(session)); levels?.frame(dt, session.S.t); } catch (e) { stop(e); }
    },
  };
}
