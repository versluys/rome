import { describe, expect, it } from 'vitest';
import { AGAIN_MS, AGAIN_PX, SecondPress } from './second-press';

describe('the second press of a double on Begin battle', () => {
  const begun = (): SecondPress => { const g = new SecondPress(); g.pressed(600, 30, 1000); return g; };
  it('is known by coming soon after the first, at the same spot', () => {
    for (const gap of [0, 40, 130, 280, AGAIN_MS - 1]) expect(begun().again(603, 26, 1000 + gap), `${gap} ms`).toBe(true);
  });
  it('is not a press a moment later, or one somewhere else', () => {
    expect(begun().again(600, 30, 1000 + AGAIN_MS)).toBe(false);
    expect(begun().again(600 + AGAIN_PX + 1, 30, 1100)).toBe(false);
  });
  it('does not make him wait longer when he keeps tapping', () => {
    const g = begun(); expect(g.again(600, 30, 1200)).toBe(true); expect(g.again(600, 30, 1400)).toBe(true); expect(g.again(600, 30, 1000 + AGAIN_MS)).toBe(false);
  });
  it('means nothing before any such button was pressed', () => { expect(new SecondPress().again(0, 0, 0)).toBe(false); });
});
