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
    expect(fresh).toMatchObject({ faction: 'basin', name: 'Second Talassa army', hex: before.hex, left: 0 });
    expect(fresh.units).toEqual([before.units[3], before.units[5]]);
    expect(fresh).not.toHaveProperty('goal');
    expect(old.goal).toBe('9,0');
    expect(old.units).toHaveLength(8);
    expect(roll(g.s)).toBe(men);
    expect(g.events).toEqual([{ kind: 'ranks', hex: before.hex, army: fresh.id, text: '2 units leave the Talassa army. The Second Talassa army stands beside it.' }]);
    // The next one is the third, and a name is free again when its army is gone.
    g.do({ kind: 'split', army: id, units: ids(old, 1) });
    expect(g.s.armies.at(-1)!.name).toBe('Third Talassa army');
    g.do({ kind: 'join', army: fresh.id, into: id }).do({ kind: 'split', army: id, units: ids(old, 2) });
    expect(g.s.armies.at(-1)!.name).toBe('Second Talassa army');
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
    for (const units of [[a.units[1]!.id, a.units[1]!.id], [foe.units[1]!.id]]) expect(g.no({ kind: 'split', army: a.id, units })).toBe('Not all of those units are in the Talassa army.');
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
    expect(g.text).toBe('The Second Talassa army joins the Talassa army.');
  });

  it('keeps the goal of the army that is joined, and is refused for another hex or for itself', () => {
    const g = game(), id = g.army('basin').id;
    g.do({ kind: 'split', army: id, units: ids(g.army('basin'), 1) });
    const two = g.s.armies.at(-1)!.id;
    expect(g.no({ kind: 'join', army: id, into: id })).toBe('An army cannot join itself.');
    const kept = new Game(g.api, put(put(g.s, id, { goal: '9,0' }), two, { goal: '5,0' })).do({ kind: 'join', army: two, into: id });
    expect(byId(kept, id)!.goal).toBe('9,0');
    g.do({ kind: 'march', army: two, to: '1,0' });
    expect(g.no({ kind: 'join', army: two, into: id })).toBe('The Second Talassa army and the Talassa army are not in the same place.');
  });

  it('two units of one name are told apart in the battle, and a second general does not lead', () => {
    const g = game(), a = g.army('basin'), twin = { ...a, id: 90, name: 'Twin', units: a.units.slice(0, 3).map((u, i) => ({ ...u, id: 91 + i })) };
    g.s = { ...g.s, armies: [...g.s.armies.map(x => (x.faction === 'cascadia' ? { ...x, hex: '2,0' } : x)), twin], nextId: 120 };
    g.do({ kind: 'join', army: 90, into: a.id }).do({ kind: 'march', army: a.id, to: '2,0' });
    const side = g.api.battleArmies(g.s)![0], names = side.units.map(u => u.n);
    expect(side.captain).toBe('Talassa General');
    expect(names.slice(0, 2)).toEqual(['Talassa General', 'Talassa General (2)']);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('a garrison', () => {
  it('takes some of the units, or all of them, and then there is no army any more', () => {
    const g = game(), id = g.army('basin').id, men = roll(g.s);
    g.do({ kind: 'garrison', army: id, units: ids(g.army('basin'), 3, 8) });
    expect(g.api.places(g.s).get('capital:r-basin')!.garrison).toEqual({ detail: 'full', size: 'one or two hundred men', units: g.s.garrisons!['capital:r-basin'] });
    expect(g.s.garrisons!['capital:r-basin']).toHaveLength(2);
    expect(g.text).toBe('2 units go from the Talassa army into the garrison of Seat basin.');
    g.do({ kind: 'garrison', army: id, units: g.army('basin').units.map(u => u.id) });
    expect(byId(g, id)).toBeUndefined();
    expect(g.s.garrisons!['capital:r-basin']![0]!.name).toBe('General');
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
    expect(out).toMatchObject({ hex: '3,0', left: 0, name: 'Talassa army' });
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
    expect(g.no({ kind: 'garrison', army: id, units: ids(g.army('basin'), 1) })).toBe('The Talassa army is in no town. Only a capital or a town can take a garrison.');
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
