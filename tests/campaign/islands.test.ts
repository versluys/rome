// A town on an island (#316): the whole way there by the orders a player has, and what no road brings: metal, and an enemy.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { nextLoads, offers } from '../../src/campaign/caravans';
import { storeOf } from '../../src/campaign/metal';
import { FACTIONS, type CampaignArmy, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode, SettlementSize } from '../../src/shared/hexmap';
import { land } from './tin';
import { Game, realWorld } from './world';

const api = createCampaign(realWorld()), SITE = 'cuyler-harbor', TOWN = `town:${SITE}`, HEX = '-16,49';
/** Coin and bread enough, and no battle that waits. */
const rich = (s: CampaignState): CampaignState => { const { battle: _, ...rest } = s; return { ...rest, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [s.player]: { coin: 9000, grain: 3000 } } } }; };
const fresh = (faction: FactionCode = 'southland'): Game => new Game(api, rich(api.newGame({ seed: 7, faction, peace: true, ...(faction === 'valley' && { heir: 'livara' as const }) })));
const end = (g: Game, n = 1): Game => { for (let i = 0; i < n; i++) { g.do({ kind: 'endTurn' }); g.s = rich(g.s); } return g; };
/** An army of these men and a fleet of his in the same harbor. */
function afloat(g: Game, hex: string, t: string, ship: string, units = 2): { army: number; fleet: number } {
  const id = g.s.nextId, f = g.s.player, like = g.army(f);
  const army: CampaignArmy = { id, faction: f, name: like.name, hex, left: like.left, units: Array.from({ length: units }, (_, i) => ({ id: id + 1 + i, t, name: `Foot ${i}`, men: 80 })) };
  g.s = { ...g.s, nextId: id + 40, armies: [...g.s.armies, army], fleets: [...(g.s.fleets ?? []), { id: id + 20, faction: f, name: 'Fleet', hex, left: 2400, ships: [{ id: id + 21, t: ship, name: 'Ship', hull: 100 }, { id: id + 22, t: ship, name: 'Ship 2', hull: 100 }] }] };
  return { army: id, fleet: id + 20 };
}
/** The town of the player on San Miguel, with nobody inside, as it stands after the settlers have built it. */
const standing = (g: Game, size: SettlementSize = 3): Game => { g.s = { ...g.s, towns: { ...g.s.towns, [SITE]: g.s.player }, founded: { [SITE]: { by: g.s.player, ready: 1 } }, economy: { ...g.s.economy!, sizes: { ...g.s.economy!.sizes, [TOWN]: size } } }; return g; };
const forge = (g: Game, at = TOWN): Game => { g.do({ kind: 'erect', place: at, building: 'forge' }); return end(g, 4); };
const arms = (g: Game, place: string): number => storeOf(g.s, place).arms ?? 0;

