// The highlight reel (#441): its campaign opens in today's rules and shows what the stages promise, and nothing of it is kept.
import { describe, expect, it } from 'vitest';
import resources from '../../data/hex/resources-10mi.json';
import { createCampaign } from '../../src/campaign';
import { pageAt } from '../../src/page';
import type { CampaignState } from '../../src/shared/campaign';
import saved from '../../src/tour/campaign.json';
import { MemoryStore, REEL, reelSave } from '../../src/tour/memory';
import { PREMISE, STAGES } from '../../src/tour/stages';
import { realWorld } from '../campaign/world';

const api = createCampaign(realWorld()), state = saved as unknown as CampaignState, hers = state.armies.find(a => /Livara/.test(a.name))!, theirs = state.armies.find(a => /Nikandros/.test(a.name))!;

describe('the campaign of the reel', () => {
  it('has an enemy her army can attack this turn, and that is a battle', () => {
    expect(hers.faction).toBe(state.player); expect(api.canAttack(state, hers.id, theirs.id)).toBe(true);
    const r = api.apply(state, { kind: 'march', army: hers.id, to: theirs.hex }); expect(r.ok && r.state.battle).toMatchObject({ attacker: hers.id, defender: theirs.id });
  });
  it('has a tin caravan he can see on its way, and a supply chain at work', () => {
    expect([...api.trade!.caravans(state).values()].some(c => c.load?.tin)).toBe(true);
    const c = api.trade!.chain!(state); expect(c.mines.length).toBeGreaterThan(3); expect(c.works.length).toBeGreaterThan(1);
  });
  it('holds Gabriel, where men can be trained, and its turn can be ended', () => {
    expect(api.city!(state, 'capital:gabriel')!.offers.some(o => o.ok === true)).toBe(true); expect(api.apply(state, { kind: 'endTurn' }).ok).toBe(true);
  });
  it('says true numbers of the land', () => {
    expect(STAGES.find(s => s.id === 'campaign')!.facts[0]).toContain(String(Object.keys(state.regions).length));
    expect(STAGES.find(s => s.id === 'land')!.facts[1]).toContain(realWorld().grid.hexes.filter(h => h.land > 0 && Object.keys(h.states).length).length.toLocaleString('en-US'));
  });
});

it('the saves of the reel stay in the page', async () => {
  const s = new MemoryStore(reelSave(state)); expect((await s.load(REEL)).state).toBe(state);
  await s.save({ ...reelSave(state), id: 'other' }); expect(await s.list()).toHaveLength(2); await s.remove('other'); await expect(s.load('other')).rejects.toThrow();
});
it('has an address of its own, and every stage something to try', () => {
  expect(pageAt('/tour', '')).toBe('tour'); expect(pageAt('/tour/', '?scene=map')).toBe('tour');
  expect(STAGES.map(s => s.id)).toEqual(['land', 'campaign', 'supply', 'city', 'battle', 'sea']); for (const s of STAGES) expect(s.tries.length).toBeGreaterThan(0);
});
it('says of each people only what the map data says', () => {
  const f = resources.meta.factions, most = (w: 'tin' | 'iron' | 'copper' | 'silver' | 'timber') => (Object.keys(f) as (keyof typeof f)[]).sort((a, b) => f[b][w] - f[a][w])[0];
  expect(PREMISE.peoples.map(p => p.side).sort()).toEqual(Object.keys(f).sort());
  expect(f.southland.tin).toBe(1); expect(f.southland.grain).toBeLessThan(0.1);
  expect([most('iron'), most('copper'), most('silver'), most('timber')]).toEqual(['southland', 'basin', 'basin', 'cascadia']);
  expect(f.cascadia.copper + f.cascadia.iron + f.cascadia.silver + f.cascadia.tin).toBeLessThan(0.1);
});
