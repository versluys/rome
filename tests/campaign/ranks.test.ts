// Splitting and joining armies, garrisons, calling them out: who goes where, and that nobody gains a step by it.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import type { CampaignArmy, CampaignState } from '../../src/shared/campaign';
import { Game, mainOnly, put, row, small } from './world';

const world = () => small({ hexes: row(30), seats: { cascadia: '29,0', basin: '0,0' }, more: [{ name: 'Fort', faction: 'basin', hex: '3,0' }, { name: 'Hood', faction: 'cascadia', hex: '8,0' }], towns: [{ id: 'mill', name: 'Mill', hex: '1,0', region: 'r-Fort' }, { id: 'far', name: 'Saltair', hex: '25,0', region: 'r-Hood' }] });
const game = (): Game => { const api = createCampaign(world()); return new Game(api, { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn: 2 }); };
const ids = (a: { units: readonly { id: number }[] }, ...at: number[]): number[] => at.map(i => a.units[i]!.id);
const byId = (g: Game, id: number): CampaignArmy | undefined => g.s.armies.find(a => a.id === id);
/** All the men there are, wherever they are, by unit. */
const roll = (s: CampaignState): string => [...s.armies.flatMap(a => a.units), ...Object.values(s.garrisons ?? {}).flat()].sort((a, b) => a.id - b.id).map(u => `${u.id}:${u.men}`).join();

describe('splitting', () => {
  it('puts the units beside the army as a new one, with the march the army has left and a name nobody has', () => {
    const g = game(), id = g.army('basin').id, men = roll(g.s);
    g.do({ kind: 'march', army: id, to: '9,0' });
    const before = byId(g, id)!;
    expect(before).toMatchObject({ left: 0, goal: '9,0' });
    g.do({ kind: 'split', army: id, units: ids(before, 5, 3) });
    const [old, fresh] = [byId(g, id)!, g.s.armies.at(-1)!];
    expect(fresh).toMatchObject({ faction: 'basin', name: 'army of Captain Nikandros', hex: before.hex, left: 0 });
    expect(fresh.units).toEqual([before.units[3], before.units[5]]);
    expect(fresh).not.toHaveProperty('goal');
    expect(old.goal).toBe('9,0');
    expect(old.units).toHaveLength(8);
    expect(roll(g.s)).toBe(men);
    expect(g.events).toEqual([{ kind: 'ranks', hex: before.hex, army: fresh.id, text: '2 units leave the army of General Theron. The army of Captain Nikandros stands beside it.' }]);
    // The next one is the third, and a name is free again when its army is gone.
    g.do({ kind: 'split', army: id, units: ids(old, 1) });
    expect(g.s.armies.at(-1)!.name).toBe('army of Captain Temur');
    g.do({ kind: 'join', army: fresh.id, into: id }).do({ kind: 'split', army: id, units: ids(old, 2) });
    expect(g.s.armies.at(-1)!.name).toBe('army of Captain Nikandros');
  });

  it('takes the general where he is sent, and the army he left goes on without one', () => {
    const g = game(), id = g.army('basin').id, general = g.army('basin').units[0]!;
    g.do({ kind: 'split', army: id, units: [g.army('basin').units[4]!.id, general.id] });
    expect(g.s.armies.at(-1)!.units[0]).toEqual(general);
    expect(byId(g, id)!.units.some(u => u.name === 'General')).toBe(false);
  });

  it('is refused for all the units, none, one twice, or a stranger\'s', () => {
    const g = game(), a = g.army('basin'), foe = g.army('cascadia');
    expect(g.no({ kind: 'split', army: a.id, units: a.units.map(u => u.id) })).toBe('At least one unit has to stay in the army.');
    expect(g.no({ kind: 'split', army: a.id, units: [] })).toBe('Pick at least one unit.');
    for (const units of [[a.units[1]!.id, a.units[1]!.id], [foe.units[1]!.id]]) expect(g.no({ kind: 'split', army: a.id, units })).toBe('Not all of those units are in the army of General Theron.');
    expect(g.no({ kind: 'split', army: foe.id, units: [foe.units[1]!.id] })).toBe('That army is no more.'); // he does not see it
  });
});

