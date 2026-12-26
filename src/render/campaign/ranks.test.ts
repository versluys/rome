// What the panel offers for the units he has picked: only what the engine takes (#297).
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import { Game, row, small } from '../../../tests/campaign/world';
import { armyOffers, placeOffers } from './ranks';
import { shortName } from './roster';
import { look, lookPlaces, type OwnArmy } from './seen';

const api = createCampaign(small({ hexes: row(14), seats: { basin: '0,0', valley: '9,0' } }));
const game = () => new Game(api, api.newGame({ seed: 5, faction: 'basin' }));
const mine = (g: Game): OwnArmy[] => look(api, g.s).filter((a): a is OwnArmy => a.mine);
const seat = (g: Game) => lookPlaces(api, g.s).get('capital:r-basin')!;

describe('the orders a panel offers', () => {
  it('splits, garrisons, joins and calls out, and every offer is one the engine takes', () => {
    const g = game(), a = mine(g)[0]!, ids = a.units.slice(1, 3).map(u => u.id), offers = armyOffers(api, g.s, a, ids, [], seat(g));
    expect(offers.list.map(o => o.id)).toEqual(['split', 'garrison']);
    g.do(offers.list[0]!.order);
    const [one, two] = mine(g) as [OwnArmy, OwnArmy], join = armyOffers(api, g.s, two, [], [one], seat(g));
    expect(join.list.map(o => o.label)).toEqual([`Join with ${shortName(one)}`]);
    expect(join.list[0]!.order).toEqual({ kind: 'join', army: two.id, into: one.id }); // whoever has the general keeps the name
    expect(join.no).toBeUndefined();
    expect(join.list[0]!.tip).toBe(`The two become one army under ${shortName(one)}.`);
    g.do(join.list[0]!.order);
    const back = mine(g)[0]!, put = armyOffers(api, g.s, back, ids, [], seat(g)).list.find(o => o.id === 'garrison')!;
    g.do(put.order);
    const out = placeOffers(api, g.s, 'capital:r-basin', [ids[0]!]);
    expect(out.list.map(o => o.label)).toEqual(['Send out']);
    expect(out.list[0]!.tip).toContain('next turn');
    g.do(out.list[0]!.order);
    expect(mine(g)[1]!.left).toBe(0);
    // Joined with men who were called out just now, nobody marches: he is told before.
    const tired = armyOffers(api, g.s, mine(g)[0]!, [], [mine(g)[1]!], seat(g)).list[0]!;
    expect(tired.label).toContain(', 0.0 movement'); expect(tired.tip).toContain('more tired');
  });
  it('says why an army beside this one cannot join it, instead of leaving the button out without a word', () => {
    const g = game(), a = mine(g)[0]!;
    g.do({ kind: 'split', army: a.id, units: [a.units[1]!.id] });
    g.s = { ...g.s, armies: g.s.armies.map(x => (x.id === a.id ? { ...x, units: [...x.units, ...Array.from({ length: 21 - x.units.length }, (_, i) => ({ ...x.units[1]!, id: 5000 + i }))] } : x)), nextId: 5100 };
    const [one, two] = mine(g) as [OwnArmy, OwnArmy];
    expect(armyOffers(api, g.s, two, [], [one], seat(g))).toEqual({ list: [], no: `${shortName(one)} cannot join: an army has at most 20 units, and this would be 22.` });
  });
  it('names the city as the reason when it has no room for one more elite, and not the army that would be left (#359)', () => {
    const g = game(), a = mine(g)[0]!, here = seat(g), E = 'ta_whistle', men = 30, full = /^A city has room for one elite unit, .* would have 2\.$/, army = g.s.armies.find(x => x.id === a.id)!, plain = army.units.filter(u => u.id !== army.units[0]!.id).slice(0, 2);
    const set = (units: typeof army.units): OwnArmy => { g.s = { ...g.s, nextId: 9100, garrisons: { ...g.s.garrisons, [here.id]: [{ id: 9000, t: E, name: 'Whistling Bows', men }] }, armies: g.s.armies.map(x => (x.id === a.id ? { ...x, units } : x)) }; return mine(g).find(x => x.id === a.id)!; };
    const elite = { id: 9001, t: E, name: 'Whistling Bows', men }, no = (x: OwnArmy, picked: number[]) => armyOffers(api, g.s, x, picked, [], here).no;
    expect(no(set([army.units[0]!, elite, ...plain]), [9001])).toMatch(full); // beside its general
    const led = set([elite, ...plain]);
    expect(no(led, led.units.map(u => u.id)), 'the whole army of a captain').toMatch(full); expect(no(led, [9001]), 'the button is not just missing').toMatch(full);
  });
  it('lets an army hold its ground, and go again, but asks nothing in his own city, where it holds anyway (#301)', () => {
    const g = game();
    expect(armyOffers(api, g.s, mine(g)[0]!, [], [], seat(g)).list).toEqual([]);
    g.do({ kind: 'march', army: mine(g)[0]!.id, to: '1,0' });
    const a = mine(g)[0]!, hold = armyOffers(api, g.s, a, [], []).list;
    expect(hold.map(o => [o.label, o.order, o.small])).toEqual([['Hold', { kind: 'stand', army: a.id, on: true }, true]]);
    for (const t of ['does not run from an army far bigger', 'until half of them are dead', 'A march or an attack ends it', 'so does every garrison']) expect(hold[0]!.tip).toContain(t);
    expect(hold[0]!.tip).not.toContain('called off');
    expect(armyOffers(api, g.s, { ...a, goal: '5,0' }, [], []).list[0]!.tip).toContain('The march he is on is called off.');
    g.do(hold[0]!.order);
    const on = mine(g)[0]!, back = armyOffers(api, g.s, on, [], []).list;
    expect(on.stand).toBe(true);
    expect(back.map(o => [o.label, o.order])).toEqual([['Stop holding', { kind: 'stand', army: a.id, on: false }]]);
    // Units picked: the panel speaks of them.
    expect(armyOffers(api, g.s, on, [a.units[1]!.id], []).list.map(o => o.id)).toEqual(['split']);
    g.do(back[0]!.order);
    expect(mine(g)[0]!).not.toHaveProperty('stand');
  });
  it('gives the engine\'s reason when the whole army is picked and there is no place to go into', () => {
    const g = game();
    g.do({ kind: 'march', army: mine(g)[0]!.id, to: '1,0' });
    const a = mine(g)[0]!;
    expect(armyOffers(api, g.s, a, a.units.map(u => u.id), [])).toEqual({ list: [], no: 'At least one unit has to stay in the army.' });
    expect(placeOffers(api, g.s, 'capital:r-basin', [])).toEqual({ list: [] });
  });
});
