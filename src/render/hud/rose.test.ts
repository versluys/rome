import { describe, expect, it } from 'vitest';
import { placing, toField } from '../land/shape';
import { compassWord, northOn, pointAt } from './rose';

describe('the compass on the map of a battle (Eric, Dec 25)', () => {
  it('points to where north is on the ground the battle is cut from', () => {
    for (const facing of [0, 45, 90, 150, 170, 270, 330, 335]) {
      const p = placing({ x: 120, y: -80, sizeM: 1500, facing }, 320), [mx, my] = pointAt(facing, 0, 100);
      // The map has x to the right and z up. A hundred metres that way in the battle lead straight north in the field.
      const [e0, n0] = toField(p, 0, 0), [e1, n1] = toField(p, mx, -my);
      expect(e1 - e0).toBeCloseTo(0, 6); expect(n1 - n0).toBeGreaterThan(200);
      const [ex, ey] = pointAt(facing, 90, 100), [e2, n2] = toField(p, ex, -ey); expect(n2 - n0).toBeCloseTo(0, 6); expect(e2 - e0).toBeGreaterThan(200);
    }
  });
  it('says it in words', () => {
    expect([0, 22, 23, 330, 337, 338, 360, 510, -90].map(compassWord)).toEqual(['north', 'north', 'north-east', 'north-west', 'north-west', 'north', 'north', 'south-east', 'west']);
    expect(northOn(0)).toBe('at the top'); expect(northOn(330)).toBe('at the upper right'); expect(northOn(90)).toBe('at the left');
  });
});
