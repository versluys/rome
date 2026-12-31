// Founding towns (#316): who may settle, the building site, what destroys it, the town that stands, and saves. The scenes are
// played on a made-up coast, and then the 13 harbors of the real map.
import type { SideId } from '../../src/shared/campaign';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { offers, waysBySea } from '../../src/campaign/caravans';
import { books } from '../../src/campaign/economy';
import { readLand, sitesOf, townAt, type Land } from '../../src/campaign/land';
import { walk } from '../../src/campaign/marching';
import { mined } from '../../src/campaign/metal';
import { News } from '../../src/campaign/news';
import { holderOf } from '../../src/campaign/places';
import { FOUND } from '../../src/campaign/rules';
import { trample } from '../../src/campaign/towns';
import { TYPES } from '../../src/data/units';
import { FACTIONS, type CampaignArmy, type CampaignFleet, type CampaignState, type CampaignUnit, type SiteView } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { fed, Game, mainOnly, put, realWorld, reload, row, small, warlike, type Small } from './world';

warlike('never');
const end = { kind: 'endTurn' } as const, SITE = '6,0', KEY = 'new', TOWN = 'town:new';
/**
 * A coast from 0,0 to 20,0 with a second row of land south of it and the sea north of it. Aquilar's seat at 0,0, and all the land
 * that is nobody else's. A region of Morivik from 5,0 to 8,1 with its capital Far at 8,1, and the harbor New Bay at 6,0.
 */
const coast = (o: Partial<Small> = {}) => small({
  hexes: [...row(21), ...row(21, 1)], seats: { valley: '0,0', basin: '20,1', southland: '18,1', cascadia: '20,0' },
  more: [{ name: 'Far', faction: 'cascadia', hex: '8,1', hexes: ['5,0', '6,0', '7,0', '8,0', '5,1', '6,1', '7,1'], size: 3 }],
  water: { '6,0': 'coastal', '0,0': 'coastal', ...Object.fromEntries(row(21, -1).map(h => [h, 'coastal' as const])) },
  harbors: [{ id: 'home', hex: '0,0' }, { id: KEY, hex: SITE, name: 'New Bay' }], rules: { allowance: 8 }, ...o,
});
const world = coast(), api = createCampaign(world), bare = readLand(world);
const foot = (id: number, men = 80, t = 'heavy'): CampaignUnit => ({ id, t, name: `Foot ${id}`, men });
/** One army of Aquilar at the harbor with a general and four units of 80, and the others far away. */
const scene = (units: CampaignUnit[] = [foot(901), foot(902), foot(903), foot(904)], engine = api, faction: FactionCode = 'valley'): Game => {
  const s0 = fed(mainOnly(engine.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }))), a = s0.armies.find(x => x.faction === faction)!;
  return new Game(engine, { ...put(s0, a.id, { hex: SITE, units: [a.units[0]!, ...units] }), nextId: 2000, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } });
};
const lead = (g: Game): CampaignArmy => g.army(g.s.player);
const begin = (g: Game, ...settlers: number[]): Game => g.do({ kind: 'found', army: lead(g).id, settlers });
/** Turns end until the town stands. */
const built = (g: Game): Game => { for (let i = 0; i < FOUND.turns; i++) g.do(end); return g; };
const coin = (g: Game): number => g.s.economy!.treasury[g.s.player]!.coin;
const site = (g: Game): SiteView | undefined => g.api.sites!(g.s).find(x => x.id === KEY);
const told = (g: Game) => g.events.filter(e => e.kind === 'town');
/** What another faction is building there. */
const theirs = (s: CampaignState, by: SideId = 'cascadia', ready = 9): CampaignState => ({ ...s, founded: { [KEY]: { by, ready } } });
const ship = (faction: SideId, hex: string, army?: CampaignArmy): CampaignFleet => ({ id: 1500, faction, name: 'Fleet', hex, left: 800, ships: [1501, 1502, 1503].map(id => ({ id, t: 'span', name: `Ship ${id}`, hull: 100 })), ...(army && { army }) });

