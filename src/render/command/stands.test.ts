import { describe, expect, it } from 'vitest';
import { stack } from './frame';
import { placesOf } from './stands';
import { placeOf } from './struck';

describe('how his armies stand before the battle', () => {
  const home = [[-300, -290], [0, -290], [300, -290]] as const;
  it('puts the third one right behind the one it supports, and the others far enough ahead for it', () => {
    const left = placesOf('left', home, -1, 200, 25); expect(left).toEqual([{ army: 2, at: [-300, -465], order: { kind: 'support', friend: 0 } }, { army: 0, at: [-300, -265] }, { army: 1, at: [0, -265] }]);
    expect(placesOf('right', home, -1, 200, 25)[0]).toMatchObject({ army: 0, at: [300, -465] }); expect(placesOf('behind', home, -1, 200)[0]).toMatchObject({ army: 2, at: [0, -490] });
    expect(placesOf('side', home, -1, 200, 25).map(p => p.at)).toEqual(home);
  });
});
describe('where a blow is drawn', () => {
  it('is between the nearest two units, and goes in toward the middle of the army', () => {
    const p = placeOf([[0, 0], [30, 0], [60, 0]], [[-20, 0], [-60, 10]], [30, 0])!; expect(p.at).toEqual([-10, 0]); expect(p.dir).toBeCloseTo(Math.PI / 2);
    expect(placeOf([[5, 5]], [], [5, 5])!.at).toEqual([5, 5]); expect(placeOf([], [[0, 0]], [0, 0])).toBeNull();
  });
});
describe('standards that would lie over each other', () => {
  it('stand one above the other, and beside each other where the bar at the top leaves no room', () => {
    const one = { x: 100, y: 120, w: 80, h: 40, up: 16 }, [a, b] = stack([one, { ...one, x: 110, y: 110 }], 60); if (!a || !b) throw new Error('two');
    expect(b.y).toBeGreaterThanOrEqual(80); expect(Math.abs(a.x - b.x) >= 80 || Math.abs(a.y - b.y) >= 40).toBe(true); expect(stack([one, { ...one, y: 300 }], 0).map(s => s.x)).toEqual([100, 100]);
  });
});
