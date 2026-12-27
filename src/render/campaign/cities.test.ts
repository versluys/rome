// Which cities the map draws anew (#352): only what the engine tells this player, and nothing at all on the first turn.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign/index';
import type { CampaignEvent, CampaignState, PlaceId } from '../../shared/campaign';
import type { SettlementSize } from '../../shared/hexmap';
import { realWorld } from '../../../tests/campaign/world';
import { citiesOf, cityTold, cooled, firstOf, shownOf, sizeWords } from './cities';

const api = createCampaign(realWorld()), begin = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), sizes = new Map([...api.places(begin).values()].map(p => [p.id, p.size!] as const)), first = firstOf(api, sizes);
const own = [...api.places(begin).values()].filter(p => p.faction === 'valley' && p.kind === 'capital').sort((a, b) => a.size! - b.size!), other = [...api.places(begin).values()].find(p => p.faction === 'basin' && p.kind === 'capital')!;
/** A state with this in its house keeping. */
const having = (more: object): CampaignState => ({ ...begin, economy: { ...begin.economy!, ...more } }) as CampaignState;
const of = (s: CampaignState, id: PlaceId, all = false) => citiesOf(api, s, first, all).find(c => c.id === id);
const A = own[0]!.id, big = own.at(-1)!.id;

describe('the cities the map draws anew', () => {
  it('are only those with a wall of stone when nothing has grown', () => {
    const walled = [...api.places(begin).values()].filter(p => p.walled);
    expect(citiesOf(api, begin, first)).toEqual(expect.arrayContaining(walled.map(p => ({ id: p.id, size: p.size, walled: true }))));
    expect(citiesOf(api, begin, first)).toHaveLength(walled.length);
  });
  it('are those that have grown, his own and those of others, and of others nothing more', () => {
    const up = Math.min(5, sizes.get(A)! + 1) as SettlementSize, s = having({ sizes: { [A]: up, [other.id]: 5 }, built: { [other.id]: { market: 2 } }, works: { [other.id]: { building: 'granary', level: 1, ready: 9 } } });
    expect(of(s, A)).toEqual({ id: A, size: up }); expect(of(s, other.id)).toEqual(sizes.get(other.id) === 5 ? undefined : { id: other.id, size: 5 });
  });
  it('are those with a wall of stone, whoever holds them, and with nothing more told of others (#202)', () => {
    const s = having({ built: { [A]: { wall: 1 }, [other.id]: { wall: 1, forge: 2 } } });
    expect(of(s, A)).toEqual({ id: A, size: sizes.get(A), walled: true });
    expect(of(s, other.id)).toEqual({ id: other.id, size: sizes.get(other.id), walled: true });
  });
  it('show what is going up and what is growing in his own', () => {
    const s = having({ works: { [big]: { building: 'market', level: 1, ready: begin.turn + 2 } }, growing: { [A]: { size: sizes.get(A)! + 1, ready: begin.turn + 3 } } });
    expect(of(s, big)?.work).toEqual({ building: 'market', level: 1, turns: 2 }); expect(of(s, A)?.grows).toEqual({ size: sizes.get(A)! + 1, turns: 3 });
  });
  it('light the smiths that work in his own, and no others (#359)', () => {
    const e = begin.economy!, stores = { ...e.stores, [big]: { copper: 30, tin: 20, iron: 40, bronze: 30 } }, built = { [big]: { foundry: 2, forge: 2 } };
    expect(of(having({ built, stores }), big)).toMatchObject({ stands: { foundry: 2, forge: 2 }, lit: ['foundry', 'forge'] });
    expect(of(having({ built, stores: {} }), big)?.stands).toEqual({ foundry: 2, forge: 2 }); expect(of(having({ built, stores: {} }), big)?.lit ?? []).not.toContain('foundry');
    expect(of(having({ built: { [other.id]: { foundry: 2 } }, stores: { ...e.stores, [other.id]: { copper: 30, tin: 20 } } }), other.id)).toBeUndefined();
    // One that has stood there since the first turn is not drawn, so nothing of it glows.
    if (first.stands(big).foundry) expect(of(having({ built: { [big]: { ...first.stands(big), market: 1 } }, stores }), big)?.lit).toBeUndefined();
  });
  it('show what was built since the campaign began, and what they began with only when asked', () => {
    const begins = first.stands(big), s = having({ built: { [big]: { ...begins, market: 1 } } });
    expect(Object.keys(begins).length).toBeGreaterThan(0); expect(of(s, big)?.stands).toEqual({ market: 1 }); expect(of(s, big, true)?.stands).toEqual({ ...begins, market: 1 });
    expect(shownOf({ barracks: 2 }, { barracks: 1 }, false, false)).toEqual({ barracks: 2 }); expect(shownOf({ barracks: 1 }, { barracks: 1 }, true, false)).toEqual({ barracks: 1 }); expect(shownOf({ barracks: 1 }, { barracks: 1, range: 1 }, false, false)).toEqual({ barracks: 1 });
  });
});

