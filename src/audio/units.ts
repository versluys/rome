// The big moments of a battle, unit by unit: a charge sets off, riders drive into a line, a unit breaks.
// These are what the player must not miss, so they are heard from anywhere on the field, each from its
// own side, and everything smaller steps back while they land (mix.ts, engine.ts).
import type { BattleStateView, SoldierView, UnitView } from '../render/sim-view';
import type { SoundOut } from './engine';
import { BREAK, BREAKING, distance, HIT, IMPACT, panTo, ROAR, SHOUT, STEP, STEP_BACK, volume, wide, type Ear } from './mix';

/** Riders at this speed or more, m/s, are at a canter. They walk at 3 and run at about 8. */
export const CANTER = 4.5;
/** A unit is charging when it goes for the enemy at a run and he is this near, metres. Foot start to run at about 45. */
const FROM_HORSE = 45, FROM_FOOT = 32;
/** The hooves of a charge swell over these last metres, until they count for this many times their number. */
const SWELL_FROM = 60, SWELL_MOST = 2.6;
/** Seconds of battle without a charge before the same unit may roar again, and how much quieter it does, dB: horsemen charge again and again. */
const ROAR_AGAIN = 20, HOARSE = 3;
/** Riders still strike this long after the gallop, and an impact is over when none has for this long, seconds of battle. */
const CARRY = 2.5, SPENT = 3;
/** Riders at the gallop this close to the first one who strikes drive in with him, metres. Fewer than a handful are no charge. */
const WITH_HIM = 18, HANDFUL = 5;
/** A charge that did not drive into the line (into other riders, or by a general's guard) is this much quieter, dB. */
const SHALLOW = 2;
/** A unit that breaks again after a shorter stand than this was never back in the fight, seconds of battle. */
const STOOD = 8;
/** An enemy unit breaking is this much quieter than one of his own, dB. */
const THEIRS = 1.5;
/**
 * Moments of one kind follow each other at least this closely, in real seconds, so two do not sound as
 * one. More than LATE behind, the next one adds nothing and is left out: when a whole army breaks at
 * once, the player hears three or four units go. Each that follows on is a little quieter, dB.
 */
const APART = { hit: 0.3, roar: 0.5, break: 0.6 } as const, LATE = 1.9, FOLLOWS = { hit: 0.7, roar: 2, break: 0.7 } as const;

interface Track { u: UnitView; state: string; /** When it last came back from a rout. */ since: number; charge: number; roared: number; /** When it was last seen at the gallop, near the enemy, and with how many riders. */ hot: number; riders: number; drove: number; swell: number }
/** Spaces the moments of one kind out. */
class Queue {
  private next = 0; private row = 0;
  constructor(private readonly apart: number, private readonly follows: number) {}
  pass(dt: number): void { this.next = Math.max(-1.5, this.next - dt); if (this.next <= -1.5) this.row = 0; }
  clear(): void { this.next = -1.5; this.row = 0; }
  /** Seconds to wait and how much quieter, or null when there is no room. */
  ask(): { delay: number; less: number } | null { const delay = Math.max(0, this.next); return delay > LATE ? null : { delay, less: Math.min(4 * this.follows, this.row * this.follows) }; }
  took(delay: number): void { this.next = delay + this.apart; this.row++; }
}

export class Units {
  private list: Track[] = [];
  /** By unit, for this look: men alive, riders at a canter, and the sum of their speed. */
  private n = new Uint16Array(0); private fast = new Uint16Array(0); private vx = new Float32Array(0); private vz = new Float32Array(0);
  /** The player's side: the one the AI does not lead. While it leads both, whoever he was before. */
  private mine: 0 | 1 = 0;
  private readonly hits = new Queue(APART.hit, FOLLOWS.hit); private readonly roars = new Queue(APART.roar, FOLLOWS.roar); private readonly breaks = new Queue(APART.break, FOLLOWS.break);

  constructor(private readonly out: SoundOut) {}

  begin(S: BattleStateView): void {
    const us = S.units ?? [];
    this.list = us.map(u => ({ u, state: u.state, since: -1e9, charge: -1e9, roared: 0, hot: -1e9, riders: 0, drove: -1e9, swell: 1 }));
    this.n = new Uint16Array(us.length); this.fast = new Uint16Array(us.length); this.vx = new Float32Array(us.length); this.vz = new Float32Array(us.length);
    this.mine = 0; for (const q of [this.hits, this.roars, this.breaks]) q.clear();
  }

  // ---------- filled in while the listener goes through the men ----------
  count(): void { this.n.fill(0); this.fast.fill(0); this.vx.fill(0); this.vz.fill(0); }
  add(k: number, s: SoldierView, fast: boolean): void { this.n[k]!++; this.vx[k]! += s.vx; this.vz[k]! += s.vz; if (fast) this.fast[k]!++; }
  /** How many riders one rider of this unit counts for in the sound of hooves. */
  swell(k: number): number { return this.list[k]?.swell ?? 1; }

