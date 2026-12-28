import { expect, it } from 'vitest';
import { TIERS } from '../style/ships/hulls';
import { broken, oarPose, type Stroke } from './oars';

const LEVEL = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), t = TIERS.span_galley[0]!;
/** Where the tip of an oar is. */
const tip = (k: Partial<Stroke>, e: 1 | -1 = 1, hull = LEVEL): [number, number, number] => { const m = oarPose(hull, 0, e, t.x(0), t.y, 0, t.long, { pull: 0, phase: 0, inward: 0, limp: 0, ...k }, new Float32Array(16)); return [0, 1, 2].map(j => m[j]! * t.long + m[12 + j]!) as [number, number, number]; };
it('dips its blade into the water on the pull and lifts it on the way back', () => {
  for (const e of [1, -1] as const) {
    expect(tip({ pull: 1, phase: Math.PI / 2 }, e)[1]).toBeLessThan(-0.1); expect(tip({ pull: 1, phase: Math.PI * 1.5 }, e)[1]).toBeGreaterThan(0.4); expect(tip({}, e)[1]).toBeGreaterThan(0); expect(Math.sign(tip({}, e)[0])).toBe(e);
    // In the water it goes from the bow to the stern, and the other way when she backs.
    expect(tip({ pull: 1, phase: 0.3 }, e)[2]).toBeGreaterThan(tip({ pull: 1, phase: 2.8 }, e)[2]); expect(tip({ pull: -1, phase: Math.PI * 1.5 }, e)[1]).toBeLessThan(-0.1);
  }
});
it('is drawn in where another ship lies', () => { expect(Math.abs(tip({ inward: 1 })[0])).toBeLessThan(Math.abs(tip({})[0]) - t.long * 0.4); });
it('keeps the blade by the water when the ship leans over', () => {
  for (const a of [0.12, -0.12]) { const h = new Float32Array(LEVEL); h[0] = Math.cos(a); h[1] = Math.sin(a); h[4] = -Math.sin(a); h[5] = Math.cos(a); for (const e of [1, -1] as const) expect(Math.abs(tip({}, e, h)[1] - 0.22), `${a} ${e}`).toBeLessThan(0.25); }
});
it('shows about as many whole oars as the ship has left', () => {
  for (const share of [0, 0.25, 0.5, 0.75, 1]) { const whole = Array.from({ length: 16 }, (_, i) => broken(i, share)).filter(b => b === 0).length; expect(whole / 16).toBeCloseTo(share, 1); }
});