describe('the line on the card of a place', () => {
  it('says its size, and of his own what goes up, what it grows to and that it could', () => {
    const say = (more: object, id = A) => sizeWords(api, having(more), id), n = sizes.get(A)!, rich = Object.fromEntries(Object.keys(begin.regions).map(r => [r, 9])), men = Object.fromEntries(Object.keys(begin.regions).map(r => [r, 900])), treasury = { ...begin.economy!.treasury, valley: { coin: 90000, grain: 9000 } };
    expect(say({ growing: { [A]: { size: n + 1, ready: begin.turn + 1 } } })?.text).toBe(`${n}, grows to ${n + 1} in 1 turn`);
    expect(say({ works: { [A]: { building: 'market', level: 1, ready: begin.turn + 2 } } })?.text).toBe(`${n}, market in 2 turns`);
    expect(say({ works: { [A]: { building: 'market', level: 2, ready: begin.turn + 2 } } })?.text).toBe(`${n}, larger market in 2 turns`);
    expect(say({ good: rich, men, treasury })).toMatchObject({ text: `${n}, can grow to ${n + 1}`, ready: true });
    expect(say({})?.text).toBe(String(n)); expect(say({})?.tip).toContain(`To grow to ${n + 1}`); expect(say({})?.ready).toBeUndefined();
  });
  it('of a city of another says the size and no more', () => {
    expect(sizeWords(api, having({ works: { [other.id]: { building: 'market', level: 1, ready: 9 } }, growing: { [other.id]: { size: 5, ready: 9 } } }), other.id)).toEqual({ text: String(sizes.get(other.id)) });
  });
});

describe('the news of a city', () => {
  it('of a capital that is sacked lets the towns burn that lost buildings with it, and no others', () => {
    const list = [...api.places(begin).values()], cap = list.find(p => p.kind === 'capital' && list.filter(q => q.kind === 'town' && q.region === p.region).length > 1)!, [a, b] = list.filter(q => q.kind === 'town' && q.region === cap.region);
    const e: CampaignEvent = { kind: 'works', works: 'lost', place: cap.id, hex: cap.hex, also: [a!.id], text: '' }, size = (id: PlaceId) => sizes.get(id);
    const shown = cityTold([{ id: a!.id, size: 2, stands: { market: 1, range: 1 } }, { id: b!.id, size: 2, stands: { market: 1 } }], [], e, size);
    expect(shown.find(c => c.id === a!.id)?.burnt).toEqual(['range', 'market']); expect(shown.find(c => c.id === cap.id)?.burnt).toEqual([]); expect(shown.find(c => c.id === b!.id)?.burnt).toBeUndefined();
  });
  const told = (place: PlaceId, works: 'stands' | 'lost' | 'grown'): CampaignEvent => ({ kind: 'works', works, place, text: '' }) as unknown as CampaignEvent, size = (id: PlaceId) => sizes.get(id);
  it('changes only the city it is about', () => {
    const after = [{ id: A, size: 5 as const }, { id: big, size: 5 as const, stands: { market: 1 as const } }];
    expect(cityTold([], after, told(big, 'stands'), size)).toEqual([after[1]]); expect(cityTold([], after, { kind: 'turn', text: '' } as unknown as CampaignEvent, size)).toEqual([]);
  });
  it('of a sack lets burn what he knew there, or some houses, until the next order', () => {
    const was = [{ id: big, size: 5 as const, stands: { market: 1 as const, range: 1 as const } }];
    const now = cityTold(was, [{ id: big, size: 5, stands: { range: 1 } }], told(big, 'lost'), size); expect(now).toEqual([{ id: big, size: 5, stands: { range: 1 }, burnt: ['market'] }]);
    expect(cooled(now)).toEqual([{ id: big, size: 5, stands: { range: 1 } }]); expect(cityTold([], [], told(other.id, 'lost'), size)).toEqual([{ id: other.id, size: sizes.get(other.id), burnt: [] }]);
  });
});
