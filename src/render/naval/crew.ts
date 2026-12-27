// The people on the decks (#379): marines who wait, cross and fight, and sailors who haul on the ropes, keep the lookout and climb the
// shrouds while a sail is set or furled. Also the hooks that hold two ships together, arrows and bolts. Who is where is in places.ts.
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CRAFT, fit, holders, type SeaBattle, type SeaEvent, type Vessel } from '../../naval';
import { chain, Geo, rotX, rotY, scale3, translate, type V3, type Xf } from '../style/hero/geom';
import { FACTION_COLORS } from '../style/palettes';
import { hx, spike, spar } from '../style/ships/build';
import { SHIPS } from '../style/ships/fleet';
import { meshOf } from '../style/ships/load';
import { RIGS, shroudAt } from '../style/ships/rig';
import { CHEST, figures, SHOULDER } from './figures';
import { hooks } from './grapples';
import { along, Lines, put, within, write } from './lines';
import { Many } from './many';
import { cross, DECKS, flight, over, post, stand, type Spot } from './places';
import { MODEL } from './models';

type Hue = readonly number[];
const rgb = (hex: string): number[] => { const c = Color3.FromHexString(hex).toLinearSpace(); return [c.r ** 0.4545, c.g ** 0.4545, c.b ** 0.4545, 1]; };
/** Tunics of sailors: undyed, brown and gray. */
const CLOTHES: readonly Hue[] = [[0.80, 0.72, 0.56, 1], [0.52, 0.38, 0.26, 1], [0.60, 0.58, 0.52, 1], [0.70, 0.52, 0.34, 1]];
type Does = 'waits' | 'fights' | 'pulls' | 'climbs';
/** He lies on the deck of a ship and goes with it, or has dropped between two ships. */
interface Fall { readonly on: number | null; readonly at: Spot; readonly face: number; readonly body: Hue; readonly shield: Hue; readonly near: boolean; ago: number }
interface Shot { readonly from: Spot; readonly to: Spot; readonly high: number; readonly takes: number; readonly long: number; ago: number }