describe('founding a town', () => {
  it('takes coin and whole units at once, and the men are gone for good', () => {
    const g = scene(), had = coin(g), pool = g.s.economy!.men['r-Far'], a = lead(g);
    begin(g, 901, 902);
    expect(coin(g)).toBe(had - FOUND.coin); expect(g.s.economy!.men['r-Far']).toBe(pool);
    expect(lead(g).units.map(u => u.id)).toEqual([a.units[0]!.id, 903, 904]);
    expect(g.s.founded).toEqual({ [KEY]: { by: 'valley', ready: g.s.turn + FOUND.turns } });
    expect(told(g)).toMatchObject([{ town: 'begun', hex: SITE, army: a.id, text: `160 men leave the ${a.name} to build a town: New. It stands in 4 turns, if no enemy comes there first.` }]);
  });
  it('is no place until it stands: nothing is held, paid or built there', () => {
    const g = begin(scene(), 901);
    for (let i = 1; i < FOUND.turns; i++) {
      g.do(end);
      expect(g.s.towns[KEY]).toBeUndefined(); expect(api.places(g.s).has(TOWN)).toBe(false); expect(api.city(g.s, TOWN)).toBeNull();
      expect(api.sea!.harbors(g.s).find(h => h.id === KEY)!.faction).toBe('cascadia');
      expect(site(g)).toMatchObject({ name: 'New', hex: SITE, region: 'r-Far', building: { by: 'valley', turns: FOUND.turns - i } }); expect(site(g)!.offer).toBeUndefined();
    }
  });
  it('stands at the start of the turn, small and empty, and is no site any more', () => {
    const g = built(begin(scene(), 901));
    expect(g.s.turn).toBe(1 + FOUND.turns); expect(told(g)).toMatchObject([{ town: 'stands', hex: SITE, place: TOWN, text: 'Your new town New stands.' }]);
    expect(api.places(g.s).get(TOWN)).toEqual({ id: TOWN, kind: 'town', name: 'New', hex: SITE, region: 'r-Far', faction: 'valley', size: 1, founded: true, garrison: { detail: 'full', size: 'nobody', units: [] } });
    expect(site(g)).toBeUndefined(); expect(api.sea!.harbors(g.s).find(h => h.id === KEY)!.faction).toBe('valley');
    expect(api.city(g.s, TOWN)!.coin.reduce((n, x) => n + x.amount, 0)).toBeGreaterThan(0);
    expect(api.forces!(g.s).find(f => f.place === TOWN)).toMatchObject({ kind: 'garrison', name: 'New', units: [] });
    g.do(end); expect(told(g)).toEqual([]);
  });
  it('is said to be without a guard only when none of his armies stands there', () => {
    const with_ = begin(scene(), 901), army = lead(with_); expect(army.hex).toBe(SITE); expect(told(built(with_))[0]!.text).toBe('Your new town New stands.');
    const g = begin(scene(), 901); g.s = put(g.s, lead(g).id, { hex: '0,1' }); expect(told(built(g))[0]!.text).toBe('Your new town New stands. Nobody guards it yet.');
  });
  it('an army that settles whole is gone, and whoever was on the way to it stands alone', () => {
    const g = scene(), a = lead(g), id = 1200;
    g.s = put(g.s, a.id, { units: [foot(901), foot(902, 60)] });
    g.s = { ...g.s, armies: [...g.s.armies, { id, faction: 'valley', name: 'x', hex: '0,1', left: 100, units: [foot(1201)], goal: SITE, joins: a.id }] };
    begin(g, 901, 902);
    expect(g.s.armies.some(x => x.id === a.id)).toBe(false); expect(g.s.armies.find(x => x.id === id)).not.toHaveProperty('joins');
    expect(told(g)[0]!.text).toMatch(/^The army of Captain .+ lays down its arms to build a town: New\. It stands in 4 turns/); expect(told(g)[0]).not.toHaveProperty('army');
    expect(built(g).s.towns[KEY]).toBe('valley');
  });
});