describe('a town on an island', () => {
  it('is founded from ships, grows, builds, trains, and feeds who is inside', () => {
    const g = fresh(), { army, fleet } = afloat(g, '-1,44', 'heavy', 'sunbeak');
    g.do({ kind: 'embark', army, fleet }).do({ kind: 'sail', fleet, to: HEX });
    for (let i = 0; i < 3 && g.s.fleets!.find(f => f.id === fleet)!.hex !== HEX; i++) end(g);
    g.do({ kind: 'land', fleet, to: HEX }).do({ kind: 'found', army, settlers: [army + 1] });
    end(g, 4);
    expect(api.places(g.s).get(TOWN)).toMatchObject({ faction: 'southland', size: 1, founded: true });
    g.do({ kind: 'garrison', army, units: [army + 2] }).do({ kind: 'erect', place: TOWN, building: 'barracks' }); end(g, 5);
    g.do({ kind: 'grow', place: TOWN }).do({ kind: 'recruit', place: TOWN, t: 'al_palm' }); end(g, 4);
    expect(api.places(g.s).get(TOWN)!.size).toBe(2);
    expect(g.s.garrisons![TOWN]!.map(u => [u.t, u.men])).toEqual([['heavy', 80], ['al_palm', 75]]);
  });
  it('has iron for its forge by ship from his own mines, however many arms lie on the mainland', () => {
    const g = standing(fresh());
    g.s = { ...g.s, economy: { ...g.s.economy!, stores: { ...g.s.economy!.stores, 'capital:coronado': { arms: 40 } } } };
    g.do({ kind: 'erect', place: TOWN, building: 'forge' }); end(g, 2);
    for (let i = 0; i < 6 && !nextLoads(land.of(g.s), g.s).some(x => x.deal.goal.id === TOWN); i++) end(g);
    const next = nextLoads(land.of(g.s), g.s).find(x => x.deal.goal.id === TOWN)!;
    expect([next.deal.ware, !!next.deal.passage, next.goes]).toEqual(['iron', true, true]);
    end(g, 12);
    expect(arms(g, TOWN)).toBeGreaterThanOrEqual(16);
    expect(nextLoads(land.of(g.s), g.s).filter(x => x.deal.goal.id === TOWN)).toEqual([]); // enough is enough
  });
  it('keeps the iron that ships have brought it', () => {
    const g = standing(fresh());
    g.s = { ...g.s, economy: { ...g.s.economy!, built: { ...g.s.economy!.built, [TOWN]: { forge: 1 } }, stores: { [TOWN]: { iron: 60 } } } };
    for (const to of FACTIONS) expect(offers(land.of(g.s), g.s, to, 'iron', 4).filter(d => d.start.id === TOWN)).toEqual([]);
  });
  it('is supplied in a region that others hold, because the harbor is its own', () => {
    const g = standing(fresh('valley'));
    g.s = { ...g.s, relations: { ...g.s.relations, 'southland|valley': { stance: 'war', since: 1 } }, economy: { ...g.s.economy!, built: { ...g.s.economy!.built, [TOWN]: { forge: 1 } }, stores: { ...g.s.economy!.stores, 'capital:shasta': { iron: 60 } } } };
    expect(offers(land.of(g.s), g.s, 'valley', 'iron', 4).find(d => d.from === 'valley')).toMatchObject({ start: { name: 'Shasta' }, goal: { id: TOWN }, passage: {} });
  });
  it('says that his own mine sends iron, and not whom to buy it from', () => {
    const g = end(forge(standing(fresh())), 12), gap = api.trade!.chain!(g.s).gaps.find(x => /stands? still for want of iron/.test(x.text))!;
    expect(gap.mend).toMatch(/^[A-Z][a-z]+ sends iron once fewer than 16 arms lie ready\.$/);
  });
  it('holds for the islands he began with too', () => {
    const g = fresh();
    for (const p of ['capital:rosa', 'capital:avalon']) g.do({ kind: 'erect', place: p, building: 'forge' });
    end(g, 14);
    expect(arms(g, 'capital:rosa')).toBeGreaterThanOrEqual(16);
    expect(arms(g, 'capital:avalon')).toBeGreaterThanOrEqual(16);
  });
  it('is defended by who is inside against those who land', () => {
    const g = fresh('valley'), PELICAN = 'town:pelican', SHORE = '-12,47', SEA = [...land.water.steps].find(([h, all]) => all.some(x => x.to === SHORE) && land.noGround(h) !== null)![0], { army, fleet } = afloat(g, '-28,29', 'heavy', 'span');
    g.s = { ...g.s, relations: { ...g.s.relations, 'southland|valley': { stance: 'war', since: 1 } }, garrisons: { ...g.s.garrisons, [PELICAN]: [{ id: g.s.nextId, t: 'heavy', name: 'Guard', men: 80 }] }, nextId: g.s.nextId + 1 };
    g.do({ kind: 'embark', army, fleet }).do({ kind: 'sail', fleet, to: SEA });
    for (let i = 0; i < 4 && g.s.fleets!.find(f => f.id === fleet)!.hex !== SEA; i++) end(g);
    g.do({ kind: 'land', fleet, to: SHORE }); end(g); g.do({ kind: 'march', army, to: land.placeById.get(PELICAN)!.hex });
    expect(g.s.battle).toMatchObject({ attacker: army, place: PELICAN });
    g.fight(1, [0, 0.9], [0.5, 0]);
    expect(api.places(g.s).get(PELICAN)!.faction).toBe('southland');
  });
});
