import { describe, expect, it } from 'vitest';
import { FACTION_IDS } from '../palettes';
import { buildShip } from './build';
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