describe('who may not found one, in words', () => {
  const ask = (g: Game, ...settlers: number[]): string => g.no({ kind: 'found', army: lead(g).id, settlers });
  /** The offer says the same as the order. */
  const offered = (g: Game) => site(g)!.offer!.armies.find(x => x.army === lead(g).id)!;
  it('the units: none, others, a general, too few, too many', () => {
    const g = scene([foot(901), foot(902), foot(903), foot(904, 40)]), a = lead(g), general = a.units[0]!.id;
    expect(ask(g)).toBe('Pick at least one unit.'); expect(ask(g, 777)).toBe(`Not all of those units are in the ${a.name}.`); expect(ask(g, 901, 901)).toBe(`Not all of those units are in the ${a.name}.`);
    expect(ask(g, general, 901)).toBe('A general and his guard do not settle. Pick other units.');
    expect(ask(g, 904)).toBe('It takes 60 to 160 settlers. The units you picked have 40.'); expect(ask(g, 901, 902, 904)).toBe('It takes 60 to 160 settlers. The units you picked have 200.');
    expect(site(g)!.offer).toMatchObject({ coin: 400, men: [60, 160], turns: 4 }); expect(offered(g)).toEqual({ army: a.id, units: [901, 902, 903, 904], ok: true });
  });
  it('an army that cannot: only a guard, too few men', () => {
    const only = scene([]); expect(offered(only)).toEqual({ army: lead(only).id, units: [], ok: 'A general and his guard do not settle.' });
    const few = scene([foot(901, 30), foot(902, 20)]); expect(offered(few).ok).toBe(`It takes 60 settlers, and the ${lead(few).name} has 50.`);
    // So an army with 60 men beside its general can always settle some of them.
    for (const u of Object.values(TYPES)) expect(u.men).toBeLessThanOrEqual(FOUND.men[1]);
  });
  it('not enough coin', () => {
    const g = scene(), e = g.s.economy!; g.s = { ...g.s, economy: { ...e, treasury: { ...e.treasury, valley: { coin: 399, grain: 1000 } } } };
    expect(ask(g, 901)).toBe('A town costs 400 coin, and you have 399.'); expect(offered(g).ok).toBe('A town costs 400 coin, and you have 399.');
  });
  it('the wrong place, or one where a town is being built already', () => {
    const g = scene(), a = lead(g); begin(g, 901); expect(ask(g, 902)).toBe('A town is being built there already.');
    const at = (hex: string): string => { const x = scene(); x.s = put(x.s, a.id, { hex }); return ask(x, 901); };
    expect(at('3,0')).toBe(`The ${a.name} is at no harbor. A town can be founded only at a harbor that has none.`); expect(at('0,0')).toBe('Seat valley stands here already.');
    const w = createCampaign(coast({ towns: [{ id: 'old', name: 'Oldtown', hex: '5,1', region: 'r-Far' }], harbors: [{ id: KEY, hex: SITE, name: 'New Bay', town: 'old' }] })), h = scene(undefined, w);
    expect(ask(h, 901)).toBe('New Bay is the harbor of Oldtown. A new town needs a harbor that has none.'); expect(site(h)).toBeUndefined();
  });
  it('an army aboard a fleet, one of somebody else, and any while a battle waits', () => {
    const g = scene(), a = lead(g), units = [foot(901), foot(902)];
    g.s = { ...g.s, armies: g.s.armies.filter(x => x.id !== a.id), fleets: [ship('valley', SITE, { ...a, units })] };
    g.s = api.open!(g.s); // it has a captain now
    const why = `The ${g.s.fleets![0]!.army!.name} is aboard the Fleet. Bring it ashore first.`;
    expect(g.no({ kind: 'found', army: a.id, settlers: [901] })).toBe(why); expect(site(g)!.offer!.armies).toEqual([{ army: a.id, units: [901, 902], ok: why }]);
    g.do({ kind: 'land', fleet: 1500, to: SITE }).do({ kind: 'found', army: a.id, settlers: [901] }); expect(g.s.founded).toHaveProperty(KEY);
    const h = scene(), foe = h.army('cascadia'); h.s = put(h.s, foe.id, { hex: '7,0' });
    expect(h.no({ kind: 'found', army: foe.id, settlers: [foe.units[1]!.id] })).toMatch(/is not yours to command/); expect(h.no({ kind: 'found', army: 555, settlers: [1] })).toBe('That army is no more.');
    h.s = { ...h.s, battle: { attacker: lead(h).id, defender: foe.id, hex: '7,0', seed: 1 } }; expect(ask(h, 901)).toBe('Two armies have met. Settle that battle first.');
  });
  it('of two armies in the hex each is asked for itself, and one of them settles', () => {
    const g = scene(), id = 1200; g.s = { ...g.s, armies: [...g.s.armies, { id, faction: 'valley', name: 'x', hex: SITE, left: 100, units: [foot(1201, 30)] }] };
    expect(site(g)!.offer!.armies.map(x => [x.army, x.ok === true])).toEqual([[lead(g).id, true], [id, false]]);
    expect(g.no({ kind: 'found', army: id, settlers: [1201, 901] })).toMatch(/^Not all of those units are in the /);
    begin(g, 901); expect(g.s.armies.some(x => x.id === id)).toBe(true);
  });
});

