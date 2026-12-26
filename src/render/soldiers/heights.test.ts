import { describe, expect, it } from 'vitest';
import { SIM } from '../../sim';
import { gridded } from './heights';

describe('the ground on a grid (#369)', () => {
  it('is within a centimetre of the true ground on the field, and is the true ground outside it', () => {
    SIM.init(); const g = gridded(SIM.H, 320); let worst = 0;
    for (let k = 0; k < 20000; k++) { const x = -319 + (k * 7.31) % 638, z = -319 + (k * 3.77) % 638; worst = Math.max(worst, Math.abs(g(x, z) - SIM.H(x, z))); }
    expect(worst).toBeLessThan(0.01); expect(g(500, -20)).toBe(SIM.H(500, -20)); expect(g(-320, 320)).toBe(SIM.H(-320, 320));
  });
});
