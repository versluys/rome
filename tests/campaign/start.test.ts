// A new campaign: who holds what, the armies, the heir, and the hash.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { START_LIST } from '../../src/campaign/rules';
import { ARMIES, TYPES } from '../../src/data/units';
import { FACTIONS, FACTION_NAMES } from '../../src/shared/campaign';
import { armyOf, check, count, mainOnly, realWorld, reload } from './world';

const world = realWorld(), api = createCampaign(world), s = api.newGame({ seed: 5, faction: 'valley', heir: 'livara' });

describe('a new campaign on the real map', () => {
  it('gives every region and town to the faction the data names', () => {
    check(s);
    expect(Object.keys(s.regions)).toHaveLength(world.regions.regions.length);
    for (const r of world.regions.regions) expect(s.regions[r.id]).toBe(r.faction);
    expect(Object.keys(s.towns)).toHaveLength(world.settlements.towns.length);
    for (const t of world.settlements.towns) expect(s.towns[t.id]).toBe(s.regions[t.region]);
  });

  it('puts one rested army at each capital, general first, at full strength, with no invented names', () => {
    const main = mainOnly(s).armies;
    expect(main.map(a => [a.id, a.faction])).toEqual(FACTIONS.map((f, i) => [i + 1, f]));
    for (const a of main) {
      const list = ARMIES[START_LIST[a.faction].list].units;
      expect(a.hex).toBe(world.regions.regions.find(r => r.seat && r.faction === a.faction)!.hex);
      expect(a.left).toBe(world.movement.rules.allowance * 100);
      expect(a.name).toBe(`${FACTION_NAMES[a.faction]} army`);
      expect(a.units.map(u => u.t).sort()).toEqual(list.map(u => u.t).sort());
      expect(TYPES[a.units[0]!.t as keyof typeof TYPES].cls).toBe('cap');
      expect(a.units[0]!.name).toBe('General');
      for (const u of a.units) expect(u.men).toBe(TYPES[u.t as keyof typeof TYPES].men);
    }
    expect(JSON.stringify(s)).not.toMatch(/Cassian|Brannoc/);
    expect(armyOf(s, 'valley').units.some(u => u.t === 'heavy')).toBe(true);
    expect(armyOf(s, 'cascadia').units.some(u => u.t === 'hc_torc')).toBe(true);
  });

  it('needs an heir for Aquilar and refuses one for the others', () => {
    expect(s.heir).toBe('livara');
    expect(() => api.newGame({ seed: 5, faction: 'valley' })).toThrow('Aquilar needs an heir: Tavian, Livara, Cassor.');
    expect(() => api.newGame({ seed: 5, faction: 'basin', heir: 'tavian' })).toThrow('Only Aquilar picks an heir.');
    expect('heir' in api.newGame({ seed: 5, faction: 'basin' })).toBe(false);
    expect(() => api.newGame({ seed: 0.5, faction: 'basin' })).toThrow(/whole number/);
  });

  it('sums itself up without giving anything away', () => {
    expect(api.summary(s)).toEqual({ faction: 'valley', heir: 'livara', turn: 1, regions: world.regions.regions.filter(r => r.faction === 'valley').length, won: 0, lost: 0 });
    expect(api.summary(api.newGame({ seed: 5, faction: 'cascadia' }))).not.toHaveProperty('heir');
  });
});

describe('the hash', () => {
  /** The same value with every object's keys written backwards, as another program might store them. */
  const backwards = (v: unknown): unknown => (Array.isArray(v) ? v.map(backwards) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, backwards(x)])) : v);
  it('does not depend on the order of keys, and sees every change', () => {
    const h = api.hash(s);
    expect(h).toMatch(/^[0-9a-f]{16}$/);
    expect(api.hash(reload(s))).toBe(h);
    expect(api.hash(backwards(s) as typeof s)).toBe(h);
    expect(api.hash({ ...s, battle: undefined } as unknown as typeof s)).toBe(h);
    expect(api.hash({ ...s, rng: s.rng + 1 })).not.toBe(h);
    expect(api.hash({ ...s, armies: [...s.armies].reverse() })).not.toBe(h);
    expect(count(s.armies[0]!)).toBeGreaterThan(0);
  });
});
