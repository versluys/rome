import { describe, expect, it } from 'vitest';
import { beside } from './sea-report';

type Box = readonly [number, number, number, number];
const over = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

describe('the card of a sea battle', () => {
  const W = 844, H = 390, w = 294, h = 68, bar: Box = [8, 8, 395, 62], turn: Box = [678, 275, 836, 382];
  it('never lies on the ship, on the bars or outside a phone window', () => {
    for (let x = 60; x <= 780; x += 40) for (let y = 110; y <= 340; y += 30) {
      const ship: Box = [x - 45, y - 40, x + 45, y + 40], p = beside(ship, w, h, W, H, [bar, turn]), card: Box = [p.x, p.y, p.x + w, p.y + h];
      expect(card[0] >= 0 && card[1] >= 0 && card[2] <= W && card[3] <= H, `inside at ${x},${y}`).toBe(true);
      for (const [what, box] of [['ship', ship], ['bar', bar], ['turn', turn]] as const) expect(over(card, box), `${what} at ${x},${y}`).toBe(false);
    }
  });
  it('stays on its side while that side is free', () => {
    const a = beside([380, 160, 460, 230], w, h, W, H, []), b = beside([384, 164, 464, 234], w, h, W, H, [], a.side);
    expect(b.side).toBe(a.side);
  });
});
