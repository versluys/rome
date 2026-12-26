// The list of all the player has under arms (#341).
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import type { CampaignFleet, CampaignState, ForceView } from '../../src/shared/campaign';
import { Game, realWorld } from './world';

const api = createCampaign(realWorld());
const start = (): Game => new Game(api, api.newGame({ seed: 1, faction: 'southland' }));
const all = (s: CampaignState): readonly ForceView[] => api.forces!(s);
const of = (s: CampaignState, kind: ForceView['kind']): ForceView[] => all(s).filter(f => f.kind === kind);
const ids = (fs: readonly ForceView[]): number[] => fs.flatMap(f => f.units.map(u => u.id)).sort((a, b) => a - b);

describe('the list of forces', () => {
  it('has every man of his once, and nobody else\'s', () => {
    const { s } = start(), own = [...s.armies.filter(a => a.faction === 'southland').flatMap(a => a.units), ...[...api.places(s).values()].filter(p => p.faction === 'southland').flatMap(p => p.garrison?.units ?? [])];
    expect(ids(all(s))).toEqual(own.map(u => u.id).sort((a, b) => a - b));
    expect(of(s, 'army').map(f => f.id)).toEqual(expect.arrayContaining(s.armies.filter(a => a.faction === 'southland').map(a => a.id)));
  });
  it('has every place of his, also with nobody inside, those with men first', () => {
    const { s } = start(), inside = of(s, 'garrison'), men = inside.map(f => f.units.reduce((n, u) => n + u.men, 0));
    expect(inside.map(f => f.place).sort()).toEqual([...api.places(s).values()].filter(p => p.faction === 'southland').map(p => p.id).sort());
    expect(men.at(-1)).toBe(0); expect(inside.every((f, i) => i === 0 || f.generals.length < inside[i - 1]!.generals.length || men[i]! <= men[i - 1]!)).toBe(true);
  });
  it('names a general in an army and in a city', () => {
    const g = start(), a = g.s.armies.find(x => x.faction === 'southland' && of(g.s, 'army').some(f => f.id === x.id && f.generals.length))!, lead = a.units[0]!.name;
    expect(of(g.s, 'army')[0]).toMatchObject({ name: lead, generals: [lead], left: 100 });
    const home = of(g.s, 'garrison').find(f => f.place!.startsWith('capital:'))!;
    g.s = { ...g.s, armies: g.s.armies.map(x => (x.id === a.id ? { ...x, hex: home.hex } : x)) };
    g.do({ kind: 'garrison', army: a.id, units: a.units.map(u => u.id) });
    expect(of(g.s, 'garrison').find(f => f.place === home.place)).toMatchObject({ generals: [lead] });
    expect(of(g.s, 'army').some(f => f.id === a.id)).toBe(false);
  });
  it('says where an army is, where it goes and what it has marched', () => {
    const g = start(), a = of(g.s, 'army')[0]!, to = of(g.s, 'garrison').map(f => ({ f, plan: api.plan(g.s, a.id!, f.hex) })).filter(x => x.plan && x.plan.stops.length > 1)[0]!.f;
    g.do({ kind: 'march', army: a.id!, to: to.hex });
    const now = of(g.s, 'army').find(f => f.id === a.id)!;
    expect(now.going).toBe(to.name); expect(now.left).toBeLessThan(100); expect(now.where).toMatch(/^(at|in|on) /);
  });
  it('has fleets, and an army aboard one as an army', () => {
    const g = start(), a = g.s.armies.find(x => x.faction === 'southland')!, f: CampaignFleet = { id: 900, faction: 'southland', name: 'Almadena fleet', hex: [...api.sea!.harbors(g.s).values()].find(h => h.faction === 'southland')!.hex, left: 0, ships: [{ id: 901, t: 'sunbeak', hull: 100 }] as never, army: a };
    g.s = { ...g.s, armies: g.s.armies.filter(x => x !== a), fleets: [f] };
    expect(of(g.s, 'fleet')).toMatchObject([{ id: 900, name: 'Almadena fleet', left: 0, room: 200, carrying: a.id, ships: [{ label: 'Sunbeaks' }], generals: [], units: [] }]);
    const aboard = of(g.s, 'army').find(x => x.id === a.id)!;
    expect(aboard).toMatchObject({ aboard: true, hex: f.hex, where: 'aboard the Almadena fleet' }); expect(aboard.left).toBeUndefined();
  });
  it('changes nothing', () => { const { s } = start(), was = api.hash(s); all(s); expect(api.hash(s)).toBe(was); });
});
