// Connects sound to the battle view. Render calls startBattleSound once and frame() once per drawn
// frame, before armies.frame(S); the exact lines are in CONNECT.md. Nothing here can stop the battle:
// the first unexpected error turns sound off for the visit and the battle goes on.
import type { BattleStateView } from '../render/sim-view';
import { BATTLE_LOOPS, BATTLE_MUSIC, CRY_CUES } from './battle-cues';
import { BattleListener, LOOPS, NEAR, type Ear } from './battle-listener';
import { BattleMusic } from './battle-music';
import { readField, sideOf, type Field, type Side } from './battle-state';
import { theDesk, type Seat } from './desk';
import { isPhone } from './device';
import type { SoundEngine } from './engine';
import { OUT } from './mix';
import { ofMap } from './map-cues';
import { LOOK, Officer } from './voices';

/** Sounds at once, single blows a second, and in how many ways the officer can say one thing: all four, or two of them on a phone, others the next battle. */
export const LIMITS = { desktop: { cap: 26, blows: 14, ways: 4 }, phone: { cap: 14, blows: 8, ways: 2 } } as const;

/** The parts of the battle view's Session that sound reads. */
export interface SessionLike { readonly S: BattleStateView; readonly speed: number; readonly replaying: boolean; readonly atLiveEnd: boolean; /** The side the player commands. Without it sound works it out (battle-state.ts). */ readonly me?: Side }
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

/** The music and the officer (#404, #405). They look at the battle four times a second; the music's timing is seen to every frame. */
export class Score {
  readonly music: BattleMusic; readonly officer: Officer;
  private S: BattleStateView | null = null; private field: Field = { gap: Infinity, fighting: 0, share: 0, men: [0, 0] };
  private wait = 0; private south = true;
  /** The side sound takes for the player's. */
  me: Side = 0;
  constructor(e: SoundEngine) { this.music = new BattleMusic(e); this.officer = new Officer(e); }

  frame(s: SessionLike, ear: Ear, dt: number): void {
    const { S } = s, live = isLive(s);
    if (S !== this.S) { this.S = S; this.wait = 0; this.south = ear.z <= 0; }
    this.wait -= dt;
    const over = S.over && S.started && (s.atLiveEnd || s.replaying); // he has a last word
    if (!live && !over) this.officer.still();
    if (this.wait <= 0) {
      const step = LOOK - this.wait; this.wait = LOOK;
      this.me = s.me ?? sideOf(S, this.south); this.field = readField(S);
      if (live || over) this.officer.look(S, this.me, this.field, step);
    }
    this.music.frame(S, { me: this.me, field: this.field, y: ear.y, paused: s.speed === 0, away: !s.atLiveEnd && !s.replaying }, dt);
  }
  /** One line for `?sound=levels`. */
  get line(): string { const v = this.officer.said.at(-1); return `music ${this.music.now ?? 'none'}, side ${this.me}, ${(100 * this.field.share).toFixed(0)}% fight, lines ${Number.isFinite(this.field.gap) ? `${this.field.gap.toFixed(0)} m` : 'far'}, last voice ${v ? `${v.cue} at ${v.at.toFixed(0)} s ${v.unit}` : 'none'}`; }
}
/**
 * The page tells sound that a battle is over or covered by the menu only by drawing it no longer. After so many of these
 * intervals without a frame the music fades out, and it is there again with the next frame. A page in the background draws
 * nothing either, but there the browser halts all sound by itself.
 */
const WATCH = 500, MISSED = 4;

export function startBattleSound(session: SessionLike, camera: CameraLike): BattleSound {
  let engine: SoundEngine | null = null, listener: BattleListener | null = null, score: Score | null = null, seat: Seat | null = null, off = false, missed = 0, watch: ReturnType<typeof setInterval> | undefined;
  const stop = (e: unknown): void => { off = true; clearInterval(watch); console.warn('[sound] turned off after an error; the battle goes on', e); try { engine?.silence(); engine?.endTune(OUT); } catch { /* already failing */ } };
  /** Also when a later battle of a campaign opens: the map had the seat in between. */
  const sit = (): void => {
    const limits = isPhone() ? LIMITS.phone : LIMITS.desktop;
    engine = listener = score = null;
    seat = theDesk().sit({
      name: 'battle', uses: c => !ofMap(c), loops: [...LOOPS, ...BATTLE_LOOPS], music: BATTLE_MUSIC, later: CRY_CUES, ways: limits.ways, cap: limits.cap,
      test: e => { e.play(NEAR, { gain: 0.9, pan: 0 }); }, // one blow, the way the battle plays it
      ready: e => { engine = e; listener = new BattleListener(e, limits.blows); score = new Score(e); },
      now: () => ({ music: score?.music.now ?? null, me: score?.me ?? null, voices: [...score?.officer.said ?? []] }),
    });
  };
  try {
    sit();
    watch = setInterval(() => { try { if (document.hidden) missed = 0; else if (++missed === MISSED && seat?.here) score?.music.leave(); } catch (e) { stop(e); } }, WATCH);
  } catch (e) { stop(e); }
  return {
    frame(dt) {
      if (off) return;
      try {
        missed = 0;
        if (!seat?.here) sit();
        const ear = earOf(camera);
        listener?.frame(session.S, ear, dt, isLive(session));
        score?.frame(session, ear, dt);
        seat?.levels(dt, () => `battle, ${session.S.t.toFixed(0)} s\n${score?.line ?? ''}`);
      } catch (e) { stop(e); }
    },
  };
}
