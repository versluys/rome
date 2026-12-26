// Connects sound to the battle view. Render calls startBattleSound once and frame() once per drawn
// frame, before armies.frame(S); the exact lines are in CONNECT.md. Nothing here can stop the battle:
// the first unexpected error turns sound off for the visit and the battle goes on.
import type { BattleStateView } from '../render/sim-view';
import { BattleListener, LOOPS, NEAR, type Ear } from './battle-listener';
import { theDesk, type Seat } from './desk';
import { isPhone } from './device';
import type { SoundEngine } from './engine';
import { ofMap } from './map-cues';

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
  let engine: SoundEngine | null = null, listener: BattleListener | null = null, seat: Seat | null = null, off = false;
  const stop = (e: unknown): void => { off = true; console.warn('[sound] turned off after an error; the battle goes on', e); try { engine?.silence(); } catch { /* already failing */ } };
  /** Also when a later battle of a campaign opens: the map had the seat in between. */
  const sit = (): void => {
    const limits = isPhone() ? LIMITS.phone : LIMITS.desktop;
    engine = listener = null;
    seat = theDesk().sit({
      name: 'battle', uses: c => !ofMap(c), loops: LOOPS, cap: limits.cap,
      test: e => { e.play(NEAR, { gain: 0.9, pan: 0 }); }, // one blow, the way the battle plays it
      ready: e => { engine = e; listener = new BattleListener(e, limits.blows); },
    });
  };
  try { sit(); } catch (e) { stop(e); }
  return {
    frame(dt) {
      if (off) return;
      try {
        if (!seat?.here) sit();
        listener?.frame(session.S, earOf(camera), dt, isLive(session));
        seat?.levels(dt, () => `battle, ${session.S.t.toFixed(0)} s`);
      } catch (e) { stop(e); }
    },
  };
}
