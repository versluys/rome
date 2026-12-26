// Founding a town (#316): who is picked to stay, what the panels say, and which towns the map is told of. The real engine on a small coast.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import { FOUND } from '../../campaign/rules';
import type { CampaignState, CampaignUnit, SiteView } from '../../shared/campaign';
import { fed, Game, mainOnly, put, realWorld, row, small } from '../../../tests/campaign/world';
import { foundAct, foundWords, guardFacts, harborSite, landFacts, newTowns, pickSettlers, siteRows, sitesAt, townTold } from './found';
import { look, unitsOf, type OwnArmy } from './seen';

const SITE = '6,0';
const api = createCampaign(small({
  hexes: [...row(21), ...row(21, 1)], seats: { valley: '0,0', basin: '20,1', southland: '18,1', cascadia: '20,0' },
  more: [{ name: 'Far', faction: 'cascadia', hex: '8,1', hexes: ['5,0', '6,0', '7,0', '8,0', '5,1', '6,1', '7,1'], size: 3 }],
  water: { '6,0': 'coastal', '0,0': 'coastal', ...Object.fromEntries(row(21, -1).map(h => [h, 'coastal' as const])) },
  harbors: [{ id: 'home', hex: '0,0' }, { id: 'new', hex: SITE, name: 'New Bay' }], rules: { allowance: 8 },
}));
const unit = (id: number, men: number, t = 'heavy'): CampaignUnit => ({ id, t, name: `Unit ${id}`, men });
const scene = (units: CampaignUnit[] = [unit(901, 80), unit(902, 60, 'archer'), unit(903, 80)]): Game => {
  const s0 = fed(mainOnly(api.newGame({ seed: 7, faction: 'valley', heir: 'tavian' }))), a = s0.armies.find(x => x.faction === 'valley')!;
  return new Game(api, { ...put(s0, a.id, { hex: SITE, units: [a.units[0]!, ...units] }), nextId: 2000 });
};
const mine = (g: Game): OwnArmy => look(api, g.s).find((a): a is OwnArmy => a.mine)!;
const site = (g: Game): SiteView => sitesAt(api, g.s).get(SITE)!;
const poor = (g: Game, coin: number): Game => { g.s = { ...g.s, economy: { ...g.s.economy!, treasury: { ...g.s.economy!.treasury, valley: { coin, grain: 900 } } } }; return g; };

describe('who stays', () => {
  const pick = (units: CampaignUnit[], able = units.map(u => u.id)) => pickSettlers(unitsOf({ units }), able, FOUND.men);
  it('are enough men, few of them, and not the best', () => {
    expect(pick([unit(1, 80), unit(2, 60, 'archer'), unit(3, 80)])).toEqual([2]);
    expect(pick([unit(1, 80), unit(2, 80)])).toEqual([1]);
    expect(pick([unit(1, 40, 'skirm'), unit(2, 40, 'skirm'), unit(3, 80)])).toEqual([1, 2]);
    expect(pick([unit(1, 20), unit(2, 25), unit(3, 18)])).toEqual([1, 2, 3]); // all of them, or too few
  });
  it('are nobody the engine does not name, and nobody when there are too few', () => {
    expect(pick([unit(1, 60, 'archer'), unit(2, 80)], [2])).toEqual([2]);
    expect(pick([unit(1, 30)])).toEqual([]);
  });
});

describe('the panel of an army at such a harbor', () => {
  it('has a button that tells what it takes in the engine\'s numbers, and one that says why not', () => {
    const g = scene(), [act] = foundAct(site(g), mine(g).id, true);
    expect(act).toMatchObject({ label: 'Found a town', main: true, small: true });
    for (const t of [`${FOUND.men[0]} to ${FOUND.men[1]} men`, `${FOUND.coin} coin`, `${FOUND.turns} turns`]) expect(act!.tip).toContain(t);
    const [no] = foundAct(site(poor(g, 10)), mine(g).id, true);
    expect(no!.main).toBeUndefined(); expect(no!.tip).toContain(`A town costs ${FOUND.coin} coin, and you have 10.`);
    expect(foundAct(undefined, mine(g).id, true)).toEqual([]); expect(foundAct(site(g), 555, true)).toEqual([]);
  });
  it('asks who stays, counts them, says that it is for good, and gives an order the engine takes', () => {
    const g = scene(), a = mine(g), w = (...ids: number[]) => foundWords(api, g.s, site(g), a, new Set(ids), true);
    const ok = w(902);
    expect(ok.able.map(u => u.id)).toEqual([901, 902, 903]); // the general is not among them
    expect(ok.state).toMatchObject({ title: 'Found New', asks: true, blocked: false, lines: ['60 men stay here for good. They are soldiers no more.'] });
    expect(ok.state.facts!.map(f => f.text)).toEqual([`60 of ${FOUND.men[0]} to ${FOUND.men[1]} men`, `${FOUND.coin} coin`, `Stands in ${FOUND.turns} turns`]);
    expect(ok.state.acts!.map(x => x.label)).toEqual(['Found New', 'Cancel']);
    const none = w(), many = w(901, 902, 903);
    expect(none.order).toBeUndefined(); expect(none.state.acts!.map(x => x.label)).toEqual(['Cancel']); expect(none.state.facts![0]!.bad).toBe(true);
    expect(many.order).toBeUndefined(); expect(many.state.lines).toEqual(['It takes 60 to 160 settlers. The units you picked have 220.']);
    g.do(ok.order!);
    expect(site(g).building).toEqual({ by: 'valley', turns: FOUND.turns }); expect(mine(g).units.some(u => u.id === 902)).toBe(false);
  });
  it('gives only the reason and a way back when it cannot be done', () => {
    const g = poor(scene(), 10), w = foundWords(api, g.s, site(g), mine(g), new Set(), true);
    expect(w.able).toEqual([]); expect(w.order).toBeUndefined();
    expect(w.state).toMatchObject({ blocked: true, lines: [`A town costs ${FOUND.coin} coin, and you have 10.`] }); expect(w.state.acts!.map(x => x.label)).toEqual(['Cancel']);
  });
});

