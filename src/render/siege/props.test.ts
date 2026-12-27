// The ram, the sappers' roof, their heap of earth and the gate, as shapes (#373): sound, light enough for a phone, and clear of the men.
import { describe, expect, it } from 'vitest';
import { gateSolid } from '../style/siege/gate';
import { LAYERS, siegePaint } from '../style/siege/paint';
import { RAM, ramSolid } from '../style/siege/ram';
import { ROOF, roofSolid } from '../style/siege/roof';
import { MAT, type Solid } from '../style/siege/solid';
import { SPOIL, spoilSolid } from '../style/siege/spoil';
import { ENGINE, FORTH, GATE, timbers } from './props';

const CLOTH = { field: [0.1, 0.2, 0.7], trim: [0.7, 0.1, 0.1] } as const, all = timbers(30, () => 0);
const RAM_MADE = ramSolid(ENGINE, CLOTH), ROOF_MADE = roofSolid(ENGINE, CLOTH), GATE_MADE = gateSolid(all), SPOIL_MADE = spoilSolid();
/** Corners of one piece. */
const corners = (s: Solid, piece: number): [number, number, number][] => { const out: [number, number, number][] = []; for (let i = 0; i < s.pos.length / 3; i++) if (s.at[i * 4 + 3] === piece) out.push([s.pos[i * 3]!, s.pos[i * 3 + 1]!, s.pos[i * 3 + 2]!]); return out; };

describe('the shapes of a siege', () => {
  it.each([['ram', RAM_MADE, RAM.count, 30000], ['roof', ROOF_MADE, ROOF.count, 14000], ['gate', GATE_MADE, all.length, 24000], ['heap', SPOIL_MADE, SPOIL.count, 3000]] as const)('%s: whole numbers, known materials, every piece there, and light enough', (_, s, count, most) => {
    const n = s.pos.length / 3; expect(s.tris).toBeLessThan(most); expect(s.pos.every(Number.isFinite)).toBe(true); expect(s.col.every(c => Number.isFinite(c) && c >= 0)).toBe(true); expect(s.idx.every(i => i < n)).toBe(true);
    const seen = new Set<number>(); let bent = 0; for (let i = 0; i < n; i++) { seen.add(s.at[i * 4 + 3]!); expect(s.at[i * 4 + 2]).toBeLessThan(Object.keys(MAT).length); if (Math.abs(Math.hypot(s.nrm[i * 3]!, s.nrm[i * 3 + 1]!, s.nrm[i * 3 + 2]!) - 1) > 0.02) bent++; }
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i)); expect(bent / n).toBeLessThan(0.002);
  });
  it('the tip of the head is where the rules put it, and reaches the gate', () => { const tip = Math.max(...corners(RAM_MADE, RAM.trunk).map(p => p[2])); expect(Math.abs(tip - ENGINE.tip)).toBeLessThan(0.15); expect(5.5 - tip - FORTH).toBeLessThan(0.45); });
  it('neither roof touches the heads of the crew', () => {
    for (const s of [RAM_MADE, ROOF_MADE]) for (const [x, y, z] of corners(s, 0)) for (const fx of [-1.75, -0.9, 0.9, 1.75]) for (let r = 0; r < 6; r++) if (Math.hypot(x - fx, z - (r - 2.5) * 1.25) < 0.22) expect(y > 1.95 || y < 0.9, `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`).toBe(true);
  });
  it('the roof is lower than the ram, longer, and open on the side of the heap', () => {
    const box = (s: Solid): number[][] => { const c = corners(s, 0); return [0, 1, 2].map(k => [Math.min(...c.map(p => p[k]!)), Math.max(...c.map(p => p[k]!))]); }, ram = box(RAM_MADE), roof = box(ROOF_MADE);
    expect(roof[1]![1]).toBeLessThan(ram[1]![1]! - 0.3); expect(roof[2]![1]! - roof[2]![0]!).toBeGreaterThan(ram[2]![1]! - ram[2]![0]!);
    const low = corners(ROOF_MADE, 0).filter(p => p[1] > 1 && p[1] < 1.9 && Math.abs(p[2]) < 1.2); expect(low.some(p => p[0] < -2.5)).toBe(true); expect(low.some(p => p[0] > 2.3)).toBe(false);
  });
});

describe('the timbers of the gate', () => {
  it('give way from the middle outward, and where the ram strikes a hole opens long before the gate falls', () => {
    const out = all.filter(t => t.holds === 'none' && t.make === 'leaf'); expect(out.length).toBeGreaterThanOrEqual(6); for (const t of out) expect(Math.abs(t.x)).toBeLessThan(2.1);
    const first = out.filter(t => t.weak < 0.4), late = out.filter(t => t.weak > 0.6); expect(first.length).toBeGreaterThan(0); expect(Math.max(...first.map(t => Math.abs(t.x)))).toBeLessThan(Math.min(...late.map(t => Math.abs(t.x))));
  });
  it('fall in turn: the leaves, the portal over them, the front beside it, and all of it lies within four seconds', () => {
    const start = (f: (t: (typeof all)[number]) => boolean): number[] => all.filter(f).filter(t => !t.fly).map(t => t.topple), door = start(t => t.part === 'door'), portal = start(t => t.part === 'front' && Math.abs(t.x) < GATE.leaf);
    expect(Math.max(...door)).toBeLessThan(Math.min(...portal)); for (const t of all) expect(t.topple + t.takes).toBeLessThan(4);
  });
});

it('the painted materials are all there, and none of them is flat', () => {
  const S = 32, d = siegePaint(S); expect(d.length).toBe(S * S * 4 * LAYERS); expect(LAYERS).toBe(Object.keys(MAT).length);
  for (let l = 0; l < LAYERS; l++) { let lo = 255, hi = 0; for (let i = 0; i < S * S; i++) { const v = d[(l * S * S + i) * 4 + 1]!; lo = Math.min(lo, v); hi = Math.max(hi, v); } expect(hi - lo, `layer ${l}`).toBeGreaterThan(8); }
});
