import { describe, expect, it } from 'vitest';
import { FACTION_IDS } from '../palettes';
import { buildMarine, buildShip } from './build';
import { boarding, BRIDGE_LANDS, finTurn, marinesOf, marinesOver, RAM_HIT, ramming } from './film';
import { flagPose, SHIP_IDS, SHIP_PARTS, SHIP_TRIS, shipFor, shipPose, SHIPS, wearOf } from './fleet';
import type { ShipId, ShipPart } from './fleet';
import { sailPicture } from './sail';

const LEVELS = [0, 1, 2] as const, part = (p: ShipPart): number => SHIP_PARTS.indexOf(p) * 16;
/** A point of a piece after its matrix (Babylon's order: the move is in the last row). */
const put = (m: Float32Array, o: number, p: readonly number[]): number[] => [0, 1, 2].map(k => m[o + k]! * p[0]! + m[o + 4 + k]! * p[1]! + m[o + 8 + k]! * p[2]! + m[o + 12 + k]!);
const still = { x: 0, y: 0, z: 0, heading: 0, scale: 1, time: 0, speed: 0 };

describe('warships (#316)', () => {
  it('gives each navy its own ship, and Tallas none', () => {
    expect(FACTION_IDS.map(f => [f, shipFor(f)])).toEqual([['valley', 'span_galley'], ['cascadia', 'fin_boat'], ['southland', 'sunbeak'], ['basin', null]]);
  });
  it('keeps every level inside its triangle budget, with sound numbers', () => {
    for (const id of SHIP_IDS) for (const l of LEVELS) {
      const parts = Object.values(buildShip(id, l)), n = parts.reduce((s, g) => s + g.tris, 0);
      expect(n, `${id} level ${l}`).toBeLessThanOrEqual(SHIP_TRIS[l]); expect(n, `${id} level ${l}`).toBeGreaterThan(SHIP_TRIS[l] * 0.4);
      for (const g of parts) { expect(g.pos.every(Number.isFinite) && g.nrm.every(Number.isFinite) && g.col.every(c => c >= 0 && c <= 1), `${id} level ${l}`).toBe(true); expect(g.nrm.length).toBe(g.pos.length); expect(g.col.length).toBe(g.pos.length); for (const i of g.idx) if (i >= g.verts) throw new Error(`${id} level ${l}: bad index`); }
    }
  });
  it('is as long and as high as the catalog says, at every level', () => {
    for (const id of SHIP_IDS) for (const l of LEVELS) {
      const p = buildShip(id, l), lo = [9, 9, 9], hi = [-9, -9, -9];
      for (const k of ['hull', 'sail'] as const) p[k].pos.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3]!, x); hi[i % 3] = Math.max(hi[i % 3]!, x); });
      expect(Math.abs(hi[2]! - lo[2]! - SHIPS[id].length), `${id} level ${l} length`).toBeLessThan(1); expect(Math.abs(hi[1]! - SHIPS[id].height), `${id} level ${l} height`).toBeLessThan(0.3); expect(lo[1]).toBeLessThan(0);
    }
  });
  it('dips the blades in the water at full speed and lifts them clear at rest', () => {
    for (const id of SHIP_IDS) {
      const g = buildShip(id, 0).oarsR; let tip = [0, 0, 0]; for (let i = 0; i < g.verts; i++) if (g.pos[i * 3]! > tip[0]!) tip = [g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!];
      const height = (time: number, speed: number): number => put(shipPose(id, { ...still, time, speed }, new Float32Array(80)), part('oarsR'), tip)[1]!, T = 1 / SHIPS[id].beat, over = Array.from({ length: 24 }, (_x, i) => height((i / 24) * T, 1));
      expect(height(0, 0), `${id} at rest`).toBeGreaterThan(0.05); expect(Math.min(...over), `${id} pull`).toBeLessThan(-0.05); expect(Math.max(...over), `${id} return`).toBeGreaterThan(0.2);
    }
  });
  it('stands the boarding bridge up and drops it over the bow', () => {
    const end = (bridge: number): number[] => put(shipPose('span_galley', { ...still, bridge }, new Float32Array(80)), part('bridge'), [0, 4, 14.4]);
    expect(end(0)[1]).toBeGreaterThan(9); expect(end(1)[1]).toBeLessThan(4); expect(end(1)[2]).toBeGreaterThan(SHIPS.span_galley.length / 2);
  });
  it('turns, scales and places a ship as asked', () => {
    const m = shipPose('fin_boat', { ...still, x: 10, z: 20, heading: Math.PI / 2, scale: 2 }, new Float32Array(80)), bow = put(m, part('hull'), [0, 0, 5]);
    expect(bow[0]).toBeCloseTo(20, 0); expect(bow[2]).toBeCloseTo(20, 0);
  });
  it('paints each sail with a device on the faction cloth', () => {
    const seen = new Set<string>();
    for (const id of SHIP_IDS as ShipId[]) { const t = sailPicture(id, 64), at = (x: number, y: number): string => [...t.data.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 3)].map(v => v >> 5).join(); expect(at(30, 32), `${id} device`).not.toBe(at(2, 2)); expect(at(62, 32), `${id} hem`).not.toBe(at(2, 2)); seen.add(at(2, 2)); }
    expect(seen.size).toBe(3);
  });
});

