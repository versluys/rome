// Settlement kit and layouts (issue #232): sizes, overlaps, water and slopes.
import { describe, expect, it } from 'vitest';
import type { FactionCode, SettlementSize } from '../../../shared/hexmap';
import { KIT, PARTS, ROOM } from './kit';
import { clash, floorOf, floorY, HOMES, layout, matrix, type Place, type Site } from './layout';
import { LineIndex } from './places';
import { FOOT_KM } from './solid';

const STYLES: FactionCode[] = ['valley', 'southland', 'cascadia', 'basin'], SIZES: SettlementSize[] = [1, 2, 3, 4, 5];
const flat: Site = { groundY: () => 0, dry: () => true, road: () => Infinity };
const place = (style: FactionCode, size: SettlementSize): Place => ({ id: `${style}${size}`, x: 10, z: -20, size, style });
const homes = (l: ReturnType<typeof layout>) => l.items.filter(i => ['hut', 'house', 'house2'].includes(i.part)).length;

describe('settlements', () => {
  it('has every part in every style, inside its stated room and light enough to repeat', () => {
    for (const s of STYLES) for (const p of PARTS) {
      const g = KIT[s][p](), n = g.positions.length / 3;
      expect(g.positions.every(Number.isFinite) && g.normals.every(Number.isFinite), `${s} ${p}`).toBe(true);
      expect(g.indices.every(i => i < n)).toBe(true);
      expect(g.indices.length / 3, `${s} ${p}`).toBeLessThan(700);
      for (let i = 0; i < n; i++) if (g.positions[3 * i + 1]! >= 0) { expect(Math.abs(g.positions[3 * i]!), `${s} ${p}`).toBeLessThan(ROOM[p][0] + 0.25); expect(Math.abs(g.positions[3 * i + 2]!), `${s} ${p}`).toBeLessThan(ROOM[p][1] + 0.3); }
    }
  });

  it('grows with size, never overlaps, and never moves between visits', () => {
    for (const s of STYLES) {
      let last = 0;
      for (const z of SIZES) {
        const l = layout(place(s, z), flat), b = l.items.filter(i => i.part !== 'wall' && i.part !== 'tower' && i.part !== 'gate');
        expect(homes(l), `${s} ${z}`).toBeGreaterThanOrEqual(HOMES[z] * 0.6);
        expect(homes(l)).toBeGreaterThan(last); last = homes(l);
        expect(l.items.some(i => i.part === 'wall')).toBe(z >= 4);
        expect(l.items.some(i => i.part === 'landmark')).toBe(z === 5);
        expect(l.items.some(i => i.part === 'market')).toBe(z >= 3);
        for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(clash(b[i]!, b[j]!), `${s} ${z}: ${b[i]!.part} and ${b[j]!.part}`).toBe(false);
        expect(layout(place(s, z), flat)).toEqual(l);
      }
    }
  });

  it('stays out of the water and stands on a slope without floating', () => {
    const shore: Site = { groundY: x => 0.18 * (x - 10), dry: x => x < 12, road: () => Infinity };
    for (const s of STYLES) for (const z of SIZES) for (const i of layout(place(s, z), shore).items) {
      if (i.to) { expect(i.x < 12 && i.to[0] < 12).toBe(true); continue; }
      const f = i.part === 'gate' || i.part === 'tower' ? [[i.x, i.z] as const] : floorOf(i), y = floorY(i, shore.groundY);
      for (const [x, w] of f) { expect(x, `${s} ${z} ${i.part}`).toBeLessThan(12); const drop = y - shore.groundY(x, w); expect(drop).toBeGreaterThanOrEqual(-1e-9); expect(drop).toBeLessThanOrEqual(FOOT_KM * i.scale); }
    }
  });

  it('lays a wall piece from post to post along the ground', () => {
    const m = new Float32Array(16);
    matrix({ part: 'wall', x: 0, z: 0, to: [0, 2], turn: Math.PI / 2, scale: 1, tone: 0 }, (_x, z) => z, m, 0);
    const end = (k: number) => [m[12]! + k * m[0]!, m[13]! + k * m[1]!, m[14]! + k * m[2]!];
    expect(end(-0.5)).toEqual([0, 0, 0]); expect(end(0.5)).toEqual([0, 2, 2]);
  });
});

describe('how far the nearest line is', () => {
  it('leaves nothing out to be fast: the same number as measuring every piece near by', () => {
    const at = (k: number): number => ((k * 7919) % 1000) / 100, lines = Array.from({ length: 60 }, (_, k) => [at(k), at(k + 61), at(k) + at(k + 7) / 8 - 0.6, at(k + 61) + at(k + 23) / 8 - 0.6, k % 3 ? 0 : at(k + 5) / 20] as const), km = 2.5, all = new LineIndex(km);
    for (const l of lines) all.add(...l);
    let within = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const x = i / 4, z = j / 4;
      let best = Infinity;
      for (const [ax, az, bx, bz, half] of lines) { const ux = bx - ax, uz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); best = Math.min(best, Math.hypot(x - ax - t * ux, z - az - t * uz) - half); }
      if (best < 0) within++;
      expect(all.edge(x, z)).toBeCloseTo(best, 12);
    }
    expect(within).toBeGreaterThan(20); // some of the points are in the water
  });
});
