import { describe, expect, it } from 'vitest';
import { downAmount, fallSign, FALL_S, RISE_S, thrownHeight, THROW_H } from './knockdown';

describe('knocked-down pose (#95)', () => {
  it('starts standing, is flat soon after the hit, and stands again when down reaches 0', () => {
    const total = 1.8;
    expect(downAmount(total, total)).toBe(0);
    expect(downAmount(total, total - FALL_S / 2)).toBeGreaterThan(0);
    expect(downAmount(total, total - FALL_S / 2)).toBeLessThan(1);
    expect(downAmount(total, total - FALL_S)).toBeCloseTo(1, 9);
    expect(downAmount(total, RISE_S + 0.1)).toBe(1);
    expect(downAmount(total, RISE_S / 2)).toBeGreaterThan(0);
    expect(downAmount(total, RISE_S / 2)).toBeLessThan(1);
    expect(downAmount(total, 0)).toBe(0);
  });

  it('lies flat for most of the shortest knock-down the sim gives (1.2 s)', () => {
    let flat = 0;
    for (let left = 1.2; left > 0; left -= 0.01) if (downAmount(1.2, left) > 0.9) flat += 0.01;
    expect(flat).toBeGreaterThan(0.5);
  });

  it('never draws a pose for a man who is not down', () => {
    expect(downAmount(0, 0)).toBe(0);
    expect(downAmount(2, -0.1)).toBe(0);
  });

  it('falls the way the horse threw him', () => {
    // facing north (a = 0): thrown north is forward, thrown south is back
    expect(fallSign(0, 3, 0)).toBe(1);
    expect(fallSign(0, -3, 0)).toBe(-1);
    // no kick to read: back, as from a frontal charge
    expect(fallSign(0, 0, 1)).toBe(-1);
    // facing east (a = pi/2): thrown east is forward
    expect(fallSign(3, 0, Math.PI / 2)).toBe(1);
  });
});

describe('thrown by the horse (#95)', () => {
  it('leaves the ground only during the fall', () => {
    expect(thrownHeight(0)).toBe(0);
    expect(thrownHeight(FALL_S / 2)).toBeCloseTo(THROW_H, 9);
    expect(thrownHeight(FALL_S)).toBe(0);
    expect(thrownHeight(1)).toBe(0);
  });
});