/** Highest point of a whole ship, all pieces together, over the water. */
const top = (id: ShipId, parts: ReturnType<typeof buildShip>, s: Parameters<typeof shipPose>[1]): number => {
  const m = shipPose(id, s, new Float32Array(16 * SHIP_PARTS.length)); let y = -99;
  for (const p of SHIP_PARTS) for (let i = 0; i < parts[p].pos.length; i += 3) y = Math.max(y, put(m, part(p), parts[p].pos.slice(i, i + 3))[1]!);
  return y;
};
describe('damage to warships (#319)', () => {
  it('leaves a whole ship exactly as Eric approved it', () => {
    // the sum of every number in the shapes of #316, each with its own weight
    const was: Record<ShipId, number[]> = { span_galley: [3109505026.63, 381905252.52, 19352645.31], sunbeak: [2345986137.69, 345416162.91, 15161046.42], fin_boat: [2341997092.44, 208016421.11, 14152663.27] };
    for (const id of SHIP_IDS) for (const l of LEVELS) { let sum = 0, n = 0; const p = buildShip(id, l); for (const k of Object.values(p)) for (const a of [k.pos, k.nrm, k.col, k.uv, k.idx]) for (const x of a) sum += x * (1 + (n++ % 97)); expect(sum, `${id} level ${l}`).toBeCloseTo(was[id][l]!, 0); }
    const a = shipPose('sunbeak', { ...still, time: 3, speed: 0.6 }, new Float32Array(80)); expect([...shipPose('sunbeak', { ...still, time: 3, speed: 0.6, hull: 95, sink: 0, strike: 0 }, new Float32Array(80))]).toEqual([...a]);
  });
  it('wears the colors of whoever owns her, and keeps her shape (Eric, Dec 27)', () => {
    const colors = (p: ReturnType<typeof buildShip>): string => Object.values(p).map(g => [...g.col].map(c => c.toFixed(2)).join()).join('|');
    for (const id of SHIP_IDS) for (const l of LEVELS) {
      const own = buildShip(id, l), seen = new Set([colors(own)]);
      expect(colors(buildShip(id, l, { faction: SHIPS[id].faction }))).toBe(colors(own));
      for (const f of ['valley', 'southland', 'cascadia', 'basin'] as const) if (f !== SHIPS[id].faction) {
        const p = buildShip(id, l, { faction: f });
        for (const k of SHIP_PARTS) { expect([...p[k].pos], `${id} ${f} ${k}`).toEqual([...own[k].pos]); expect(p[k].idx.length).toBe(own[k].idx.length); }
        expect(seen.has(colors(p)), `${id} of ${f} at level ${l}`).toBe(false); seen.add(colors(p));
      }
    }
    const sails = (['valley', 'southland', 'cascadia', 'basin'] as const).map(f => [...sailPicture('fin_boat', 64, f).data].join()); expect(new Set(sails).size).toBe(4);
    expect([...sailPicture('span_galley', 64, 'cascadia').data]).toEqual([...sailPicture('fin_boat', 64).data]);
  });
  it('calls a hull damaged under 90 and wrecked at 50 or less, as the panels do', () => { expect([100, 90, 89, 51, 50, 0].map(wearOf)).toEqual(['whole', 'whole', 'damaged', 'damaged', 'wrecked', 'wrecked']); });
  it('keeps hurt ships inside the same budgets, with sound numbers, and takes cloth away', () => {
    for (const id of SHIP_IDS) for (const l of LEVELS) {
      let cloth = Infinity;
      for (const wear of ['whole', 'damaged', 'wrecked'] as const) {
        const p = buildShip(id, l, { wear }), n = Object.values(p).reduce((s, g) => s + g.tris, 0), name = `${id} ${wear} level ${l}`; expect(n, name).toBeLessThanOrEqual(SHIP_TRIS[l]);
        for (const g of Object.values(p)) { expect(g.pos.every(Number.isFinite) && g.nrm.every(Number.isFinite) && g.col.every(c => c >= 0 && c <= 1), name).toBe(true); expect(g.nrm.length).toBe(g.pos.length); expect(g.col.length).toBe(g.pos.length); expect(g.uv.length / 2).toBe(g.verts); for (const i of g.idx) if (i >= g.verts) throw new Error(`${name}: bad index`); }
        const s = p.sail, at = (i: number): number[] => s.pos.slice(s.idx[i]! * 3, s.idx[i]! * 3 + 3); let area = 0;
        for (let i = 0; i < s.idx.length; i += 3) { const [a, b, c] = [at(i), at(i + 1), at(i + 2)], u = b.map((x, k) => x - a[k]!), v = c.map((x, k) => x - a[k]!); area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; }
        expect(area, name).toBeLessThan(cloth * 0.86); expect(area, name).toBeGreaterThan(4); cloth = area;
      }
    }
  });
  it('lets a hurt ship lie lower and lean to the side asked for', () => {
    for (const id of SHIP_IDS) {
      const rail = (hull: number, x: number, lean: 1 | -1 = 1): number => put(shipPose(id, { ...still, hull, lean }, new Float32Array(80)), 0, [x, 2, 0])[1]!;
      expect(rail(80, 0)).toBeLessThan(rail(100, 0) - 0.1); expect(rail(30, 0)).toBeLessThan(rail(80, 0)); expect(rail(30, 2)).toBeLessThan(rail(30, -2) - 0.4); expect(rail(30, 2, -1)).toBeGreaterThan(rail(30, -2, -1) + 0.4);
    }
  });
  it('sinks from afloat to gone: nothing over the water at the end, and it never comes up again near it', () => {
    for (const id of SHIP_IDS) for (const wear of ['damaged', 'wrecked'] as const) {
      const p = buildShip(id, 2, { wear }), hull = wear === 'damaged' ? 60 : 20;
      expect(top(id, p, { ...still, hull, sink: 0.5 }), `${id} half way`).toBeGreaterThan(0.4);
      for (const time of [0, 1.3, 2.9]) for (const lean of [1, -1] as const) expect(top(id, p, { ...still, time, hull, lean, sink: 1 }), `${id} ${wear} gone`).toBeLessThan(-0.1);
      const tops = Array.from({ length: 11 }, (_x, i) => top(id, p, { ...still, hull, sink: 0.7 + i * 0.03 })); for (let i = 1; i < tops.length; i++) expect(tops[i]!, `${id} ${wear}`).toBeLessThanOrEqual(tops[i - 1]! + 0.05);
    }
  });
  it('strikes the sail to the deck, and hoists the flag of the winner over it', () => {
    for (const id of SHIP_IDS) {
      const g = buildShip(id, 2, { struck: true }).sail, high = (strike: number): number => { const m = shipPose(id, { ...still, strike }, new Float32Array(80)); let y = 0; for (let i = 0; i < g.pos.length; i += 3) y = Math.max(y, put(m, part('sail'), g.pos.slice(i, i + 3))[1]!); return y; };
      expect(high(0), id).toBeGreaterThan(9); expect(high(1), id).toBeLessThan(4.6);
      const y = (k: number): number => flagPose(id, { ...still, strike: 1 }, k, new Float32Array(16))[13]!; expect(y(1), id).toBeGreaterThan(9); expect(y(0)).toBeLessThan(4); expect(flagPose(id, still, 0, new Float32Array(16))[0]).toBe(0);
    }
  });
});

