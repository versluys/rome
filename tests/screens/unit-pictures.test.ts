// The painted soldiers in a city.
import { describe, expect, it } from 'vitest';
import { TYPES } from '../../src/data/units';
import { PAINTED, unitPicture } from '../../src/screens/unit-pictures';
import { FACTIONS } from '../../src/shared/campaign';

describe('the paintings of the units', () => {
  it('are each for a unit there is, so a file with a wrong name does not go unseen', () => {
    expect(PAINTED.length).toBeGreaterThan(0);
    const known = new Set<string>([...Object.keys(TYPES), ...FACTIONS.flatMap(f => ['archer', 'skirm'].map(t => `${f}-${t}`))]);
    for (const name of PAINTED) expect(known.has(name), name).toBe(true);
  });
  it('show each people its own archers, and an heir those of Aquilar', () => {
    expect(unitPicture('archer', 'valley')).toBeTruthy();
    expect(unitPicture('archer', 'valley')).not.toBe(unitPicture('archer', 'basin'));
    expect(unitPicture('archer', 'tavian')).toBe(unitPicture('archer', 'valley'));
    expect(unitPicture('captain', 'valley')).toBeUndefined();
  });
});
