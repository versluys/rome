import { describe, expect, it } from 'vitest';
import { highView, seenAt, type Picture } from './high-view';

const flat = (): number => 0;
const desk: Picture = { w: 1440, h: 900, tan: Math.tan(0.425), top: 150, bottom: 140, side: 40 }, phone: Picture = { w: 844, h: 390, tan: Math.tan(0.425), top: 100, bottom: 84, side: 20 };
const armies = [-460, 0, 460].flatMap(x => [-250, -90, 90, 250].flatMap(z => [[x - 170, 0, z], [x + 170, 0, z]] as [number, number, number][]));

describe('the view from high up', () => {
  for (const [name, o] of [['desktop', desk], ['phone', phone]] as const) for (const alpha of [-Math.PI / 2, Math.PI / 2, 0.4]) it(`shows every army between the panels, ${name}, looking along ${alpha.toFixed(1)}`, () => {
    const v = highView(armies, alpha, 1, flat, o, 2000), at = armies.map(p => seenAt(v, 1, p, o));
    for (const [x, y] of at) { expect(Math.abs(x)).toBeLessThan(o.w / 2 - o.side + 3); expect(y).toBeLessThan(o.h / 2 - o.top + 3); expect(y).toBeGreaterThan(-o.h / 2 + o.bottom - 3); }
    // and no farther off than it takes
    expect(Math.max(...at.map(p => Math.abs(p[0]) / (o.w / 2 - o.side)), (Math.max(...at.map(p => p[1])) - Math.min(...at.map(p => p[1]))) / (o.h - o.top - o.bottom))).toBeGreaterThan(0.95);
  });
  it('goes no farther than it may', () => { expect(highView(armies, -Math.PI / 2, 1, flat, phone, 300).radius).toBe(300); });
});
