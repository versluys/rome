import { describe, expect, it } from 'vitest';
import { seenAt } from '../camera/high-view';
import { bestView, clearest, meet, size, stack, standards, type Rect, type Room, type Stood } from './frame';

const flat = (): number => 0, S = -Math.PI / 2;
const desk: Room = { w: 1440, h: 900, tan: Math.tan(0.425), roof: 74, bottom: 160, side: 26 }, phone: Room = { w: 844, h: 390, tan: Math.tan(0.425), roof: 63, bottom: 98, side: 12 };
/** Three armies on each side, `apart` metres between the two lines, each 260 m wide and `deep` metres deep. */
const field = (apart: number, deep: number, own = { w: 126, h: 98, up: 40 }, foe = { w: 114, h: 62, up: 40 }): Stood[] => [-1, 1].flatMap(side => [-330, 0, 330].map((x): Stood => { const z = side * (apart + deep) / 2; return { at: [x, 0, z], shape: [[x - 130, 0, z - deep / 2], [x + 130, 0, z - deep / 2], [x + 130, 0, z + deep / 2], [x - 130, 0, z + deep / 2]], ...(side < 0 ? own : foe) }; }));
const mine = { w: 108, h: 78, up: 26 }, his = { w: 104, h: 24, up: 26 };

describe('the view that shows all the armies', () => {
  const cases = [['desktop, before', desk, field(110, 160), []], ['desktop, in the fight', desk, field(0, 60), []], ['desktop, a cry', desk, field(0, 60), [{ l: 14, t: 80, r: 460, b: 206 }]], ['desktop, how they stand', desk, field(110, 160), [{ l: 1213, t: 0, r: 1440, b: 350 }]],
    ['phone, before', phone, field(110, 160, { ...mine, h: 64 }, { ...his, h: 54 }), []], ['phone, in the fight', phone, field(0, 60, mine, his), []], ['phone, a cry', phone, field(0, 60, mine, his), [{ l: 8, t: 56, r: 326, b: 168 }]]] as [string, Room, Stood[], Rect[]][];
  for (const [name, o, armies, blocks] of cases) it(`has them between the panels, every standard clear: ${name}`, () => {
    const v = bestView(armies, S, flat, o, 877, blocks);
    for (const s of standards(v, 1, armies, o)) { expect(s.t).toBeGreaterThan(o.roof - 2); for (const b of blocks) expect(meet({ l: s.l + 2, r: s.r - 2, t: s.t + 2, b: s.b - 2 }, b)).toBe(false); }
    for (const p of armies.flatMap(a => a.shape)) { const [x, y] = seenAt(v, 1, p, o); expect(Math.abs(x)).toBeLessThan(o.w / 2 + 2); expect(o.h / 2 - y).toBeLessThan(o.h - o.bottom + 20); }
  });
  it('stands in the middle of the free part of the screen, and not above it', () => {
    const armies = field(0, 60), v = bestView(armies, S, flat, desk, 877, []), high = Math.min(...standards(v, 1, armies, desk).map(s => s.t)), low = Math.max(...armies.flatMap(a => a.shape).map(p => desk.h / 2 - seenAt(v, 1, p, desk)[1]));
    expect(Math.abs((high - desk.roof) - (desk.h - desk.bottom - low))).toBeLessThan(30);
  });
  it('comes closer when they have met', () => { expect(size(bestView(field(0, 60, mine, his), S, flat, phone, 877, []))).toBeGreaterThan(size(bestView(field(110, 160, mine, his), S, flat, phone, 877, []))); });
});
describe('standards and panels', () => {
  it('stand one above the other, and never under the bar', () => {
    const s = stack([{ x: 100, y: 300, w: 100, h: 60, up: 20 }, { x: 120, y: 280, w: 100, h: 60, up: 20 }], 0); expect(s[1]!.y + 30).toBeLessThan(s[0]!.y - 30); expect(stack([{ x: 0, y: 90, w: 100, h: 60, up: 20 }], 74)[0]!.y).toBe(104);
  });
  it('put a cry where it covers least', () => {
    const l = { l: 0, t: 0, r: 100, b: 100 }, r = { l: 500, t: 0, r: 600, b: 100 }, on = (x: number, weight: number) => ({ box: { l: x, t: 50, r: x + 40, b: 80 }, weight });
    expect(clearest([l, r], [])).toBe(0); expect(clearest([l, r], [on(20, 10)])).toBe(1); expect(clearest([l, r], [on(20, 2), on(520, 10)])).toBe(0);
  });
});
