// Missiles and the wounded. A unit's shots are one sound; everything else here is heard only close by.
import type { BattleStateView, SoldierView, StuckMissile } from '../render/sim-view';
import type { SoundOut } from './engine';
import { BOW, Budget, CRY, distance, FAINT, JAVELIN, LAND, LANDING, LOOSE, PAIN, panTo, PASS, PASSING, THROW, volume, wide, type Curve, type Ear } from './mix';

/** Shots of one unit within this long are one sound, and the next follows no sooner than this, real seconds. */
const GATHER = 0.12, NEXT = 0.7;
/** A missile is heard going by within this of his head, metres. The sound starts this long before it is nearest, seconds of battle. */
const BY = 8, AHEAD = 0.12;
/** Landings and cries are heard this far, metres. */
const LANDS = 40, CRIES = 50;
/** Of the men who fall near him this part cry out. Which ones is fixed, so a replay sounds like the battle. */
const CRY_PART = 0.6;
/** No second cry within this many metres of the last for this long, real seconds. */
const SAME = 7, SPOT = 2.5;
/** After this many cries in a short time each one is quieter and rarer: a massacre is not a chorus. They are forgotten at this rate a second. */
const MANY = 3, FORGET = 0.25;

interface Volley { n: number; x: number; z: number; kind: 0 | 1; wait: number; rest: number }

/** What is new in a list the view empties each frame, also when it was not emptied. */
class Tail<T> {
  private last: T | undefined; private len = 0;
  see(list: readonly T[]): void { this.len = list.length; this.last = list[this.len - 1]; }
  from(list: readonly T[]): number { return this.len > 0 && list[this.len - 1] === this.last ? this.len : 0; }
}

export class Near {
  private volleys: Volley[] = [];
  private stuck = new Tail<StuckMissile>(); private fallen = new Tail<SoldierView>();
  private t = 0;
  /** Volleys, missiles going by, missiles landing and cries, a second and in one go. */
  private readonly shots = new Budget(7, 3); private readonly by = new Budget(3, 2); private readonly lands = new Budget(5, 2); private readonly cries = new Budget(1.6, 2);
  private cried = 0;
  private readonly spots: { x: number; z: number; t: number }[] = [];

  constructor(private readonly out: SoundOut) {}

  begin(S: BattleStateView): void {
    this.volleys = (S.units ?? []).map(() => ({ n: 0, x: 0, z: 0, kind: 0, wait: 0, rest: 0 }));
    this.stuck = new Tail(); this.fallen = new Tail(); this.cried = 0; this.spots.length = 0; this.t = S.t ?? 0;
  }

  /** A man of unit k has shot. */
  shot(k: number, s: SoldierView): void {
    const v = this.volleys[k]; if (!v) return;
    if (!v.n) { v.x = v.z = 0; v.wait = Math.max(GATHER, v.rest); v.kind = s.u.T.mis!.kind ? 1 : 0; }
    v.n++; v.x += s.x; v.z += s.z;
  }

  frame(S: BattleStateView, ear: Ear, dt: number, primed: boolean): void {
    const step = S.t - this.t; this.t = S.t;
    for (const b of [this.shots, this.by, this.lands, this.cries]) b.refill(dt);
    this.cried = Math.max(0, this.cried - FORGET * dt);
    for (const p of this.spots) p.t -= dt;
    while (this.spots.length && this.spots[0]!.t <= 0) this.spots.shift();
    for (const v of this.volleys) {
      v.rest -= dt; if (!v.n || (v.wait -= dt) > 0) continue;
      if (v.kind) this.at(JAVELIN, THROW, ear, v.x / v.n, v.z / v.n, v.n, this.shots); else this.at(BOW, LOOSE, ear, v.x / v.n, v.z / v.n, v.n, this.shots);
      v.n = 0; v.rest = NEXT;
    }
    if (primed && step > 0 && S.proj) this.passing(S, ear, step);
    const stuck = S.newStuck, dead = S.dead;
    if (stuck) { if (primed) for (let i = this.stuck.from(stuck); i < stuck.length; i++) { const m = stuck[i]!; if (Math.abs(m.x - ear.x) < LANDS && Math.abs(m.z - ear.z) < LANDS && ear.y < LANDS) this.at(LAND, LANDING, ear, m.x, m.z, 1, this.lands); } this.stuck.see(stuck); }
    if (dead) { if (primed) for (let i = this.fallen.from(dead); i < dead.length; i++) this.fell(dead[i]!, ear); this.fallen.see(dead); }
  }

  /** Plays one sound from a place, if it is loud enough to matter and there is room for it. */
  private at(cue: string, curve: Curve, ear: Ear, x: number, z: number, men: number, room: Budget, less = 0): boolean {
    const d = distance(ear, x, z); if (room.whole < 1 || curve.heard(d) - less < FAINT) return false;
    const ok = this.out.play(cue, { gain: curve.volumeOf(d, men, 8, 3) * volume(-less), pan: panTo(ear, x - ear.x, z - ear.z, d), delay: Math.random() * 0.03, rate: 0.93 + Math.random() * 0.14 });
    if (ok) room.spend();
    return ok;
  }

  private passing(S: BattleStateView, ear: Ear, step: number): void {
    const h = ear.h ?? ear.y;
    for (const p of S.proj) {
      if (this.by.whole < 1) return;
      const dx = p.x - ear.x, dz = p.z - ear.z, dy = p.y - h, v2 = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
      const t = -(dx * p.vx + dy * p.vy + dz * p.vz) / (v2 || 1); // seconds until it is nearest
      if (t > AHEAD || t <= AHEAD - step) continue; // each missile is inside this for one frame
      const nx = dx + p.vx * t, ny = dy + p.vy * t, nz = dz + p.vz * t, d = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (d < BY && this.out.play(PASS, { gain: PASSING.volumeAt(d), pan: wide(panTo(ear, nx, nz, d)), rate: 0.92 + Math.random() * 0.16 })) this.by.spend();
    }
  }

  private fell(s: SoldierView, ear: Ear): void {
    if (s.fled || Math.abs(s.x - ear.x) > CRIES || Math.abs(s.z - ear.z) > CRIES || (s.phase * 997) % 1 > CRY_PART) return;
    if (this.spots.some(p => Math.abs(p.x - s.x) < SAME && Math.abs(p.z - s.z) < SAME)) return;
    const over = Math.max(0, this.cried - MANY);
    if (over > 0 && (s.phase * 131) % 1 < over / (over + 2)) return;
    if (this.at(PAIN, CRY, ear, s.x, s.z, 1, this.cries, Math.min(6, over * 1.5))) { this.cried++; this.spots.push({ x: s.x, z: s.z, t: SPOT }); }
  }
}
