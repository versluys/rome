import { describe, expect, it } from 'vitest';
import { FACTION_IDS } from '../palettes';
import { buildShip } from './build';
import { SHIP_IDS, SHIP_PARTS, SHIP_TRIS, shipFor, shipPose, SHIPS } from './fleet';
import type { ShipId, ShipPart } from './fleet';
import { sailPicture } from './sail';

const LEVELS = [0, 1, 2] as const, part = (p: ShipPart): number => SHIP_PARTS.indexOf(p) * 16;
/** A point of a piece after its matrix (Babylon's order: the move is in the last row). */
const put = (m: Float32Array, o: number, p: readonly number[]): number[] => [0, 1, 2].map(k => m[o + k]! * p[0]! + m[o + 4 + k]! * p[1]! + m[o + 8 + k]! * p[2]! + m[o + 12 + k]!);
const still = { x: 0, y: 0, z: 0, heading: 0, scale: 1, time: 0, speed: 0 };

describe('warships (#316)', () => {
  it('gives each navy its own ship, and Talassa none', () => {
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
