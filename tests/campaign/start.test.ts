// A new campaign: who holds what, the armies, the heir, and the hash.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { GENERALS } from '../../src/data/officers';
import { START_LIST } from '../../src/campaign/rules';
import { FACTION_LISTS, TYPES } from '../../src/data/units';
import { FACTIONS, FACTION_NAMES, peopleOf } from '../../src/shared/campaign';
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

  it('puts the main army of each faction at its seat, general first, at full strength, each under a general of its own faction', () => {
    const main = mainOnly(s).armies;
    expect(main.map(a => [a.id, a.faction])).toEqual(FACTIONS.map((f, i) => [i + 1, f]));
    for (const a of main) {
      const list = START_LIST[peopleOf(a.faction)].units;
      expect(a.hex).toBe(world.regions.regions.find(r => r.seat && r.faction === a.faction)!.hex);
      // The others march when the turn ends, and have nothing left in the player's own turn.
      expect(a.left).toBe(a.faction === 'valley' ? world.movement.rules.allowance * 100 : 0);
      expect(a.name).toBe(`${a.faction === 'valley' ? '' : `${FACTION_NAMES[a.faction]} `}army of ${a.units[0]!.name}`);
      expect(a.units.map(u => u.t).sort()).toEqual(list.map(u => u.t).sort());
      expect(TYPES[a.units[0]!.t as keyof typeof TYPES].cls).toBe('cap');
      expect(a.units[0]!.name).toBe(`General ${a.faction === 'valley' ? 'Livara' : GENERALS[peopleOf(a.faction)][0]!}`); // the heir in person (#427)
      for (const u of a.units) expect(u.men).toBe(TYPES[u.t as keyof typeof TYPES].men);
    }
    expect(JSON.stringify(s)).not.toMatch(/Cassian|Brannoc/);
    expect(armyOf(s, 'valley').units.some(u => u.t === 'heavy')).toBe(true);
    expect(armyOf(s, 'cascadia').units.some(u => u.t === 'hc_torc')).toBe(true);
  });

  it('puts a second, smaller army at the border, one a main army would have to fight', () => {
    const second = s.armies.filter(a => a.name.includes('Captain')), at = (hex: string) => world.regions.regions.find(r => r.hex === hex)!;
    expect(second.map(a => a.faction)).toEqual([...FACTIONS]);
    for (const a of second) {
      const r = at(a.hex), abroad = r.neighbours.filter(n => world.regions.regions.find(x => x.id === n)!.faction !== a.faction).length, main = armyOf(s, peopleOf(a.faction));
      expect([r.faction, r.seat]).toEqual([a.faction, undefined]);
      for (const x of world.regions.regions) if (x.faction === a.faction && !x.seat) expect(x.neighbours.filter(n => world.regions.regions.find(y => y.id === n)!.faction !== a.faction).length).toBeLessThanOrEqual(abroad);
      expect(a.units.some(u => TYPES[u.t as keyof typeof TYPES].cls === 'cap')).toBe(false);
      expect(count(a) * 3).toBeGreaterThan(count(main));
      expect(count(a) * 1.5).toBeLessThan(count(main));
      expect(a.name).toBe(`${a.faction === 'valley' ? '' : `${FACTION_NAMES[a.faction]} `}army of ${api.leader(a)}`);
    }
  });

  it('has no scouting party any more (Eric, Dec 24)', () => {
    for (const faction of FACTIONS) expect(api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }).armies.filter(a => /scouting party$/.test(a.name))).toEqual([]);
  });

  it('puts a small garrison of foot and archers in every capital by its size, and nobody in the towns', () => {
    const size = world.settlements.capitals;
    expect(Object.keys(s.garrisons!).sort()).toEqual(world.regions.regions.map(r => `capital:${r.id}`).sort());
    for (const r of world.regions.regions) {
      const units = s.garrisons![`capital:${r.id}`]!, cls = units.map(u => TYPES[u.t as keyof typeof TYPES].cls);
      expect(cls).toEqual((['inf', 'archer', 'inf', 'archer'] as const).slice(0, size[r.id]! - 2 + (r.seat ? 1 : 0)));
      for (const u of units) { expect(u.men).toBe(TYPES[u.t as keyof typeof TYPES].men); expect(START_LIST[r.faction].units.some(x => x.t === u.t)).toBe(true); expect(u.name.startsWith(r.name)).toBe(true); }
    }
    const men = Object.values(s.garrisons!).map(us => us.reduce((n, u) => n + u.men, 0));
    console.log(`${men.length} garrisons, ${men.reduce((a, b) => a + b, 0)} men, ${men.filter(n => n < 100).length} of them under 100`);
  });

  it('gives Almadena and Tallas their own armies', () => {
    expect(armyOf(s, 'southland').units.map(u => u.t)).toEqual(FACTION_LISTS.southland.units.map(u => u.t));
    expect(armyOf(s, 'basin').units.map(u => u.t)).toEqual(FACTION_LISTS.basin.units.map(u => u.t));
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