describe('the building site and enemies', () => {
  const lost = (g: Game) => { expect(g.s.founded).toBeUndefined(); return told(g).filter(e => e.town === 'lost'); };
  it('an army that only walks through destroys it', () => {
    const g = scene(), a = lead(g); g.s = theirs(put(g.s, a.id, { hex: '4,0' }));
    g.do({ kind: 'march', army: a.id, to: '7,0' });
    expect(lead(g).hex).toBe('7,0'); expect(g.events.find(e => e.kind === 'marched')!.path).toContain(SITE);
    expect(lost(g)).toMatchObject([{ hex: SITE, army: a.id, text: `The ${a.name} destroys a town that Morivik was building: New.` }]);
  });
  it('one that passes beside it does not, and neither does its founder', () => {
    const g = scene(), a = lead(g); g.s = theirs(put(g.s, a.id, { hex: '4,1' }));
    g.do({ kind: 'march', army: a.id, to: '6,1' }); expect(g.s.founded).toHaveProperty(KEY);
    const h = begin(scene(), 901); h.do({ kind: 'march', army: lead(h).id, to: '4,0' }).do({ kind: 'march', army: lead(h).id, to: SITE }); expect(h.s.founded).toHaveProperty(KEY);
  });
  it('men who land from a fleet destroy it', () => {
    const g = scene(), a = lead(g); g.s = { ...theirs(g.s), armies: g.s.armies.filter(x => x.id !== a.id), fleets: [ship('valley', '6,-1', { ...a, units: [foot(901)] })] };
    g.do({ kind: 'land', fleet: 1500, to: SITE }); expect(lost(g)).toHaveLength(1);
  });
  /** The player's own site, and an army of Morivik that walks by the same rules a steward does. */
  const raid = (g: Game, from: string, to: string): Game => {
    const foe = g.army('cascadia'); g.s = put(g.s, foe.id, { hex: from, left: bare.full });
    const l = bare.of(g.s), news = new News(l, g.s); g.s = walk(l, g.s, g.s.armies.find(x => x.id === foe.id)!, to, news)!; g.events = news.events; return g;
  };
  it('he is told that his is lost, and by whom only when he sees it', () => {
    const g = begin(scene(), 901), a = lead(g); g.s = put(g.s, a.id, { hex: '4,1' }); raid(g, '8,0', SITE);
    expect(lost(g)).toMatchObject([{ hex: SITE, army: g.army('cascadia').id, text: `The ${g.army('cascadia').name} destroys your town New before it is built. The coin and the settlers are lost.` }]);
    // On a coast so long that nothing of his is near.
    const far = createCampaign(coast({ hexes: [...row(60), ...row(60, 1)], seats: { cascadia: '20,0', valley: '59,0', basin: '20,1', southland: '18,1' }, water: { '6,0': 'coastal', '7,-1': 'coastal' }, harbors: [{ id: KEY, hex: SITE, name: 'New Bay' }] })), h = scene(undefined, far);
    h.s = put(theirs(h.s, 'valley'), lead(h).id, { hex: '59,0' });
    const l = readLand(coast({ hexes: [...row(60), ...row(60, 1)], seats: { cascadia: '20,0', valley: '59,0', basin: '20,1', southland: '18,1' } })), foe = h.army('cascadia'); h.s = put(h.s, foe.id, { hex: '8,0', left: l.full });
    const news = new News(l, h.s), next = walk(l, h.s, h.army('cascadia'), SITE, news)!;
    expect(next.founded).toBeUndefined(); expect(news.events).toEqual([{ kind: 'town', town: 'lost', hex: SITE, text: 'Enemies destroy your town New before it is built. The coin and the settlers are lost.' }]);
  });
  it('an army of the founder guards it: whoever wants it has to win first', () => {
    const guarded = (winner: 0 | 1): Game => { const g = begin(scene(), 901); raid(g, '8,0', SITE); expect(g.s.battle).toMatchObject({ hex: SITE }); expect(g.s.founded).toHaveProperty(KEY); return g.fight(winner, winner ? [0.1, 0.9] : [0.9, 0.1], [0.05, 0.05]); };
    expect(guarded(1).s.founded).toHaveProperty(KEY);
    const g = guarded(0); expect(g.army('cascadia').hex).toBe(SITE); expect(lost(g)).toHaveLength(1);
  });
  it('an army that flees across it destroys it too', () => {
    const g = scene(), a = lead(g), foe = g.army('cascadia');
    // A handful of Morivik's men beyond the site runs from him, into its capital Home at 3,0.
    const w = coast({ more: [{ name: 'Home', faction: 'cascadia', hex: '3,0', hexes: ['4,0', '5,0', '6,0', '7,0', '8,0'] }], blocked: [] }), e = createCampaign(w);
    g.s = scene(undefined, e).s;
    const s = put(put(theirs(g.s, 'southland'), a.id, { hex: '9,0' }), foe.id, { hex: '8,0', units: [foot(950, 20)] }), h = new Game(e, { ...s, regions: { ...s.regions, 'r-cascadia': 'southland' } });
    h.do({ kind: 'march', army: a.id, to: '8,0' });
    expect(h.events.some(x => x.kind === 'sheltered')).toBe(true); expect(h.s.founded).toBeUndefined();
  });
  it('the capital of the region may change hands while it is built', () => {
    const g = begin(scene(), 901); g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction === 'valley'), regions: { ...g.s.regions, 'r-Far': 'southland' } };
    expect(built(g).s.towns[KEY]).toBe('valley'); expect(g.s.regions['r-Far']).toBe('southland');
  });
});