/** A point of the world, in metres of a ship: across, up and along, as its hull stands. */
const from = (id: ShipId, s: Parameters<typeof shipPose>[1], p: readonly number[]): number[] => { const m = shipPose(id, s, new Float32Array(80)), d = [0, 1, 2].map(k => p[k]! - m[12 + k]!), q = s.scale * s.scale; return [0, 4, 8].map(o => (d[0]! * m[o]! + d[1]! * m[o + 1]! + d[2]! * m[o + 2]!) / q); };
const HALF: Record<ShipId, number> = { span_galley: 3.05, sunbeak: 3.25, fin_boat: 1.6 }, DECK: Record<ShipId, number> = { span_galley: 2.35, sunbeak: 3.0, fin_boat: 0.78 };
const her = { x: 40, y: 0.5, z: -7, heading: 0.9, scale: 0.4, time: 2, speed: 0.5 };
/** The farthest a point of a ship moves between two moments near each other, in metres of ship: a pose may not jump. */
const leap = (id: ShipId, f: (k: number) => Parameters<typeof shipPose>[1], p: number[], o: ShipPart = 'hull'): number => { let far = 0, was: number[] | null = null; for (let i = 0; i <= 400; i++) { const s = f(i / 400), q = put(shipPose(id, s, new Float32Array(80)), part(o), p); if (was) far = Math.max(far, Math.hypot(q[0]! - was[0]!, q[1]! - was[1]!, q[2]! - was[2]!) / s.scale); was = q; } return far; };