  /** A rider of unit k struck. drives: his horse goes on into the line (`surge`). */
  drove(S: BattleStateView, ear: Ear, k: number, s: SoldierView, drives: boolean): void {
    const t = this.list[k]; if (!t || (!drives && S.t - t.hot > CARRY)) return;
    const fresh = S.t - t.drove > SPENT; t.drove = S.t;
    if (!fresh) return;
    // the first to strike is alone for a moment, so count those who rode in with him: seen at the gallop just now, or still at it
    let riders = 1; for (const o of t.u.soldiers) if (o !== s && o.alive && o.vx * o.vx + o.vz * o.vz > CANTER * CANTER && Math.abs(o.x - s.x) < WITH_HIM && Math.abs(o.z - s.z) < WITH_HIM) riders++;
    if (S.t - t.hot < CARRY) riders = Math.max(riders, Math.min(t.riders, t.u.n));
    const q = riders < HANDFUL ? null : this.hits.ask(); if (!q) return;
    const dx = s.x - ear.x, dz = s.z - ear.z, d = distance(ear, s.x, s.z), less = q.less + (drives ? 0 : SHALLOW);
    if (this.out.play(HIT, { gain: IMPACT.volumeOf(d, riders, 4, 1.5) * volume(-less), pan: wide(panTo(ear, dx, dz, d)), delay: q.delay + STEP.lead, rate: 0.96 + Math.random() * 0.08, stepBack: STEP_BACK.hit - less })) this.hits.took(q.delay);
  }

  /** Once a frame. look: the men have just been counted. primed: false when time may have passed unseen. */
  frame(S: BattleStateView, ear: Ear, dt: number, look: boolean, primed: boolean): void {
    for (const q of [this.hits, this.roars, this.breaks]) q.pass(dt);
    const ai = S.aiSides; if (ai && ai[0] !== ai[1]) this.mine = ai[0] ? 1 : 0;
    this.list.forEach((t, k) => {
      const u = t.u, was = t.state; t.state = u.state;
      if (u.state !== was) {
        if (u.state === 'ready') t.since = S.t;
        else if (u.state === 'routing' && primed && S.t - t.since > STOOD) this.broke(ear, u);
      }
      if (look) this.charging(S, ear, t, k, primed);
    });
  }

  private broke(ear: Ear, u: UnitView): void {
    const q = this.breaks.ask(); if (!q) return;
    const dx = u.mx - ear.x, dz = u.mz - ear.z, d = distance(ear, u.mx, u.mz), less = q.less + (u.side === this.mine ? 0 : THEIRS);
    if (this.out.play(BREAK, { gain: BREAKING.volumeOf(d, u.n, 2, 1) * volume(-less), pan: wide(panTo(ear, dx, dz, d)), delay: q.delay + STEP.lead, rate: 0.96 + Math.random() * 0.08, stepBack: STEP_BACK.break - less / 2 })) this.breaks.took(q.delay);
  }

  /** Is this unit charging, how near is it, and does it shout? */
  private charging(S: BattleStateView, ear: Ear, t: Track, k: number, primed: boolean): void {
    const u = t.u, n = this.n[k]!, T = u.T, kind = u.order.kind;
    t.swell = 1;
    if (u.state !== 'ready' || u.engaged || !n || T.mis || (kind !== 'attack' && kind !== 'move')) return;
    const vx = this.vx[k]! / n, vz = this.vz[k]! / n, v = Math.sqrt(vx * vx + vz * vz);
    if (T.mounted ? this.fast[k]! < n * 0.3 : v < T.walk * 1.35) return;
    const foe = this.foe(S, u); if (!foe) return;
    const files = Math.max(1, u.curFiles || u.files), d = foe.d - (Math.ceil(n / files) - 1) * T.rk / 2;
    // a unit sent to a place charges too, if the enemy stands close in its way
    if (kind === 'move' && (d > 14 || vx * foe.x + vz * foe.z < 0.8 * v * foe.d)) return;
    if (T.mounted) t.swell = 1 + (SWELL_MOST - 1) * Math.max(0, Math.min(1, (SWELL_FROM - d) / (SWELL_FROM - 10)));
    if (d > (T.mounted ? FROM_HORSE : FROM_FOOT)) return;
    const fresh = S.t - t.charge > ROAR_AGAIN; t.riders = S.t - t.hot < CARRY ? Math.max(t.riders, this.fast[k]!) : this.fast[k]!; t.charge = t.hot = S.t;
    const q = fresh && primed ? this.roars.ask() : null; if (!q) return;
    const dx = u.mx - ear.x, dz = u.mz - ear.z, far = distance(ear, u.mx, u.mz), gain = SHOUT.volumeOf(far, n, 1.5, 1) * volume(-q.less - (t.roared ? HOARSE : 0));
    if (this.out.play(ROAR, { gain, pan: wide(panTo(ear, dx, dz, far)), delay: q.delay, rate: 0.95 + Math.random() * 0.1 })) { this.roars.took(q.delay); t.roared++; }
  }

  /** The nearest enemy who still stands, from the middle of a unit, if he is near enough to matter. */
  private foe(S: BattleStateView, u: UnitView): { d: number; x: number; z: number } | null {
    let best = 90 * 90, x = 0, z = 0, found = false;
    for (const o of S.units) {
      if (o.side === u.side || o.state !== 'ready' || Math.abs(o.mx - u.mx) > 110 || Math.abs(o.mz - u.mz) > 110) continue;
      for (const s of o.soldiers) { if (!s.alive) continue; const dx = s.x - u.mx, dz = s.z - u.mz, d = dx * dx + dz * dz; if (d < best) { best = d; x = dx; z = dz; found = true; } }
    }
    return found ? { d: Math.sqrt(best), x, z } : null;
  }
}
