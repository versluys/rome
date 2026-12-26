// Which cities the map draws anew (#352): only what the engine tells this player, and nothing at all on the first turn.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign/index';
import type { CampaignEvent, CampaignState, PlaceId } from '../../shared/campaign';
import type { SettlementSize } from '../../shared/hexmap';
import { realWorld } from '../../../tests/campaign/world';
import { citiesOf, cityTold, cooled, firstOf, shownOf } from './cities';

const api = createCampaign(realWorld()), begin = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), sizes = new Map([...api.places(begin).values()].map(p => [p.id, p.size!] as const)), first = firstOf(api, sizes);
const own = [...api.places(begin).values()].filter(p => p.faction === 'valley' && p.kind === 'capital').sort((a, b) => a.size! - b.size!), other = [...api.places(begin).values()].find(p => p.faction === 'basin' && p.kind === 'capital')!;
/** A state with this in its house keeping. */
const having = (more: object): CampaignState => ({ ...begin, economy: { ...begin.economy!, ...more } }) as CampaignState;
const of = (s: CampaignState, id: PlaceId, all = false) => citiesOf(api, s, first, all).find(c => c.id === id);
const A = own[0]!.id, big = own.at(-1)!.id;

describe('the cities the map draws anew', () => {
  it('are none when nothing has grown', () => { expect(citiesOf(api, begin, first)).toEqual([]); });
  it('are those that have grown, his own and those of others, and of others nothing more', () => {
    const up = Math.min(5, sizes.get(A)! + 1) as SettlementSize, s = having({ sizes: { [A]: up, [other.id]: 5 }, built: { [other.id]: { market: 2 } }, works: { [other.id]: { building: 'granary', level: 1, ready: 9 } } });
    expect(of(s, A)).toEqual({ id: A, size: up }); expect(of(s, other.id)).toEqual(sizes.get(other.id) === 5 ? undefined : { id: other.id, size: 5 });
  });
  it('show what is going up and what is growing in his own', () => {
    const s = having({ works: { [big]: { building: 'market', level: 1, ready: begin.turn + 2 } }, growing: { [A]: { size: sizes.get(A)! + 1, ready: begin.turn + 3 } } });
    expect(of(s, big)?.work).toEqual({ building: 'market', level: 1, turns: 2 }); expect(of(s, A)?.grows).toEqual({ size: sizes.get(A)! + 1, turns: 3 });
  });
  it('show what was built since the campaign began, and what they began with only when asked', () => {
    const begins = first.stands(big), s = having({ built: { [big]: { ...begins, market: 1 } } });
    expect(Object.keys(begins).length).toBeGreaterThan(0); expect(of(s, big)?.stands).toEqual({ market: 1 }); expect(of(s, big, true)?.stands).toEqual({ ...begins, market: 1 });
    expect(shownOf({ barracks: 2 }, { barracks: 1 }, false, false)).toEqual({ barracks: 2 }); expect(shownOf({ barracks: 1 }, { barracks: 1 }, true, false)).toEqual({ barracks: 1 }); expect(shownOf({ barracks: 1 }, { barracks: 1, range: 1 }, false, false)).toEqual({ barracks: 1 });
  });
});

describe('the news of a city', () => {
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
