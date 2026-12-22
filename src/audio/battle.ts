// Connects sound to the battle view. Render calls startBattleSound once and frame() once per drawn
// frame, before armies.frame(S); the exact lines are in CONNECT.md. Nothing here can stop the battle:
// the first unexpected error turns sound off for the visit and the battle goes on.
import type { BattleStateView } from '../render/sim-view';
import { BattleListener, CROWD, type Ear } from './battle-listener';
import { followOverSilent, isPhone, onGesture } from './device';
import { SoundEngine } from './engine';
import { loadManifest } from './manifest';
import { SoundPanel } from './panel';
import { SoundSettings } from './settings';

/** Sounds at once, and single blows a second. */
export const LIMITS = { desktop: { cap: 24, blows: 14 }, phone: { cap: 12, blows: 8 } } as const;

/** The parts of the battle view's Session that sound reads. */
export interface SessionLike { readonly S: BattleStateView; readonly speed: number; readonly replaying: boolean; readonly atLiveEnd: boolean }
/** The parts of the battle camera that sound reads: Babylon's orbit camera. */
export interface CameraLike { readonly cam: { readonly target: { readonly x: number; readonly z: number }; readonly radius: number; readonly alpha: number; readonly beta: number } }

export interface BattleSound { /** dt in real seconds. */ frame(dt: number): void }

/** Where the camera is, as an ear. y is its height above the ground; the camera's target is held 1 m above it. */
export function earOf({ cam }: CameraLike): Ear {
  const flat = cam.radius * Math.sin(cam.beta), ca = Math.cos(cam.alpha), sa = Math.sin(cam.alpha);
  return { x: cam.target.x + flat * ca, y: cam.radius * Math.cos(cam.beta) + 1, z: cam.target.z + flat * sa, fx: -ca, fz: -sa };
}

/** The battle on screen is moving: begun, not paused, and not a replay catching up behind the results. */
export function isLive(s: SessionLike): boolean { return s.speed > 0 && s.S.started && (s.atLiveEnd || s.replaying); }

export function startBattleSound(session: SessionLike, camera: CameraLike): BattleSound {
  let engine: SoundEngine | null = null, listener: BattleListener | null = null, off = false, woken = false;
  const stop = (e: unknown): void => { off = true; console.warn('[sound] turned off after an error; the battle goes on', e); try { engine?.silence(); } catch { /* already failing */ } };
  try {
    const settings = new SoundSettings(), limits = isPhone() ? LIMITS.phone : LIMITS.desktop;
    const panel = new SoundPanel(settings);
    const wake = (): void => { woken = true; if (off || !engine) return; try { engine.wake(); } catch (e) { stop(e); } };
    // The switch-over may stop sound for a moment on some phones; waking it again is harmless.
    followOverSilent(settings, () => { if (woken && !document.hidden) wake(); });
    onGesture(wake, () => engine?.sleep(), () => engine?.resume());
    loadManifest().then(m => {
      const e = engine = new SoundEngine(m.cues, settings, limits.cap, [CROWD]);
      listener = new BattleListener(e, limits.blows);
      e.preload();
      panel.ready(e, Object.keys(m.cues));
      // A tap that came while the list was loading still counts in most browsers; if not, the next one does.
      if (woken) e.wake();
      (window as unknown as { __sound: unknown }).__sound = { get playing() { return e.playing; }, get peak() { return e.peak; }, get state() { return e.state; }, get skipped() { return [...e.skipped]; } }; // for QA scripts, like __battle
    }).catch(stop);
  } catch (e) { stop(e); }
  return {
    frame(dt) {
      if (off || !listener) return;
      try { listener.frame(session.S, earOf(camera), dt, isLive(session)); } catch (e) { stop(e); }
    },
  };
}
