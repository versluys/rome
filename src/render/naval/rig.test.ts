import { describe, expect, it } from 'vitest';
import type { V3 } from '../style/hero/geom';
import { SHIPS, type ShipId } from '../style/ships/fleet';
import { buildRig, haul, onShip, RIGS, sailPose, shroudAt, trim, type Trim } from '../style/ships/rig';
import { hooks, HOOKS, railAt } from './grapples';
import { alongside, berth, over } from './places';
import { put, within } from './lines';

const IDS = Object.keys(RIGS) as ShipId[], FRESH = 0.6;
const near = (a: V3, b: V3, by = 0.02): void => a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${a} and ${b}`).toBeLessThan(by));
describe('the rig of the warships', () => {
  it('carries its sails clear of the heads of the men, with yards on tall masts', () => {
    for (const id of IDS) for (const s of RIGS[id].sails) { const m = RIGS[id].masts[s.mast]!; for (const c of s.clews) expect(c[1] - m.foot[1], id).toBeGreaterThan(2.7); expect(m.head[1] - m.foot[1], id).toBeGreaterThan(9.5); expect(Math.abs(m.foot[2] - s.z)).toBeLessThan(0.5); }
    expect(SHIPS.sunbeak).toBeDefined(); expect(RIGS.sunbeak.masts).toHaveLength(2);
  });
  it('swings to the lee: the clew goes out to the side the wind blows to, further the more it comes from behind', () => {
    for (const heading of [0, 2, -3]) for (const rel of [0.5, 1, 1.6, 2.1]) for (const e of [1, -1]) {
      const t = trim('aft', heading, heading + e * rel, FRESH), out = (r: number): number => Math.abs(trim('aft', heading, heading + e * r, FRESH).swing); expect(t.set).toBe(1); expect(out(rel)).toBeLessThan(out(rel - 0.4));
      const s = RIGS.sunbeak.sails[0]!, c = onShip(sailPose(s, t).cloth, s.clews[0]! as V3); expect(Math.sign(c[0]), `${heading} ${e * rel}`).toBe(e); expect(Math.sign(t.fill)).toBe(e);
    }
    for (const e of [1, -1]) { const t = trim('square', 0, e * 1.2, FRESH); expect(Math.sign(t.swing)).toBe(e); expect(t.set).toBe(1); }
  });
  it('is furled in a calm and with the wind ahead, and stays on its side dead before the wind', () => {
    for (const k of ['square', 'aft'] as const) { expect(trim(k, 1, 1, 0.05).set).toBe(0); expect(trim(k, 0, Math.PI, 1).set).toBe(0); }
    expect(trim('aft', 0, 2, 1).set).toBe(1); expect(trim('square', 0, 2, 1).set).toBe(0);
    for (const was of [1, -1]) for (const w of [0.2, -0.2, 0]) expect(Math.sign(trim('aft', 0, w, 1, was).swing)).toBe(was);
  });
  it('takes the crew some seconds, and gets there', () => {
    const now: Trim = { swing: 0, fill: 0.1, set: 0 }, want = trim('aft', 0, 0.8, FRESH); haul(now, want, 'aft', 0.5); expect(now.set).toBeLessThan(0.2); for (let i = 0; i < 40; i++) haul(now, want, 'aft', 0.25); expect(now.set).toBe(1); expect(now.swing).toBeCloseTo(want.swing, 5); expect(now.fill).toBeCloseTo(want.fill, 5);
  });
  it('gathers the cloth up to its yard, and the corners at the yard never leave it', () => {
    for (const id of IDS) for (const s of RIGS[id].sails) for (const set of [0, 0.5, 1]) {
      const p = sailPose(s, { swing: 0.6, fill: 1, set }); near(onShip(p.cloth, s.yard[0] as V3), onShip(p.yard, s.yard[0] as V3)); near(onShip(p.cloth, s.yard[1] as V3), onShip(p.yard, s.yard[1] as V3));
      if (set === 1) near(onShip(p.cloth, s.clews[0]! as V3), onShip(p.yard, s.clews[0]! as V3));
    }
  });
  it('is built whole at every level, lighter far off, and keeps shrouds from rail to mast', () => {
    for (const id of IDS) {
      const count = (l: 0 | 1 | 2): number => { const r = buildRig(id, l); for (const g of [r.stand.timber, r.wreck.timber, ...r.sails.flatMap(s => [s.yard, s.furl, s.right, s.tornRight])]) { expect(g.verts).toBeGreaterThan(0); expect(g.pos.every(Number.isFinite)).toBe(true); } return r.stand.timber.verts; };
      expect(count(2)).toBeLessThan(count(1)); expect(count(1)).toBeLessThan(count(0));
      const m = RIGS[id].masts[0]!; expect(shroudAt(m, 1, 0, 0)[1]).toBeCloseTo(m.rail); expect(Math.abs(shroudAt(m, -1, 0, 1)[0])).toBeLessThan(0.01);
    }
  });
});
describe('boarding as it is drawn', () => {
  const a = { id: 0, x: 0, z: 0, heading: 0.1, navy: 'sunbeak' as const, grip: 1, hull: 100 }, x = { id: 1, x: 8, z: 1, heading: 0, navy: 'sunbeak' as const, grip: null, hull: 100 };
  it('knows from the first throw on which side the other will lie, and keeps to it while the two swing round', () => {
    for (const from of [1, -1]) for (const stern of [false, true]) { // she lies along z; the other comes in square to her from one side and turns bow to bow or bow to stern
      const sides = new Set<number>(), ends = new Set<number>();
      for (let k = 0.02; k <= 1; k += 0.02) { const first = -from * Math.PI / 2, last = stern ? 2 * first : 0, heading = first + (last - first) * k, o = { ...a, x: x.x + from * (20 - 13 * k), z: x.z, heading }, all = [o, x]; sides.add(berth(o, x)); const both = alongside(all, o), hers = alongside(all, x); expect([both.right, hers.right]).toEqual([berth(o, x) === 1, from === 1]); expect(both.left).toBe(!both.right); for (const h of hooks(o, x, 9)) ends.add(Math.sign(h.to[0])); }
      expect(sides.size, `${from} ${stern}`).toBe(1); expect([...ends]).toEqual([from]);
    }
  });
  it('throws hooks one after the other from the side that faces her, into the rail that faces him, and hauls the ropes tight', () => {
    expect(hooks(a, x, 0.1)).toHaveLength(1); expect(hooks(a, x, 0.1)[0]!.out).toBeLessThan(1); const all = hooks(a, x, 5); expect(all).toHaveLength(6);
    for (const h of all) { expect(h.from[0]).toBeGreaterThan(0); expect(h.to[0]).toBeCloseTo(-railAt('sunbeak', h.to[2])[0]); expect(h.out).toBe(1); expect(h.sag).toBeLessThan(0.1); }
    expect(hooks(a, x, HOOKS.flies + 0.01)[0]!.sag).toBeGreaterThan(0.5); for (const h of hooks({ ...a, navy: 'span', heading: Math.PI / 2, x: -10 }, x, 5)) expect(h.to[0]).toBeLessThan(0);
    // Past her bow they still bite wood, where she is narrow, and not all in one place.
    const bow = hooks({ ...a, x: 6, z: 14 }, x, 5); for (const h of bow) { expect(h.to[2]).toBeLessThan(10.5); expect(Math.abs(h.to[0])).toBeLessThan(3.1); } expect(new Set(bow.map(h => h.to[2])).size).toBe(6); expect(railAt('sunbeak', 11)[0]).toBeLessThan(1.6);
  });
  it('draws the oars in where the other ship lies, on both ships', () => {
    expect(alongside([a, x], a)).toEqual({ right: true, left: false }); expect(alongside([a, x], x)).toEqual({ right: false, left: true }); expect(alongside([{ ...a, navy: 'span' }, x], { ...a, navy: 'span' })).toEqual({ right: false, left: false }); expect(alongside([{ ...a, grip: null }, x], x)).toEqual({ right: false, left: false });
  });
  it('keeps those who fell on the deck of a ship that moves', () => {
    const c = Math.cos(0.7), n = Math.sin(0.7), m = new Float32Array([c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, 40, 1, -9, 1]), p = within(m, 0, [44, 4, -3]), q = put(m, 0, p); [44, 4, -3].forEach((x, i) => expect(q[i]).toBeCloseTo(x, 4));
  });
  it('brings everybody back who was called back', () => {
    for (let i = 0; i < 12; i++) { expect(over(i, 30, 0.2)).toBe(0); expect(over(i, 30, 2.4)).toBeLessThanOrEqual(over(i, 30)); let last = 1; for (let l = 2.4; l > 0; l -= 0.1) { const o = over(i, 30, l); expect(o).toBeLessThanOrEqual(last + 1e-9); last = o; } }
  });
});