describe('joining', () => {
  it('makes one army of two in the same hex, as tired as the more tired one, the general first', () => {
    const g = game(), id = g.army('basin').id, general = g.army('basin').units[0]!;
    g.do({ kind: 'split', army: id, units: ids(g.army('basin'), 0, 1) });
    const lead = g.s.armies.at(-1)!.id;
    g.do({ kind: 'march', army: lead, to: '2,0' }).do({ kind: 'march', army: lead, to: '0,0' });
    expect(byId(g, lead)!.left).toBe(0);
    expect(byId(g, id)!.left).toBe(400);
    g.do({ kind: 'join', army: lead, into: id });
    expect(byId(g, lead)).toBeUndefined();
    expect(byId(g, id)).toMatchObject({ left: 0 });
    expect(byId(g, id)!.units[0]).toEqual(general);
    expect(byId(g, id)!.units).toHaveLength(10);
    expect(g.text).toBe('The army of General Theron joins the army of Captain Nikandros. General Theron leads the army now.');
    expect(byId(g, id)!.name).toBe('army of General Theron');
  });

  it('keeps the goal of the army that is joined, and is refused for another hex or for itself', () => {
    const g = game(), id = g.army('basin').id;
    g.do({ kind: 'split', army: id, units: ids(g.army('basin'), 1) });
    const two = g.s.armies.at(-1)!.id;
    expect(g.no({ kind: 'join', army: id, into: id })).toBe('An army cannot join itself.');
    const kept = new Game(g.api, put(put(g.s, id, { goal: '9,0' }), two, { goal: '5,0' })).do({ kind: 'join', army: two, into: id });
    expect(byId(kept, id)!.goal).toBe('9,0');
    g.do({ kind: 'march', army: two, to: '1,0' });
    expect(g.no({ kind: 'join', army: two, into: id })).toBe('The army of Captain Nikandros and the army of General Theron are not in the same place.');
  });

  it('two units of one name are told apart in the battle, and a second general does not lead', () => {
    const g = game(), a = g.army('basin'), twin = { ...a, id: 90, name: 'Twin', units: a.units.slice(0, 3).map((u, i) => ({ ...u, id: 91 + i })) };
    g.s = { ...g.s, armies: [...g.s.armies.map(x => (x.faction === 'cascadia' ? { ...x, hex: '2,0' } : x)), twin], nextId: 120 };
    g.do({ kind: 'join', army: 90, into: a.id }).do({ kind: 'march', army: a.id, to: '2,0' });
    const side = g.api.battleArmies(g.s)![0], names = side.units.map(u => u.n);
    expect(side.captain).toBe('General Theron');
    expect(names.slice(0, 2)).toEqual(['General Theron', 'General Theron (2)']);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('at most 20 units in an army (Eric, Dec 24)', () => {
  /** The main army with so many units, and a second one of so many in the hex `at`. */
  const two = (one: number, other: number, at = '0,0') => {
    const g = game(), a = g.army('basin'), foot = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ ...a.units[1]!, id: from + i, name: `Foot ${from + i}` }));
    const second: CampaignArmy = { id: 100, faction: 'basin', name: 'army of Captain Nikandros', hex: at, left: 400, units: foot(other, 101) };
    g.s = { ...put(g.s, a.id, { units: [a.units[0]!, ...foot(one - 1, 200)] }), nextId: 300 };
    g.s = { ...g.s, armies: [...g.s.armies, second] };
    return { g, id: a.id };
  };
  const units = (g: Game, id: number): number | undefined => byId(g, id)?.units.length;

  it('joins up to twenty, and says why not when it would be more', () => {
    const fits = two(12, 8);
    fits.g.do({ kind: 'join', army: 100, into: fits.id });
    expect(units(fits.g, fits.id)).toBe(20);
    const { g, id } = two(12, 9);
    for (const o of [{ kind: 'join', army: 100, into: id }, { kind: 'join', army: id, into: 100 }, { kind: 'gather', into: id, armies: [100] }] as const) expect(g.no(o)).toBe('An army has at most 20 units, and this would be 21.');
  });
  it('counts whoever is on the way already when armies gather', () => {
    const { g, id } = two(10, 6, '9,0');
    g.s = { ...g.s, armies: [...g.s.armies, { ...byId(g, 100)!, id: 150, name: 'army of Captain Temur', units: byId(g, 100)!.units.slice(0, 5).map((u, i) => ({ ...u, id: 151 + i })) }] };
    g.do({ kind: 'gather', into: id, armies: [100] });
    expect(byId(g, 100)).toMatchObject({ joins: id });
    expect(g.no({ kind: 'gather', into: id, armies: [150] })).toContain('this would be 21');
  });
  it('an army that comes too late for a place stands beside the other one, and he is told', () => {
    const { g, id } = two(10, 6, '6,0');
    g.do({ kind: 'gather', into: id, armies: [100] });
    g.s = put(g.s, id, { units: [...byId(g, id)!.units, ...Array.from({ length: 6 }, (_, i) => ({ ...byId(g, id)!.units[1]!, id: 250 + i }))] });
    for (let i = 0; i < 3 && byId(g, 100)!.joins !== undefined; i++) g.do({ kind: 'endTurn' });
    expect(byId(g, 100)).toMatchObject({ hex: '0,0' });
    expect(byId(g, 100)).not.toHaveProperty('joins');
    expect([units(g, id), units(g, 100)]).toEqual([16, 6]);
    expect(g.text).toContain('stands beside it. An army has at most 20 units, and this would be 22.');
  });
  it('a garrison takes any number, but no more than twenty come out as one army', () => {
    const { g, id } = two(18, 6), seat = 'capital:r-basin';
    for (const a of [id, 100]) g.do({ kind: 'garrison', army: a, units: byId(g, a)!.units.map(u => u.id) });
    const inside = g.s.garrisons![seat]!.map(u => u.id);
    expect(inside).toHaveLength(24);
    expect(g.no({ kind: 'muster', place: seat, units: inside })).toBe('An army has at most 20 units, and this would be 24.');
    g.do({ kind: 'muster', place: seat, units: inside.slice(0, 20) });
    expect(g.s.armies.at(-1)!.units).toHaveLength(20);
  });
  it('a bigger army from an older save stays whole and can be split, but takes in nobody', () => {
    const { g, id } = two(25, 1);
    g.do({ kind: 'endTurn' });
    expect(units(g, id)).toBe(25);
    expect(g.no({ kind: 'join', army: 100, into: id })).toContain('this would be 26');
    g.do({ kind: 'split', army: id, units: byId(g, id)!.units.slice(20).map(u => u.id) });
    expect(units(g, id)).toBe(20);
  });
});

describe('a garrison', () => {
  it('takes some of the units, or all of them, and then there is no army any more', () => {
    const g = game(), id = g.army('basin').id, men = roll(g.s);
    g.do({ kind: 'garrison', army: id, units: ids(g.army('basin'), 3, 8) });
    expect(g.api.places(g.s).get('capital:r-basin')!.garrison).toEqual({ detail: 'full', size: 'one or two hundred men', units: g.s.garrisons!['capital:r-basin'] });
    expect(g.s.garrisons!['capital:r-basin']).toHaveLength(2);
    expect(g.text).toBe('2 units go from the army of General Theron into the garrison of Seat basin.');
    g.do({ kind: 'garrison', army: id, units: g.army('basin').units.map(u => u.id) });
    expect(byId(g, id)).toBeUndefined();
    expect(g.s.garrisons!['capital:r-basin']![0]!.name).toBe('General Theron');
    expect(roll(g.s)).toBe(men);
    // With nobody in the field he still sees his own land and plays on.
    g.do({ kind: 'endTurn' });
  });

  it('comes out as an army that can march next turn and not before, so it is no way to rest', () => {
    const g = game(), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '3,0' }).do({ kind: 'garrison', army: id, units: g.army('basin').units.map(u => u.id) });
    const inside = g.s.garrisons!['capital:r-Fort']!;
    g.do({ kind: 'muster', place: 'capital:r-Fort', units: inside.slice(0, 6).map(u => u.id) });
    const out = g.army('basin');
    expect(out).toMatchObject({ hex: '3,0', left: 0, name: 'army of General Theron' });
    expect(out.id).toBeGreaterThan(id);
    expect(g.s.garrisons!['capital:r-Fort']).toHaveLength(4);
    expect(g.api.reach(g.s, out.id).size).toBe(1);
    g.do({ kind: 'muster', place: 'capital:r-Fort', units: inside.slice(6).map(u => u.id) });
    expect(g.s.garrisons).toEqual({});
    expect(g.do({ kind: 'endTurn' }).army('basin').left).toBe(400);
  });

  it('is only for his own places, in the army\'s own hex, and tells nothing of a town he has not found', () => {
    const g = game(), id = g.army('basin').id, unit = ids(g.army('basin'), 1);
    g.do({ kind: 'march', army: id, to: '1,0' }).do({ kind: 'garrison', army: id, units: unit });
    expect(g.api.places(g.s).get('town:mill')!.garrison!.units).toHaveLength(1);
    g.do({ kind: 'march', army: id, to: '2,0' });
    expect(g.no({ kind: 'garrison', army: id, units: ids(g.army('basin'), 1) })).toBe('The army of General Theron is in no town. Only a capital or a town can take a garrison.');
    expect(g.no({ kind: 'muster', place: 'capital:r-Hood', units: unit })).toBe('Hood is not yours.');
    for (const place of ['town:far', 'town:nowhere']) expect(g.no({ kind: 'muster', place, units: unit })).toBe('There is no such place.');
    expect(g.no({ kind: 'muster', place: 'town:mill', units: [9999] })).toBe('Not all of those units are in Mill.');
  });

  it('none of it can be ordered while a battle waits', () => {
    const g = game(), id = g.army('basin').id;
    g.do({ kind: 'garrison', army: id, units: ids(g.army('basin'), 1) });
    g.s = put(put(g.s, g.army('cascadia').id, { hex: '2,0' }), id, { hex: '0,0' });
    g.do({ kind: 'march', army: id, to: '2,0' });
    const units = ids(g.army('basin'), 1);
    for (const o of [{ kind: 'split', army: id, units }, { kind: 'join', army: id, into: id }, { kind: 'garrison', army: id, units }, { kind: 'muster', place: 'capital:r-basin', units }] as const) expect(g.no(o)).toBe('Two armies have met. Settle that battle first.');
  });
});
