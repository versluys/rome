// The people on the decks (#379): marines who wait, cross and fight, and sailors who haul on the ropes, keep the lookout and climb the
// shrouds while a sail is set or furled. Also the hooks that hold two ships together, arrows and bolts. Who is where is in places.ts.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CRAFT, fit, flank, hauls, holders, type SeaBattle, type SeaEvent, type Vessel } from '../../naval';
import { chain, Geo, rotX, rotY, scale3, translate, type V3, type Xf } from '../style/hero/geom';
import { FACTION_COLORS } from '../style/palettes';
import { hx, spike, spar } from '../style/ships/build';
import { LIVERY } from '../style/ships/livery';
import { BENCH, LINES, room, TIERS } from '../style/ships/hulls';
import { plainSkin, skinned } from '../style/ships/skin';
import { RIGS, shroudAt } from '../style/ships/rig';
import { CHEST, figures, SHOULDER } from './figures';
import { hooks } from './grapples';
import { along, Lines, matrixAt, put, within, write } from './lines';
import { Many } from './many';
import { berth, cross, DECKS, flight, GO, melee, over, post, type Fighter, type Spot } from './places';
import { MODEL, type Owners } from './models';
import type { Stroke } from './oars';

type Hue = readonly number[];
const rgb = (hex: string): number[] => { const c = Color3.FromHexString(hex).toLinearSpace(); return [c.r, c.g, c.b, 1]; };
/** Tunics of sailors: undyed, brown and gray. */
const CLOTHES: readonly Hue[] = [[0.62, 0.50, 0.30, 1], [0.24, 0.12, 0.055, 1], [0.33, 0.31, 0.25, 1], [0.46, 0.24, 0.10, 1]];
type Does = 'waits' | 'fights' | 'pulls' | 'climbs';
/** He lies on the deck of a ship and goes with it, or has dropped between two ships. */
interface Fall { readonly on: number | null; readonly at: Spot; readonly face: number; readonly body: Hue; readonly shield: Hue; readonly near: boolean; ago: number }
interface Shot { readonly from: Spot; readonly to: Spot; readonly high: number; readonly takes: number; readonly long: number; ago: number }