export class Crew {
  private readonly m: Record<'tunic' | 'shield' | 'far' | 'marine' | 'sailor' | 'sword' | 'spear' | 'pull' | 'hook', Many>;
  private readonly shots: Lines; private readonly ropes: Lines; private readonly one = new Float32Array(16);
  private readonly had: number[]; private falls: Fall[] = []; private flying: Shot[] = []; private seed = 7;
  constructor(scene: Scene, private readonly b: SeaBattle, private readonly colors: readonly [string, string]) {
    const f = figures(scene), men = b.ships.reduce((n, s) => n + CRAFT[s.navy].men + RIGS[MODEL[s.navy]].hands.length + 3, 0) + 60, many = (m: Parameters<typeof this.keep>[0], colored = false): Many => this.keep(m, men, colored);
    const hook = new Geo(); spar(hook, [0, 0, -0.35], [0, 0, 0.05], 0.035, 0.035, hx('#80858e'), 4); for (let i = 0; i < 3; i++) { const a = i * 2.094, c = Math.cos(a), n = Math.sin(a); spar(hook, [0, 0, 0.05], [c * 0.2, n * 0.2, 0.0], 0.03, 0.03, hx('#80858e'), 4); spike(hook, [c * 0.2, n * 0.2, 0], [c * 0.26, n * 0.26, -0.24], 0.035, hx('#ccd0d6'), 4); }
    const iron = meshOf(scene, 'hook', hook, false); iron.material = new StandardMaterial('hook', scene);
    this.m = { tunic: many(f.tunic, true), shield: many(f.shield, true), far: many(f.far, true), marine: many(f.marine), sailor: many(f.sailor), sword: many(f.sword), spear: many(f.spear), pull: many(f.pull), hook: many(iron) };
    this.shots = new Lines(scene, 'shots', 700, [0.95, 0.9, 0.78], 0.45); this.ropes = new Lines(scene, 'hook-ropes', 900, [0.78, 0.68, 0.48], 0.2);
    this.had = b.ships.map(s => s.men);
  }
  private keep(m: ConstructorParameters<typeof Many>[0], most: number, colored: boolean): Many { return new Many(m, most, colored); }
  private chance(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** Arrows fly to where she is now: the ships are slow and the way is short. */
  hear(e: SeaEvent): void {
    if (e.kind !== 'arrows' && e.kind !== 'bolt') return;
    const a = this.b.ships[e.by]!, x = this.b.ships[e.ship]!, far = Math.hypot(a.x - x.x, a.z - x.z), spread = (m: number): number => (this.chance() - 0.5) * m, ya = 4.4, bolt = e.kind === 'bolt';
    // The machine stands at the bow.
    const bow = bolt ? DECKS[a.navy].to + 3 : 0;
    for (let i = 0; i < e.shots; i++) {
      const long = CRAFT[x.navy].length * 0.6, k = spread(long), n = Math.sin(x.heading), c = Math.cos(x.heading), wide = bolt && e.hit ? 0 : spread(9), loose = bolt ? 0.2 : 4;
      this.flying.push({ from: [a.x + Math.sin(a.heading) * bow + spread(loose), ya, a.z + Math.cos(a.heading) * bow + spread(loose)], to: [x.x + n * k + c * wide, e.hit || Math.abs(wide) < 2.5 ? 2 : -0.5, x.z + c * k - n * wide], high: bolt ? far * 0.03 : far * 0.2, takes: far / (bolt ? 75 : 32) + 0.1, long: bolt ? 2.6 : 1.3, ago: -this.chance() * (bolt ? 0 : 1.1) });
    }
    if (this.flying.length > 700) this.flying.splice(0, this.flying.length - 700);
  }
  /** `hulls`: sixteen numbers for the hull of each ship, as it is drawn now. `near`: the ships he sees close by. `busy`: how hard its sailors work on the sails. */
  draw(hulls: Float32Array, near: Uint8Array, time: number, dt: number, busy: (id: number) => number): void {
    for (const m of Object.values(this.m)) m.begin(); this.shots.begin(); this.ropes.begin();
    for (const s of this.b.ships) {
      const was = this.had[s.id]!; this.had[s.id] = s.men;
      if (s.gone || s.sink > 0.25) continue;
      const foe = s.grip === null ? null : this.b.ships[s.grip]!, come = holders(this.b, s), body = rgb(FACTION_COLORS[SHIPS[MODEL[s.navy]].faction].lead), side = rgb(this.colors[s.side]), close = near[s.id]! > 0;
      if (close) this.sailors(s, hulls, time, busy(s.id), foe !== null);
      if (foe && (close || near[foe.id]!)) this.grapple(s, foe, hulls);
      // A prize has a few of the victors aboard.
      if (s.taken !== null) { const v = rgb(this.colors[s.taken]); for (let i = 0; i < 4; i++) this.man(put(hulls, s.id * 16, post(s.navy, i * 2)), s.heading, 0, v, v, 'waits', close, 0, true); continue; }
      if (!fit(s)) continue;
      const place = (i: number): { at: Spot; face: number; does: Does; on: number | null } => {
        if (foe) {
          const go = over(i, s.held, s.leaves);
          if (go > 0) {
            const [half, at] = abeam(foe, s), a = put(hulls, s.id * 16, post(s.navy, i)), z = put(hulls, foe.id * 16, stand(foe.navy, i, half, at));
            const deck = DECKS[s.navy], bow = put(hulls, s.id * 16, [0, deck.y, deck.to + 1]), back = s.leaves > 0 ? Math.PI : 0;
            return { at: cross(a, bow, z, go, s.navy === 'span'), face: go < 1 ? Math.atan2(z[0] - a[0], z[2] - a[2]) + back : foe.heading - half * Math.PI / 2, does: go === 1 ? 'fights' : 'waits', on: go === 1 ? foe.id : null };
          }
        } else if (come.length && come[0]!.held > 1 && i < 10) { const [half, at] = abeam(s, come[0]!); return { at: put(hulls, s.id * 16, stand(s.navy, i, half === 1 ? -1 : 1, at)), face: s.heading + half * Math.PI / 2, does: come[0]!.held > 4 ? 'fights' : 'waits', on: s.id }; }
        return { at: put(hulls, s.id * 16, post(s.navy, i)), face: s.heading + ((i * 7) % 5 - 2) * 0.12, does: 'waits', on: s.id };
      };
      for (let i = 0; i < s.men; i++) {
        const p = place(i), beat = time * 5.2 + i * 2.3 + s.id, hits = p.does === 'fights', step = hits ? 0.28 * Math.max(0, Math.sin(beat)) : 0;
        this.man([p.at[0] + Math.sin(p.face) * step, p.at[1] + (hits ? 0.08 * Math.abs(Math.sin(beat)) : 0), p.at[2] + Math.cos(p.face) * step], p.face, hits ? 0.18 * Math.max(0, Math.sin(beat)) : 0, body, side, p.does, close, beat, true);
      }
      for (let i = s.men; i < was; i++) { const p = place(i); this.falls.push({ on: p.on, at: p.on === null ? p.at : within(hulls, p.on * 16, p.at), face: p.face - (p.on === null ? 0 : this.b.ships[p.on]!.heading), body, shield: side, near: close, ago: 0 }); }
    }
    this.falls = this.falls.filter(f => (f.ago += dt) < (f.on === null ? 1.4 : 7) && !(f.on !== null && this.b.ships[f.on]!.sink > 0.25));
    for (const f of this.falls) this.man(f.on === null ? [f.at[0], f.at[1] - 4.9 * f.ago * f.ago, f.at[2]] : put(hulls, f.on * 16, [f.at[0], f.at[1] + 0.12 * Math.min(1, f.ago * 2) - Math.max(0, f.ago - 6) * 0.5, f.at[2]]), f.face + (f.on === null ? 0 : this.b.ships[f.on]!.heading), -1.5 * Math.min(1, f.ago * 2.2), f.body, f.shield, 'waits', f.near, 0, true, true);
    this.flying = this.flying.filter(s => (s.ago += dt) < s.takes);
    for (const s of this.flying) if (s.ago > 0) { const p = flight(s.from, s.to, s.ago / s.takes, s.high), q = flight(s.from, s.to, Math.min(1, s.ago / s.takes + 0.02), s.high), n = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, k = s.long / n; this.shots.piece(p, [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k], s.long > 2 ? 0.16 : 0.07); }
    for (const m of Object.values(this.m)) m.end(); this.shots.end(); this.ropes.end();
  }
  /** Those who work the ship. At rest they stand by the ropes; when a sail goes up or down two of them are in the shrouds and the rest haul. */
  private sailors(s: Vessel, hulls: Float32Array, time: number, busy: number, holds: boolean): void {
    const rig = RIGS[MODEL[s.navy]], o = s.id * 16, mast = rig.masts[0]!, lost = s.hull <= 50, wear = (i: number): Hue => CLOTHES[(i + s.id) % CLOTHES.length]!;
    rig.hands.forEach((p, i) => {
      if ((s.hull < 90 && i % 3 === 2) || (lost && i % 2)) return;
      const right = p[0] >= 0 ? 1 : -1, watch = i >= 4, hauls = !watch && (holds || busy > 0.02), beat = time * 2.4 + i * 0.9 + s.id;
      // Up the shrouds and down again with the work.
      if (!watch && i < 2 && busy > 0.02 && !lost && !holds) { const t = 0.06 + 0.72 * busy, q = shroudAt(mast, right, 0, t); return this.man(put(hulls, o, [q[0] + right * 0.12, q[1] - 0.9, q[2]]), s.heading - right * Math.PI / 2, 0.22, wear(i), null, 'climbs', true, time * 5 + i, false); }
      this.man(put(hulls, o, p), s.heading + (watch ? Math.sin(time * 0.35 + s.id) * 0.8 : hauls ? right * (Math.PI / 2) : right * 0.9), hauls ? -0.24 - 0.14 * Math.sin(beat) : 0, wear(i), null, watch ? 'waits' : 'pulls', true, beat, false);
    });
    if (mast.top && !lost && s.taken === null) this.man(put(hulls, o, [0, mast.top + 0.06, mast.foot[2] + (mast.head[2] - mast.foot[2]) * 0.9 + 0.12]), s.heading + Math.sin(time * 0.3 + s.id * 2) * 1.4, 0, wear(3), null, 'waits', true, 0, false);
  }
  /** The hooks fly over with their ropes behind them, bite, and are hauled in. */
  private grapple(a: Vessel, x: Vessel, hulls: Float32Array): void {
    if (a.leaves > 0 && a.leaves < 0.35) return; // cut
    for (const h of hooks(a, x, a.held)) {
      const p = put(hulls, a.id * 16, h.from), to = put(hulls, x.id * 16, h.to), q = h.out < 1 ? flight(p, to, h.out, 2.4) : to, n = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, before: Spot = [q[0] - (q[0] - p[0]) / n * 0.1, q[1] - (q[1] - p[1]) / n * 0.1, q[2] - (q[2] - p[2]) / n * 0.1];
      this.ropes.rope(p, q, h.sag, 6, 0.045); this.m.hook.add(along(before, q, 1.5, 1.5, this.one), 0);
    }
  }
  /** One man on his feet, who leans forward by `lean`. A little larger than life, to be seen. */
  private man(p: Spot, face: number, lean: number, body: Hue, shield: Hue | null, does: Does, near: boolean, beat: number, marine: boolean, fallen = false): void {
    const k = near ? 1.06 : 1.15, m: Xf = chain(scale3(k, k, k), rotX(lean), rotY(face), translate(p[0], p[1], p[2]));
    write(m, this.one);
    if (!near) { this.m.far.add(this.one, 0, body); if (shield) this.m.shield.add(this.one, 0, shield); return; }
    this.m.tunic.add(this.one, 0, body); this.m[marine ? 'marine' : 'sailor'].add(this.one, 0); if (shield) this.m.shield.add(this.one, 0, shield);
    if (fallen) return;
    const arm = (at: V3, turn: number): Float32Array => write(chain(rotX(turn), translate(...at), m), this.one);
    if (!marine) this.m.pull.add(arm(CHEST, does === 'climbs' ? -1.15 - 0.35 * Math.sin(beat) : does === 'pulls' ? -0.1 + 0.16 * Math.sin(beat) : 1.0), 0);
    else if (does === 'fights') this.m.sword.add(arm(SHOULDER, -0.9 + 1.25 * Math.max(-0.4, Math.sin(beat))), 0);
    else this.m.spear.add(arm(SHOULDER, 0), 0);
  }
}
/** The side of `x` that the other lies at, and how far along her it is. */
function abeam(x: Vessel, o: Vessel): [1 | -1, number] {
  // With a bridge the bow is what lies at her, and with hooks the whole side.
  const l = o.navy === 'span' && o.grip === x.id ? CRAFT.span.length * 0.5 : 0, dx = o.x + Math.sin(o.heading) * l - x.x, dz = o.z + Math.cos(o.heading) * l - x.z;
  return [dx * Math.cos(x.heading) - dz * Math.sin(x.heading) > 0 ? 1 : -1, dx * Math.sin(x.heading) + dz * Math.cos(x.heading)];
}