describe('a town that stands', () => {
  const town = (): Game => built(begin(scene(), 901));
  it('takes a garrison, sends it out again, and holds out with one when the capital falls', () => {
    const g = town(), a = lead(g); g.do({ kind: 'garrison', army: a.id, units: [902] });
    expect(api.places(g.s).get(TOWN)!.garrison!.units!.map(u => u.id)).toEqual([902]);
    g.do(end).do({ kind: 'muster', place: TOWN, units: [902] }); expect(g.s.armies.find(x => x.units.some(u => u.id === 902))).toMatchObject({ hex: SITE });
    // Almadena takes the capital from Morivik: the town falls with it only when nobody holds it.
    const fall = (inside: boolean): SideId => { const h = town(), foe = h.army('southland'); h.s = put({ ...h.s, armies: h.s.armies.filter(x => x.faction !== 'valley'), garrisons: inside ? { [TOWN]: [foot(902)] } : {} }, foe.id, { hex: '9,1', left: bare.full }); const l = bare.of(h.s); return walk(l, h.s, h.army('southland'), '8,1', new News(l, h.s))!.towns[KEY]!; };
    expect(fall(false)).toBe('southland'); expect(fall(true)).toBe('valley');
  });
  it('is taken by an army that walks in, and taken back', () => {
    const g = town(), a = lead(g), foe = g.army('cascadia'); g.s = put(put(g.s, a.id, { hex: '4,0' }), foe.id, { hex: '7,0', left: bare.full });
    let l = bare.of(g.s); const news = new News(l, g.s); g.s = walk(l, g.s, g.army('cascadia'), SITE, news)!;
    expect(g.s.towns[KEY]).toBe('cascadia'); expect(news.events.map(e => e.text)).toContain('Morivik takes New.');
    expect(api.places(g.s).get(TOWN)).toMatchObject({ faction: 'cascadia', founded: true }); expect(api.city(g.s, TOWN)).toBeNull();
    g.s = put(put(g.s, foe.id, { hex: '20,0' }), a.id, { left: bare.full }); g.do({ kind: 'march', army: a.id, to: SITE });
    expect(g.s.towns[KEY]).toBe('valley'); expect(g.text).toContain('Aquilar takes New.');
    l = bare.of(g.s); expect(l.placeById.get(TOWN)!.home).toBe('valley');
  });
  it('is defended behind a gate', () => {
    const g = town(), foe = g.army('cascadia'); g.s = put({ ...g.s, garrisons: { [TOWN]: [foot(902), foot(903)] }, armies: g.s.armies.filter(x => x.faction !== 'valley') }, foe.id, { hex: '7,0', left: bare.full });
    const l = bare.of(g.s); g.s = walk(l, g.s, g.army('cascadia'), SITE, new News(l, g.s))!;
    expect(g.s.battle).toMatchObject({ place: TOWN, defender: 0 }); expect(api.battleWalls(g.s).length).toBeGreaterThan(0); expect(api.battleArmies(g.s)![1].units).toHaveLength(2);
    g.fight(0, [0.9, 0]); expect(g.s.towns[KEY]).toBe('cascadia');
  });
  it('builds ships when its region is his too, those of the people whose harbor it was', () => {
    const g = town(), e = g.s.economy!; g.s = { ...g.s, economy: { ...e, men: { ...e.men, 'r-Far': 500 }, treasury: { ...e.treasury, valley: { coin: 3000, grain: 9000 } } } };
    expect(g.no({ kind: 'build', harbor: KEY, t: 'fin' })).toBe('The men of the region serve whoever holds its capital.');
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-Far': 'valley' } };
    expect(g.no({ kind: 'build', harbor: KEY, t: 'span' })).toBe('Nobody there knows how to build those ships.'); // the harbor decides, also in a town he founded (Eric, Dec 27)
    g.do({ kind: 'build', harbor: KEY, t: 'fin' }).do(end).do(end); expect(g.s.fleets).toMatchObject([{ faction: 'valley', hex: SITE }]);
    const l = bare.of(g.s); expect(l.water.portAt.get(SITE)!.home).toBe('cascadia');
  });
});