export class Crew {
  private readonly m: Record<'tunic' | 'shield' | 'far' | 'marine' | 'sailor' | 'sword' | 'spear' | 'pull' | 'hook' | 'rower0' | 'rower1', Many>; /** What throws a shadow. */ readonly meshes: readonly Mesh[];
  private readonly shots: Lines; private readonly ropes: Lines; private readonly one = new Float32Array(16);
  /** Where each marine is on the deck he is on, so that he walks to his next place and does not jump. */
  private readonly walks = new Map<number, { on: number; at: [number, number, number]; face: number }>();
  private readonly had: number[]; private falls: Fall[] = []; private flying: Shot[] = []; private cuts: { readonly by: number; readonly ship: number; ago: number }[] = []; private seed = 7;
  constructor(scene: Scene, private readonly b: SeaBattle, private readonly colors: readonly [string, string], private readonly owners: Owners) {
    const f = figures(scene, owners.map(o => LIVERY[o].main)), men = b.ships.reduce((n, s) => n + CRAFT[s.navy].men + RIGS[MODEL[s.navy]].hands.length + 3, 0) + 60, many = (m: Parameters<typeof this.keep>[0], colored = false): Many => this.keep(m, men, colored);
    const hook = new Geo(); spar(hook, [0, 0, -0.35], [0, 0, 0.05], 0.035, 0.035, hx('#80858e'), 4); for (let i = 0; i < 3; i++) { const a = i * 2.094, c = Math.cos(a), n = Math.sin(a); spar(hook, [0, 0, 0.05], [c * 0.2, n * 0.2, 0.0], 0.03, 0.03, hx('#80858e'), 4); spike(hook, [c * 0.2, n * 0.2, 0], [c * 0.26, n * 0.26, -0.24], 0.035, hx('#ccd0d6'), 4); }
    const iron = skinned(scene, 'hook', hook); iron.material = plainSkin(scene, 'hook', 0.45, 1);
    this.m = { tunic: many(f.tunic, true), shield: many(f.shield, true), far: many(f.far, true), marine: many(f.marine), sailor: many(f.sailor), sword: many(f.sword), spear: many(f.spear), pull: many(f.pull), hook: many(iron), rower0: many(f.rowers[0]!), rower1: many(f.rowers[1]!) }; this.meshes = [f.tunic, f.shield, f.marine, f.sailor, f.sword, f.spear, f.pull, ...f.rowers];
    this.shots = new Lines(scene, 'shots', 700, [0.95, 0.9, 0.78], 0.45); this.ropes = new Lines(scene, 'hook-ropes', 900, [0.60, 0.48, 0.30], 0);
    this.had = b.ships.map(s => s.men);
  }
  private keep(m: ConstructorParameters<typeof Many>[0], most: number, colored: boolean): Many { return new Many(m, most, colored); }
  private chance(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** Arrows fly to where she is now: the ships are slow and the way is short. */
  hear(e: SeaEvent): void {
    if (e.kind === 'cut' || e.kind === 'letsgo') { this.cuts.push({ by: e.by, ship: e.ship, ago: 0 }); return; }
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
  draw(hulls: Float32Array, near: Uint8Array, time: number, dt: number, busy: (id: number) => number, strokes: readonly Stroke[]): void {
    for (const m of Object.values(this.m)) m.begin(); this.shots.begin(); this.ropes.begin();
    // Who fights whom, on every deck that is fought for: the crew of the ship itself against each enemy that lies at it.
    const parts = new Map<number, readonly Fighter[]>(), homes = new Map<number, { readonly side: 1 | -1; readonly men: readonly Fighter[] }[]>();
    for (const x of this.b.ships) {
      const come = holders(this.b, x).filter(a => fit(a)); if (!come.length || !fit(x)) continue;
      const home = Array.from({ length: x.men }, (_, i) => i).filter(i => x.grip === null || over(i, x.held, x.leaves) === 0).length, list: { side: 1 | -1; men: readonly Fighter[] }[] = [];
      come.forEach((a, k) => {
        const [side, at] = abeam(x, a), n = Array.from({ length: a.men }, (_, i) => i).filter(i => over(i, a.held, a.leaves) === 1).length, d = Math.floor(home / come.length) + (k < home % come.length ? 1 : 0), m = melee(x.navy, side, at, a.leaves > 0 ? 0 : n, d, come.length > 1);
        parts.set(a.id, m.attackers); list.push({ side, men: m.defenders });
      });
      homes.set(x.id, list);
    }
    for (const s of this.b.ships) {
      const was = this.had[s.id]!; this.had[s.id] = s.men;
      if (s.gone || s.sink > 0.25) continue;
      const foe = s.grip === null ? null : this.b.ships[s.grip]!, body = rgb(FACTION_COLORS[this.owners[s.side]].lead), side = rgb(this.colors[s.side]), close = near[s.id]! > 0;
      if (close && s.navy === 'fin') this.rowers(s, hulls, strokes[s.id]!);
      if (close) this.sailors(s, hulls, time, busy(s.id), foe !== null);
      if (foe && (close || near[foe.id]!)) this.grapple(s, foe, hulls);
      // A prize has a few of the victors aboard.
      if (s.taken !== null) { const v = rgb(this.colors[s.taken]); for (let i = 0; i < 4; i++) this.man(put(hulls, s.id * 16, post(s.navy, i * 2)), s.heading, 0, v, v, 'waits', close, 0, true); continue; }
      if (!fit(s)) continue;
      const home = homes.get(s.id), party = parts.get(s.id), place = (i: number): { at: Spot; face: number; does: Does; on: number | null } => {
        const key = s.id * 100 + i, go = foe ? over(i, s.held, s.leaves) : 0, had = this.walks.get(key);
        // On his way over the rail or the bridge. He lands where the fight has a place for him.
        if (foe && go > 0 && go < 1) {
          const q = party?.[i], [h2, along2] = abeam(foe, s), there: Spot = had?.on === foe.id ? had.at : q?.at ?? melee(foe.navy, h2, along2, GO.most, foe.men).attackers[Math.min(i, GO.most - 1)]!.at, a = put(hulls, s.id * 16, post(s.navy, i)), z = put(hulls, foe.id * 16, there), deck = DECKS[s.navy], bow = put(hulls, s.id * 16, [0, deck.y, deck.to + 1]);
          if (had?.on !== foe.id) this.walks.set(key, { on: foe.id, at: [there[0], there[1], there[2]], face: 0 });
          return { at: cross(a, bow, z, go, s.navy === 'span'), face: Math.atan2(z[0] - a[0], z[2] - a[2]) + (s.leaves > 0 ? Math.PI : 0), does: 'waits', on: null };
        }
        let on = s.id, want: Fighter = { at: post(s.navy, i), face: ((i * 7) % 5 - 2) * 0.12, foe: null };
        if (foe && go === 1) { on = foe.id; want = party?.[i] ?? { at: had?.on === on ? had.at : post(foe.navy, i), face: had?.face ?? 0, foe: null }; }
        else if (home) { // each enemy that lies at the ship has every second or third man against him
          let k = i % home.length, n = Math.floor(i / home.length); if (n >= home[k]!.men.length) { k = 0; n = home[0]!.men.length - 1; } want = home[k]!.men[n] ?? want;
        }
        // While she is hauled in, his marines stand ready along the rail, and two of her crew hack at the ropes.
        if (foe && hauls(s)) want = atRail(s, berth(s, foe), i);
        else if (home && i < 2) { const a = holders(this.b, s).find(hauls); if (a) want = { ...atRail(s, flank(s, a), i * 3 + 1), foe: 0 }; }
        const w = had?.on === on ? had : { on, at: [want.at[0], want.at[1], want.at[2]] as [number, number, number], face: want.face }, dx = want.at[0] - w.at[0], dz = want.at[2] - w.at[2], far = Math.hypot(dx, dz), step = Math.min(1, dt * 2.6 / Math.max(0.001, far)), turn = Math.atan2(Math.sin(want.face - w.face), Math.cos(want.face - w.face));
        w.at[0] += dx * step; w.at[2] += dz * step; w.at[1] = want.at[1]; w.face += turn * Math.min(1, dt * 7); this.walks.set(key, w);
        return { at: put(hulls, on * 16, w.at), face: this.b.ships[on]!.heading + w.face, does: want.foe !== null && far * (1 - step) < 0.5 ? 'fights' : 'waits', on };
      };
      for (let i = 0; i < s.men; i++) {
        const p = place(i), beat = time * 5.2 + i * 2.3 + s.id, hits = p.does === 'fights', step = hits ? 0.22 * Math.max(0, Math.sin(beat)) : 0;
        this.man([p.at[0] + Math.sin(p.face) * step, p.at[1] + (hits ? 0.08 * Math.abs(Math.sin(beat)) : 0), p.at[2] + Math.cos(p.face) * step], p.face, hits ? 0.18 * Math.max(0, Math.sin(beat)) : 0, body, side, p.does, close, beat, true);
      }
      for (let i = s.men; i < was; i++) { const p = place(i); this.walks.delete(s.id * 100 + i); this.falls.push({ on: p.on, at: p.on === null ? p.at : within(hulls, p.on * 16, p.at), face: p.face - (p.on === null ? 0 : this.b.ships[p.on]!.heading), body, shield: side, near: close, ago: 0 }); }
    }
    this.falls = this.falls.filter(f => (f.ago += dt) < (f.on === null ? 1.4 : 7) && !(f.on !== null && this.b.ships[f.on]!.sink > 0.25));
    for (const f of this.falls) this.man(f.on === null ? [f.at[0], f.at[1] - 4.9 * f.ago * f.ago, f.at[2]] : put(hulls, f.on * 16, [f.at[0], f.at[1] + 0.12 * Math.min(1, f.ago * 2) - Math.max(0, f.ago - 6) * 0.5, f.at[2]]), f.face + (f.on === null ? 0 : this.b.ships[f.on]!.heading), -1.5 * Math.min(1, f.ago * 2.2), f.body, f.shield, 'waits', f.near, 0, true, true);
    this.flying = this.flying.filter(s => (s.ago += dt) < s.takes);
    for (const s of this.flying) if (s.ago > 0) { const p = flight(s.from, s.to, s.ago / s.takes, s.high), q = flight(s.from, s.to, Math.min(1, s.ago / s.takes + 0.02), s.high), n = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, k = s.long / n; this.shots.piece(p, [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k], s.long > 2 ? 0.16 : 0.07); }
    this.severed(hulls, near, dt);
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
  /** The rowers of an open boat sit with their backs to the bow, lean into the stroke and fall back with it. Fewer oars, fewer men at them. */
  private rowers(s: Vessel, hulls: Float32Array, k: Stroke): void {
    if (!fit(s) || s.sink > 0.1) return; const hull = matrixAt(hulls, s.id * 16), a = Math.min(1, Math.abs(k.pull));
    for (const [e, i] of [[1, 0], [-1, 1]] as const) TIERS.fin_boat[0]!.z.forEach((z, j) => { if (j / 8 >= s.oars[i] + 0.3) return; const lean = 0.12 - 0.40 * a * Math.cos(k.phase + 0.10 * Math.sin(j * 2.3)) * -1; this.m[s.side ? 'rower1' : 'rower0'].add(write(chain(rotX(lean), rotY(Math.PI), translate(e * Math.min(BENCH.out, room(LINES.fin_boat, z - 0.1, BENCH.y + 0.25) - 0.34), BENCH.y, z + 0.6), hull), this.one), 0); });
  }
  /** The hooks fly over with their ropes behind them, bite, and are hauled in. */
  private grapple(a: Vessel, x: Vessel, hulls: Float32Array): void {
    if (a.leaves > 0 && a.leaves < 0.35) return; // cut
    for (const h of hooks(a, x, a.hooked)) {
      const p = put(hulls, a.id * 16, h.from), to = put(hulls, x.id * 16, h.to), q = h.out < 1 ? flight(p, to, h.out, 2.4) : to, n = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, before: Spot = [q[0] - (q[0] - p[0]) / n * 0.1, q[1] - (q[1] - p[1]) / n * 0.1, q[2] - (q[2] - p[2]) / n * 0.1];
      this.ropes.rope(p, q, h.sag, 6, 0.045); this.m.hook.add(along(before, q, 1.5, 1.5, this.one), 0);
    }
  }
  /** The ropes that were cut fall into the water, and the hooks go with them. */
  private severed(hulls: Float32Array, near: Uint8Array, dt: number): void {
    this.cuts = this.cuts.filter(c => (c.ago += dt) < 1.1);
    for (const c of this.cuts) if (near[c.by]! || near[c.ship]!) for (const h of hooks(this.b.ships[c.by]!, this.b.ships[c.ship]!, 9)) {
      const p = put(hulls, c.by * 16, h.from), q = put(hulls, c.ship * 16, h.to), k = 0.85 * (1 - 0.6 * c.ago), end: Spot = [p[0] + (q[0] - p[0]) * k, Math.max(-0.4, p[1] + (q[1] - p[1]) * k - 4.9 * c.ago * c.ago), p[2] + (q[2] - p[2]) * k];
      this.ropes.rope(p, end, 0.3, 5, 0.045); this.ropes.rope(q, [q[0], Math.max(-0.4, q[1] - 0.4 - 3 * c.ago), q[2]], 0, 2, 0.045);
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
/** The place of man `i` at the rail on one side of his deck, looking out. */
function atRail(s: Vessel, side: 1 | -1, i: number): Fighter { const d = DECKS[s.navy], n = Math.ceil(CRAFT[s.navy].men / 2), back = Math.floor(i / n); return { at: [side * d.wide * (0.95 - 0.6 * back), d.y, d.from + (d.to - d.from) * ((i % n) + 0.5 + 0.3 * back) / n], face: side * Math.PI / 2, foe: null }; }
/** The side of `x` that the other lies at, and how far along her it is. */
function abeam(x: Vessel, o: Vessel): [1 | -1, number] {
  // With a bridge the bow is what lies at her, and with hooks the whole side.
  const l = o.navy === 'span' && o.grip === x.id ? CRAFT.span.length * 0.5 : 0, dx = o.x + Math.sin(o.heading) * l - x.x, dz = o.z + Math.cos(o.heading) * l - x.z;
  return [dx * Math.cos(x.heading) - dz * Math.sin(x.heading) > 0 ? 1 : -1, dx * Math.sin(x.heading) + dz * Math.cos(x.heading)];
}
