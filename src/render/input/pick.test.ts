import { describe, expect, it } from 'vitest';
import type { SoldierView, UnitView } from '../sim-view';
import { pickEyeLevel } from './pick';

const flat = (): number => 0;
const unit = (id: number, mounted = false): UnitView => ({ id, T: { mounted } }) as unknown as UnitView;
const man = (u: UnitView, x: number, z: number, alive = true): SoldierView => ({ u, x, z, alive }) as unknown as SoldierView;
/** Look from eye height at the origin toward a point at height y, z metres ahead and x to the right. */
const look = (men: SoldierView[], x: number, y: number, z: number, skip: UnitView | null = null, reach = 400): number | undefined =>
  pickEyeLevel(0, 1.7, 0, x, y - 1.7, z, reach, { soldiers: men }, flat, skip)?.id;

describe('picking from eye level', () => {
  const mine = unit(1), foe = unit(2), far = unit(3);
  it('takes the man looked at, though the ground behind him is far off', () => {
    expect(look([man(foe, 0, 50)], 0, 1.4, 50)).toBe(2);
    expect(look([man(foe, 0, 50)], 0, 0.3, 50)).toBe(2);
  });
  it('looks through the unit the player stands in', () => {
    expect(look([man(mine, 0, 1.35), man(mine, 0, 2.7), man(foe, 0, 40)], 0, 1, 40, mine)).toBe(2);
    expect(look([man(mine, 0, 1.35)], 0, 1, 40, mine)).toBeUndefined();
  });
  it('takes the nearest of two, and no dead men', () => {
    expect(look([man(far, 0, 80), man(foe, 0, 40)], 0, 1.5, 40)).toBe(2);
    expect(look([man(far, 0, 80), man(foe, 0, 40, false)], 0, 1.5, 40)).toBe(3);
  });
  it('misses over their heads, beside them and behind the ground', () => {
    expect(look([man(foe, 0, 40)], 0, 6, 40)).toBeUndefined();
    expect(look([man(foe, 5, 40)], 0, 1, 40)).toBeUndefined();
    expect(look([man(foe, 0, 40)], 0, 0, 10, null, 10)).toBeUndefined();
  });
});