describe('others at the harbor', () => {
  it('ships they are building there are lost when the town stands', () => {
    const g = begin(scene(), 901); g.s = { ...g.s, shipyards: [{ id: 1700, faction: 'cascadia', harbor: KEY, t: 'fin', name: 'Fins', ready: 99 }] };
    for (let i = 1; i < FOUND.turns; i++) { g.do(end); expect(g.s.shipyards).toHaveLength(1); }
    g.do(end); expect(g.s.shipyards).toBeUndefined();
  });
  it('two who trade metal leave each other\'s building alone', () => {
    const real = readLand(realWorld()), s0 = createCampaign(realWorld()).newGame({ seed: 3, faction: 'cascadia' }), by = (f: SideId) => s0.armies.find(a => a.faction === f)!, p = sitesOf(real)[0]!;
    const after = (f: SideId) => { const s = { ...s0, founded: { [p.id]: { by: 'southland' as const, ready: 9 } } }; return trample(real, s, by(f), [p.hex], new News(real, s)).founded; };
    expect(after('basin')).toBeDefined(); expect(after('southland')).toBeDefined(); expect(after('valley')).toBeUndefined(); expect(after('cascadia')).toBeUndefined();
  });
});

describe('fog, saves and campaigns beside each other', () => {
  it('he is told of another faction\'s building only while he sees it, and of harbors only when he has found them', () => {
    const w = coast({ hexes: [...row(60), ...row(60, 1)], seats: { cascadia: '20,0', valley: '59,0', basin: '20,1', southland: '18,1' } }), e = createCampaign(w), g = scene(undefined, e), a = lead(g), at = (s: CampaignState) => e.sites!(s).find(x => x.id === KEY);
    const away = { ...theirs(put(g.s, a.id, { hex: '58,0' })), explored: [] };
    expect(e.sites!(away)).toEqual([]);
    const found = { ...away, explored: ['0,0,20'] }, plain = { ...found }; delete (plain as { founded?: unknown }).founded;
    expect(e.sites!(found)).toEqual(e.sites!(plain)); expect(at(found)).toMatchObject({ offer: { armies: [] } });
    expect(at(put(found, a.id, { hex: '10,0' }))).toMatchObject({ building: { by: 'cascadia', turns: 8 } });
    // It stands: nobody tells him of a town where he has never been.
    const up = new Game(e, { ...away, founded: { [KEY]: { by: 'cascadia', ready: 2 } } }).do(end); expect(told(up)).toEqual([]); expect(e.places(up.s).has(TOWN)).toBe(false);
    const seen = new Game(e, { ...found, founded: { [KEY]: { by: 'cascadia', ready: 2 } } }).do(end); expect(told(seen).map(x => x.text)).toEqual(['Morivik has a new town: New.']);
  });
  it('a loaded save plays on the same, halfway through and after', () => {
    const a = begin(scene(), 901), b = new Game(createCampaign(coast()), reload(a.s));
    for (let i = 0; i < 9; i++) { a.do(end); b.do(end); b.s = reload(b.s); expect(b.api.hash(b.s)).toBe(a.api.hash(a.s)); }
    expect(a.s.towns[KEY]).toBe('valley');
  });
  it('two campaigns of one session know nothing of each other', () => {
    const plain = scene(), was = JSON.stringify([...api.places(plain.s)]), g = built(begin(scene(), 901));
    expect(api.places(g.s).has(TOWN)).toBe(true); expect(JSON.stringify([...api.places(plain.s)])).toBe(was); expect(site(plain)!.offer).toBeDefined(); expect(api.city(plain.s, TOWN)).toBeNull();
    expect(bare.of(plain.s)).toBe(bare); expect(bare.of(g.s)).toBe(bare.of(reload(g.s))); expect(bare.of(g.s).of(plain.s)).toBe(bare); expect(bare.placeById.has(TOWN)).toBe(false);
  });
  it('a save without any plays as before, and an entry for a harbor that is no more does no harm', () => {
    const s = scene().s; expect(s).not.toHaveProperty('founded'); expect(new Game(api, s).do(end).s).not.toHaveProperty('founded');
    expect(bare.of({ ...s, founded: { gone: { by: 'valley', ready: 1 } }, towns: { ...s.towns, gone: 'valley' } })).toBe(bare);
  });
});