describe('the blows of a sea battle (#319)', () => {
  it('drives the beak into her side at RAM_HIT, from either side, and pulls it out again', () => {
    for (const id of SHIP_IDS) for (const side of [1, -1] as const) {
      const tip = (k: number): number => { const b = ramming(id, her, side, k); return side * from(id, b.victim, put(shipPose('sunbeak', b.beak, new Float32Array(80)), 0, [0, 0.02, 17.4]))[0]!; }, name = `${id} side ${side}`;
      expect(tip(0), name).toBeGreaterThan(30); expect(tip(RAM_HIT - 0.02), name).toBeGreaterThan(HALF[id] * 0.6); expect(tip(0.56), name).toBeLessThan(HALF[id] * 0.45); expect(tip(1), name).toBeGreaterThan(HALF[id] + 4);
      expect(leap('sunbeak', k => ramming(id, her, side, k).beak, [0, 0, 17.4]), name).toBeLessThan(0.6); expect(leap(id, k => ramming(id, her, side, k).victim, [0, 9, 0]), name).toBeLessThan(0.3);
      const end = ramming(id, her, side, 1).victim; expect(Math.hypot(end.x - her.x, end.z - her.z) / her.scale, name).toBeCloseTo(2.6, 1);
    }
  });
  it('drops the bridge inside her rail, on any ship, whole or low in the water', () => {
    for (const id of SHIP_IDS) for (const side of [1, -1] as const) for (const hull of [100, 30]) {
      const end = (k: number): number[] => { const b = boarding(id, { ...her, hull, lean: side }, side, k); return from(id, b.victim, put(shipPose('span_galley', b.galley, new Float32Array(80)), part('bridge'), [0, 3.9, 14.3])); }, name = `${id} side ${side} hull ${hull}`;
      expect(end(0.2)[1], name).toBeGreaterThan(8); const down = end(BRIDGE_LANDS + 0.3); expect(Math.abs(down[0]!), name).toBeLessThan(HALF[id]); expect(down[1], name).toBeGreaterThan(-0.4); expect(down[1], name).toBeLessThan(4.4);
      expect(leap('span_galley', k => boarding(id, { ...her, hull }, side, k).galley, [0, 4, 14.3], 'bridge'), name).toBeLessThan(0.7);
    }
  });
  it('starts the marines exactly where they stand on deck, and lands all of them on hers', () => {
    for (const level of LEVELS) for (const hull of [100, 30]) {
      const wear = wearOf(hull), n = marinesOf(level, hull), one = buildMarine(level), withThem = buildShip('span_galley', level, { wear }), without = buildShip('span_galley', level, { wear, marines: false });
      expect(withThem.hull.tris - without.hull.tris).toBe(n * one.tris);
      for (const id of SHIP_IDS) for (const side of [1, -1] as const) {
        const at = (over: number): Float32Array => { const b = boarding(id, her, side, 0.9, { hull }); return marinesOver(id, b.galley, b.victim, side, over, level, new Float32Array(16 * n)); }, b = boarding(id, her, side, 0.9, { hull }), deck = shipPose('span_galley', b.galley, new Float32Array(80)), a = at(0), z = at(1);
        // the first marine's helmet, as it is in the hull of the ship with her marines aboard
        let i = 0; while (i < without.hull.pos.length && withThem.hull.pos[i] === without.hull.pos[i]) i++; i -= i % 3;
        for (const q of [0, 9, one.pos.length - 3]) { const x = put(a, 0, one.pos.slice(q, q + 3)), y = put(deck, 0, withThem.hull.pos.slice(i + q, i + q + 3)); expect(Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!) / her.scale, `level ${level}`).toBeLessThan(0.002); }
        for (let m = 0; m < n; m++) { const p = from(id, b.victim, [z[m * 16 + 12]!, z[m * 16 + 13]!, z[m * 16 + 14]!]); expect(Math.abs(p[0]!), id).toBeLessThan(HALF[id]); expect(p[1], id).toBeCloseTo(DECK[id], 2); expect(Math.abs(p[2]!), id).toBeLessThan(8); }
        let was = a, far = 0; for (let k = 1; k <= 300; k++) { const now = at(k / 300); for (let m = 0; m < n; m++) far = Math.max(far, Math.hypot(now[m * 16 + 12]! - was[m * 16 + 12]!, now[m * 16 + 13]! - was[m * 16 + 13]!, now[m * 16 + 14]! - was[m * 16 + 14]!) / her.scale); was = now; } expect(far, 'no marine jumps').toBeLessThan(0.45);
      }
    }
  });
  it('turns the Fin Boat through the angle asked for, the way she points, leaning into it', () => {
    for (const by of [2.4, -1.2]) {
      const end = finTurn(her, by, 1), half = finTurn(her, by, 0.5); expect(end.heading - her.heading).toBeCloseTo(by, 5); expect(end.heel).toBeCloseTo(0, 5); expect(Math.sign(half.heel!)).toBe(Math.sign(by)); expect(half.oars![by > 0 ? 0 : 1]).toBeLessThan(0); expect(half.oars![by > 0 ? 1 : 0]).toBeGreaterThan(0.9);
      expect(finTurn(her, by, 0)).toMatchObject({ x: her.x, z: her.z, heading: her.heading }); const a = finTurn(her, by, 0.5), b = finTurn(her, by, 0.501), w = Math.atan2(b.x - a.x, b.z - a.z); expect(Math.cos(w - a.heading)).toBeGreaterThan(0.98);
      expect(leap('fin_boat', k => finTurn(her, by, k), [0, 9, 0])).toBeLessThan(0.3);
    }
  });
});