describe('the harbor and its hex', () => {
  it('say that a town can be founded, what to bring and why not yet, and then how long it takes', () => {
    const g = scene(), h = harborSite(site(g), 'valley');
    expect(h.facts.map(f => f.text)).toEqual(['A town can be founded here', `Bring ${FOUND.men[0]} to ${FOUND.men[1]} men and ${FOUND.coin} coin`, `Stands ${FOUND.turns} turns later`]);
    expect(h.acts.map(a => a.id)).toEqual([`found:${mine(g).id}`]);
    expect(harborSite(site(poor(scene(), 3)), 'valley')).toMatchObject({ lines: [`A town costs ${FOUND.coin} coin, and you have 3.`], acts: [] });
    expect(siteRows(site(g))[0]!.slice(0, 2)).toEqual(['New town', 'Possible here']);
    g.do({ kind: 'found', army: mine(g).id, settlers: [902] }).do({ kind: 'endTurn' });
    expect(harborSite(site(g), 'valley')).toMatchObject({ facts: [{ text: 'New stands in 3 turns' }], acts: [] });
    expect(guardFacts(site(g), 'valley')[0]!.tip).toContain('guards it');
    expect(siteRows(site(g))[0]!.slice(0, 2)).toEqual(['New town', 'New, 3 turns to go']);
    expect([landFacts(site(g)), landFacts(undefined)]).toEqual([[], []]); expect(landFacts(site(scene()))[0]!.tip).toContain('ashore first');
    expect([harborSite(undefined, 'valley').facts, siteRows(undefined), guardFacts(undefined, 'valley')]).toEqual([[], [], []]);
  });
});

describe('the towns the map is told of', () => {
  const end = { kind: 'endTurn' } as const;
  it('are those of this state, first the building site and then the town, also after a save, and none in another campaign', () => {
    const g = scene();
    expect(newTowns(api, g.s)).toEqual([]);
    g.do({ kind: 'found', army: mine(g).id, settlers: [902] });
    const one = { id: 'new', name: 'New', hex: SITE, region: 'r-Far', by: 'valley', size: 1 };
    expect(newTowns(api, g.s)).toEqual([{ ...one, turns: FOUND.turns }]);
    for (let i = 0; i < FOUND.turns; i++) g.do(end);
    expect(newTowns(api, g.s)).toEqual([one]);
    expect(newTowns(api, JSON.parse(JSON.stringify(g.s)) as CampaignState)).toEqual([one]);
    expect(newTowns(api, scene().s)).toEqual([]);
  });
  it('change one at a time while the news is told, and one that is burnt down smokes', () => {
    const t = (id: string, hex: string, turns?: number) => ({ id, name: id, hex, region: 'r', by: 'valley' as const, size: 1 as const, ...(turns !== undefined && { turns }) });
    const shown = [t('a', '1,1', 1), t('b', '2,2', 2)], after = [t('a', '1,1')];
    expect(townTold(shown, after, { kind: 'town', town: 'stands', hex: '1,1', text: '' })).toEqual([shown[1], after[0]]);
    expect(townTold(shown, after, { kind: 'town', town: 'lost', hex: '2,2', text: '' })).toEqual([shown[0], { ...shown[1], burnt: true }]);
    expect(townTold([], [], { kind: 'town', town: 'lost', hex: '2,2', text: '' })).toEqual([]);
  });
  it('are none that he does not see: another faction\'s building site out of sight stays unknown', () => {
    const big = createCampaign(realWorld()), s = big.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), g = scene();
    expect(newTowns(big, { ...s, founded: { 'san-diego-bay': { by: 'southland', ready: 9 } } })).toEqual([]);
    expect(newTowns(api, { ...g.s, founded: { new: { by: 'cascadia', ready: 9 } } })).toMatchObject([{ id: 'new', by: 'cascadia' }]);
  });
});