describe('the real map', () => {
  const w = realWorld(), real = createCampaign(w), land = readLand(w), all = sitesOf(land);
  const start = (faction: FactionCode): CampaignState => real.newGame({ seed: 3, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
  const stands = (s: CampaignState, ids: readonly string[], by: SideId): CampaignState => ({ ...s, founded: Object.fromEntries(ids.map(id => [id, { by, ready: 1 }])), towns: { ...s.towns, ...Object.fromEntries(ids.map(id => [id, by])) } });
  it('has 13 harbors for it, each with a name of its own', () => {
    expect(all.map(p => `${p.name}: ${townAt(land, p).name}`)).toEqual(['Bechers Bay: Bechers Bay', 'Bodega Harbor: Bodega', 'Cuyler Harbor: Cuyler', 'Grays Harbor: Grays Harbor', 'Humboldt Bay: Humboldt Bay', 'Monterey: Monterey', 'Multnomah: Multnomah Harbor', 'San Diego Bay: San Diego', 'San Pedro Bay: San Pedro', 'Sinclair Inlet: Sinclair', 'Trinidad: Trinidad', 'Umpqua Mouth: Umpqua Mouth', 'Willapa Bay: Willapa Bay']);
    const names = land.of(stands(start('valley'), all.map(p => p.id), 'valley')).places.map(p => p.name); expect(new Set(names).size).toBe(names.length);
  });
  it('a region gives the same before and after, with the town\'s 15 in a hundred taken from the capital', () => {
    const s = start('valley'), up = land.of(stands(s, all.map(p => p.id), 'valley')), sum = (l: Land, region: string, f: (p: string) => number): number => l.places.filter(p => p.region === region).reduce((n, p) => n + f(p.id), 0);
    for (const region of new Set(all.map(p => p.region))) {
      // Each place alone in the hands of one faction, so that its books are those of the place.
      const alone = (l: Land, id: string) => { const p = l.placeById.get(id)!, none = Object.fromEntries(l.places.filter(x => x.kind === 'capital').map(x => [x.key, 'basin' as const])), rest = Object.fromEntries(l.places.filter(x => x.kind === 'town').map(x => [x.key, 'basin' as const])); return books(l, { ...s, armies: [], garrisons: {}, regions: { ...none, ...(p.kind === 'capital' && { [p.key]: 'valley' as const }) }, towns: { ...rest, ...(p.kind === 'town' && { [p.key]: 'valley' as const }) }, economy: { ...s.economy!, taxes: { valley: 'normal', basin: 'normal', southland: 'normal', cascadia: 'normal' } } }, 'valley'); };
      expect(sum(up, region, id => alone(up, id).farms)).toBe(sum(land, region, id => alone(land, id).farms));
      // Coin is rounded down for each place by itself: at most 1 is lost for each new town, beside the 3 its people pay.
      const n = all.filter(p => p.region === region).length, more = sum(up, region, id => alone(up, id).coin) - sum(land, region, id => alone(land, id).coin);
      expect(more).toBeLessThanOrEqual(3 * n); expect(more).toBeGreaterThanOrEqual(3 * n - n);
      expect(up.places.filter(p => p.region === region && p.kind === 'town').reduce((t, p) => t + up.goods.towns.get(p.key)!.share, 0)).toBeLessThan(100);
    }
  });
  it('gives Tallas no tin past the desert: every way still goes through Vegas or Inyo, and whoever holds both shuts it (Eric, Dec 22)', () => {
    const s = start('basin'), ways = (x: CampaignState) => { const l = land.of(x), by = waysBySea(l, x, { from: 'southland', to: 'basin' }), of = (f: SideId) => l.places.filter(p => holderOf(x, p) === f); return of('southland').flatMap(q => { const from = by?.overland(q.hex); return of('basin').filter(p => mined(l, x, p, 'copper')).flatMap(p => from?.(p.hex) ?? []); }); };
    const sold = (x: CampaignState) => offers(land.of(x), x, 'basin', 'tin', 4).filter(o => o.from !== 'basin').map(o => [o.from, o.price, !!o.passage]);
    expect(ways(s)).toEqual([]);
    const some: string[] = [];
    for (const p of all) {
      const x = stands(s, [p.id], 'basin'), tins = ways(x);
      expect(real.trade!.partners(x)).toEqual(real.trade!.partners(s)); expect(real.trade!.roads(x)).toEqual(real.trade!.roads(s)); expect(real.sea!.lanes!(x).some(r => r.used)).toBe(false);
      if (tins.length) some.push(p.id);
      expect(sold(x)).toEqual(sold(s));
      for (const w of tins) expect(w.hexes().slice(w.hexes().lastIndexOf(w.ship[1]!)).some(h => ['vegas', 'inyo'].includes(land.regionOf.get(h)!))).toBe(true);
      const cut = { ...x, regions: { ...x.regions, vegas: 'valley' as const, inyo: 'valley' as const } }; expect(ways(cut)).toEqual([]); expect(sold(cut)).toEqual([]);
    }
    // Both in Almadena's own land, and dearer than the road.
    expect(some).toEqual(['san-diego-bay', 'san-pedro']);
  });
  it('a whole campaign goes on with it for each faction, and a loaded save the same', () => {
    for (const f of FACTIONS) {
      const p = all.find(x => x.home === f) ?? all[0]!, s0 = fed(start(f)), a = s0.armies.find(x => x.faction === f)!, u = a.units.find(x => x.men >= 60 && x.t !== a.units[0]!.t)!;
      const g = new Game(real, { ...put(s0, a.id, { hex: p.hex }), armies: s0.armies.filter(x => x.id === a.id || x.hex !== p.hex).map(x => (x.id === a.id ? { ...x, hex: p.hex } : x)) });
      g.do({ kind: 'found', army: a.id, settlers: [u.id] });
      let h = reload(g.s);
      for (let i = 0; i < 8; i++) {
        while (g.s.battle) g.do(real.settling!(g.s)!.order);
        g.do(end);
        while (h.battle) { const r = real.apply(h, real.settling!(h)!.order); if (!r.ok) throw new Error(r.reason); h = reload(r.state); }
        const r = real.apply(h, end); if (!r.ok) throw new Error(r.reason); h = reload(r.state);
      }
      expect(real.hash(h)).toBe(real.hash(g.s));
    }
  });
});
