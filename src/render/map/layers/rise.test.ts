// How a city changes before his eyes (#352): what stays stands still, what goes is gone at the end, and what comes is whole by then.
import { describe, expect, it } from 'vitest';
import { cityLayout, keyOf } from '../settlements/grown';
import { layout, type Place, type Site } from '../settlements/layout';
import { rise } from './rise';

const site: Site = { groundY: () => 0, dry: () => true, road: x => Math.abs(x) }, p: Place = { id: 'capital:x', x: 0, z: 0, size: 4, style: 'valley' };
const small = layout(p, site).items, works = cityLayout({ ...p, city: { grows: { size: 5, turns: 1 } } }, site).items, big = cityLayout({ ...p, size: 5, born: 4 }, site).items;

describe('the rise of a city', () => {
  it('leaves alone what stays, and ends with exactly the new picture', () => {
    for (const [a, b] of [[small, works], [works, big], [small, big], [big, small]] as const) {
      const r = rise(a, b, p, 'valley'), had = new Set(a.map(keyOf)), whole = r.risers.filter(x => x.height(r.end) > 0.999 && Math.abs(x.width(r.end) - 1) < 1e-6).map(x => keyOf(x.item));
      expect(r.kept.every(i => had.has(keyOf(i)))).toBe(true);
      expect([...r.kept.map(keyOf), ...whole].sort()).toEqual(b.map(keyOf).sort());
      expect(r.risers.filter(x => { const h = x.height(r.end); return h > 0.001 && h < 0.999; })).toEqual([]);
    }
  });
  it('begins with exactly the old picture', () => { const r = rise(works, big, p, 'valley'), there = r.risers.filter(x => x.height(0) > 0.999).map(x => keyOf(x.item)); expect([...r.kept.map(keyOf), ...there].sort()).toEqual(works.map(keyOf).sort()); });
  it('takes a few seconds, and goes by scaffolds and not by a jump', () => {
    const r = rise(small, big, p, 'valley'); expect(r.end).toBeGreaterThan(2); expect(r.end).toBeLessThan(8);
    expect(r.risers.some(x => x.item.part === 'scaffold')).toBe(true); expect(r.risers.some(x => x.item.part === 'bones')).toBe(true);
    for (const x of r.risers) for (let t = 0; t < r.end; t += 1 / 60) expect(Math.abs(x.height(t + 1 / 60) - x.height(t))).toBeLessThan(0.25);
  });
  it('is over at once when nothing has changed', () => { const r = rise(small, small, p, 'valley'); expect(r.end).toBe(0); expect(r.risers).toEqual([]); expect(r.kept).toHaveLength(small.length); });
});
