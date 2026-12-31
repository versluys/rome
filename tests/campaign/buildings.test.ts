// Buildings (#352): who trains what, that nobody loses anything on turn 1, building and stopping it, what a capture leaves by
// every way a place changes hands, what the others repair, and saves. On the real map, because its places and harbors matter.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { costOf, typeOf } from '../../src/campaign/armies';
import { idlePlaces, needs } from '../../src/campaign/buildings';
import { levelOf, startOf, standing, workAt } from '../../src/campaign/built';
import { granary } from '../../src/campaign/economy';
import { readLand, sitesOf, type Place } from '../../src/campaign/land';
import { holderOf } from '../../src/campaign/places';
import { roster } from '../../src/campaign/recruit';
import { BUILD, FOUND, GRANARY_MORE, MARKET_PERCENT, ROOM, STEWARD_WAR, TAX, STEWARD_SMITHS } from '../../src/campaign/rules';
import { BUILDINGS, FACTIONS, type Building, type Built, type BuildingView, type CampaignState, type CityView, type Work } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { armyOf, Game, put, realWorld, reload, warlike } from './world';

warlike('never');
const world = realWorld(), api = createCampaign(world), land = readLand(world), end = { kind: 'endTurn' } as const, places = land.places;
const start = (faction: FactionCode, seed = 1): CampaignState => api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
const rich = (s: CampaignState, coin = 9000, f = s.player): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [f]: { coin, grain: 900 } } } });
const game = (f: FactionCode = 'valley', coin = 9000): Game => new Game(api, rich(start(f), coin));
const named = (name: string): Place => places.find(p => p.name === name)!, at = (id: string): Place => land.placeById.get(id)!;
const FRESNO = named('Fresno'), YUBA = named('Yuba'), GABRIEL = named('Gabriel'), TRINITY = named('Trinity'), CORONADO = named('Coronado');
const city = (g: Game, p: Place): Required<CityView> => api.city(g.s, p.id)! as Required<CityView>;
const view = (g: Game, p: Place, b: Building): BuildingView => city(g, p).buildings.find(x => x.building === b)!;
const erect = (p: Place, building: Building) => ({ kind: 'erect', place: p.id, building }) as const, drop = (p: Place) => ({ kind: 'abandon', place: p.id }) as const;
const coin = (g: Game): number => g.s.economy!.treasury[g.s.player]!.coin;
const wait = (g: Game, n: number): Game => { for (let i = 0; i < n; i++) { g.s = rich(g.s, coin(g)); g.do(end); } return g; };
const withBuilt = (s: CampaignState, p: Place, b: Built): CampaignState => ({ ...s, economy: { ...s.economy!, built: { ...s.economy!.built, [p.id]: b } } });
/** The hex next to a place an army can stand in, with nothing in it. */
const beside = (s: CampaignState, p: Place): string => neighbours(p.hex).find(h => !land.noGround(h) && !land.placeAt.has(h) && !s.armies.some(a => a.hex === h))!;
/** The first army of a faction walks into a place with nobody in it. `by` plays for that moment. */
function take(s: CampaignState, by: FactionCode, p: Place): { s: CampaignState; events: Game['events'] } {
  const { [p.id]: _, ...garrisons } = s.garrisons!, bare = { ...s, garrisons, armies: s.armies.filter(a => a.hex !== p.hex) }, id = armyOf(bare, by).id, g = new Game(api, { ...put(bare, id, { hex: beside(bare, p), left: land.full }), player: by });
  g.do({ kind: 'march', army: id, to: p.hex });
  expect(holderOf(g.s, p)).toBe(by);
  return { s: { ...g.s, player: s.player }, events: g.events };
}
const lines = (g: { events: Game['events'] }): string[] => g.events.filter(e => e.kind === 'works' && e.works !== 'first').map(e => e.text);

/** The rule of the day before this one (`bigEnough` and `slotsOf` in recruit.ts), written out. */
const SLOTS_THEN = { capital: [0, 0, 0, 1, 2, 3], town: [0, 0, 1, 1, 1, 1] } as const;
function trainedThen(p: Place, f: FactionCode): string[] {
  const foot = roster(f).filter(t => typeOf(t).cls === 'inf'), best = foot.reduce((a, b) => (typeOf(a).val >= typeOf(b).val ? a : b)), cheap = foot.filter(t => t !== best).reduce((a, b) => (costOf(a).coin <= costOf(b).coin ? a : b));
  if (!SLOTS_THEN[p.kind][p.size!]) return [];
  return p.kind === 'town' ? [cheap] : roster(f).filter(t => p.size! >= 4 || (t !== best && typeOf(t).cls !== 'cav'));
}

describe('at the start', () => {
  it('every place trains at least what it trained before, and as many at a time, whoever holds it', () => {
    expect(places).toHaveLength(138);
    for (const f of FACTIONS) {
      // An older save may have anybody in any place, and counts as the start too.
      const s = start(f), all = { ...rich(s, 90_000), regions: Object.fromEntries(Object.keys(s.regions).map(r => [r, f])), towns: Object.fromEntries(Object.keys(s.towns).map(t => [t, f])), armies: s.armies.filter(a => a.faction === f) };
      const g = new Game(api, { ...all, economy: { ...all.economy!, men: Object.fromEntries(Object.keys(all.regions).map(r => [r, 9000])), stores: Object.fromEntries(places.map(p => [p.id, { bronze: 40 }])) } });
      for (const p of places) {
        const c = city(g, p), now = c.offers.filter(o => o.ok === true).map(o => o.t), then = trainedThen(p, f);
        expect(then.filter(t => !now.includes(t)), `${p.name} for ${f}`).toEqual([]);
        expect(c.slots, p.name).toBe(SLOTS_THEN[p.kind][p.size!]);
        // Only towns gain: all plain foot and not only the cheapest.
        const more = now.filter(t => !then.includes(t));
        if (p.kind === 'capital') expect(more).toEqual([]); else expect(more.every(t => then.length && needs(f, t)[0] === 'barracks' && needs(f, t)[1] === 1)).toBe(true);
      }
    }
  });

  it('nothing is in the state until something is built or taken, and every place has room to build', () => {
    STEWARD_SMITHS.on = false;
    const g = game('southland', 1000);
    for (let i = 0; i < 6; i++) { g.do(end); expect(g.s.economy).not.toHaveProperty('built'); expect(g.s.economy).not.toHaveProperty('works'); }
    for (const p of places) expect(Object.values(startOf(p)).reduce((n, x) => n + x, 0), p.name).toBeLessThan(ROOM[p.kind][p.size!]);
    const old = reload(g.s);
    expect(api.apply(old, end)).toEqual(api.apply(g.s, end));
    STEWARD_SMITHS.on = true;
  });
});

describe('building', () => {
  it('takes its coin at once, stands at the start of its turn, and then trains', () => {
    const g = game(), [price, turns] = BUILD.barracks[1]!, id = FRESNO.id;
    expect(view(g, FRESNO, 'barracks')).toEqual({ building: 'barracks', level: 1, does: 'Trains River Marines.', next: { level: 2, coin: price, turns, does: 'Trains Heavy Infantry too.', ok: true } });
    expect(g.no({ kind: 'recruit', place: id, t: 'heavy' })).toBe('It takes barracks of level 2, and Fresno has level 1.');
    g.do(erect(FRESNO, 'barracks'));
    expect(coin(g)).toBe(9000 - price);
    expect(city(g, FRESNO)).toMatchObject({ work: { building: 'barracks', level: 2, turnsLeft: turns }, room: { used: 3, most: 5 } });
    wait(g, turns - 1);
    expect(view(g, FRESNO, 'barracks').level).toBe(1);
    expect(city(g, FRESNO).work!.turnsLeft).toBe(1);
    wait(g, 1);
    expect(lines(g)).toEqual(['The barracks in Fresno are finished, now level 2.']);
    expect(g.events.find(e => e.kind === 'works')).toMatchObject({ works: 'stands', place: id, hex: FRESNO.hex });
    expect(view(g, FRESNO, 'barracks')).toEqual({ building: 'barracks', level: 2, does: 'Trains Heavy Infantry and River Marines.', next: null, end: 'It goes no higher.' });
    expect(city(g, FRESNO)).toMatchObject({ work: null, room: { used: 3, most: 5 } });
    g.do({ kind: 'recruit', place: id, t: 'heavy' });
    expect(g.no(erect(FRESNO, 'barracks'))).toBe('It goes no higher.');
  });

  it('one at a time in a place, and side by side in others', () => {
    const g = game().do(erect(FRESNO, 'market'));
    expect(g.no(erect(FRESNO, 'granary'))).toBe('Fresno builds one thing at a time, and is at work on its market.');
    expect(g.no(erect(FRESNO, 'market'))).toBe('It is going up now.');
    g.do(erect(YUBA, 'market')).do(erect(TRINITY, 'range'));
    expect(Object.keys(g.s.economy!.works!)).toHaveLength(3);
  });

  it('is refused in words: no coin, no room, an enemy at the gate, not his, nothing to build', () => {
    expect(game('valley', 200).no(erect(FRESNO, 'market'))).toBe(`It costs ${BUILD.market[0]![0]} coin, and you have 200.`);
    const g = game(), full = new Game(api, withBuilt(g.s, FRESNO, { barracks: 2, range: 1, stables: 1, market: 1 }));
    expect(city(full, FRESNO).room).toEqual({ used: 5, most: 5 });
    expect(full.no(erect(FRESNO, 'market'))).toBe('Fresno has no room for more.');
    expect(view(full, FRESNO, 'granary').next!.ok).toBe('Fresno has no room for more.');
    const near = new Game(api, put(g.s, armyOf(g.s, 'basin').id, { hex: beside(g.s, FRESNO) }));
    expect(near.no(erect(FRESNO, 'market'))).toBe('An enemy army stands at the gate.');
    expect(g.no(erect(CORONADO, 'market'))).toBe('Coronado is not yours.');
    expect(g.no({ kind: 'erect', place: 'capital:nowhere', building: 'market' })).toBe('There is no such place.');
    expect(g.no({ kind: 'erect', place: FRESNO.id, building: 'temple' as Building })).toBe('Nobody knows how to build that.');
    expect(g.no(drop(FRESNO))).toBe('Nothing is going up in Fresno.');
  });

  it('what has begun goes on with an enemy at the gate, and nobody trains there meanwhile', () => {
    const g = game().do(erect(FRESNO, 'granary')), foe = armyOf(g.s, 'basin').id, camp = (): void => { g.s = put({ ...g.s, garrisons: { ...g.s.garrisons, [FRESNO.id]: Array.from({ length: 12 }, (_, i) => ({ id: g.s.nextId - 1 - i - 5000, t: 'heavy', name: `Foot ${i}`, men: 80 })) } }, foe, { hex: beside(g.s, FRESNO) }); };
    g.s = { ...g.s, nextId: 9000 };
    for (let i = 0; i < BUILD.granary[0]![1]; i++) { camp(); g.do(end); }
    expect(view(g, FRESNO, 'granary').level).toBe(1);
  });

  it('stopped in the same turn the coin comes back, later it does not', () => {
    const g = game(), was = g.s.economy;
    g.do(erect(FRESNO, 'market')).do(drop(FRESNO));
    expect(g.s.economy).toEqual(was);
    wait(g.do(erect(FRESNO, 'market')), 1);
    const has = coin(g);
    g.do(drop(FRESNO));
    expect(coin(g)).toBe(has);
    expect(g.s.economy).not.toHaveProperty('works');
    expect(view(g, FRESNO, 'market')).toMatchObject({ level: 0, does: '', next: { level: 1, ok: true } });
  });

  it('a town goes no higher than level 1, and one of size 1 trains one at a time once it has something to train in', () => {
    const g = game(), small = places.find(p => p.home === 'valley' && p.kind === 'town' && p.size === 1)!;
    expect(view(g, TRINITY, 'barracks')).toMatchObject({ level: 1, next: null });
    expect(g.no(erect(TRINITY, 'barracks'))).toBe('Trinity is a town, and only a capital builds higher.');
    expect(g.no({ kind: 'recruit', place: TRINITY.id, t: 'heavy' })).toBe('Only a capital can train them.');
    expect(city(g, small)).toMatchObject({ slots: 0, room: { used: 0, most: ROOM.town[1] } });
    expect(g.no({ kind: 'recruit', place: small.id, t: 'archer' })).toBe(`It takes a range, and ${small.name} has none.`);
    for (const b of ['barracks', 'range', 'stables'] as const) {
      const h = wait(game().do(erect(small, b)), BUILD[b][0]![1]);
      expect(city(h, small).slots, b).toBe(1);
      h.s = { ...h.s, economy: { ...h.s.economy!, men: { ...h.s.economy!.men, [small.region]: 500 } } };
      h.do({ kind: 'recruit', place: small.id, t: { barracks: 'rr_marine', range: 'archer', stables: 'rr_horse' }[b] });
      expect(h.no({ kind: 'recruit', place: small.id, t: 'archer' })).toMatch(b === 'range' ? /no more at a time/ : /^It takes a range/);
    }
  });

  it('a founded town begins with nothing and builds like any other of its size', () => {
    const p = sitesOf(land).find(x => x.id === 'humboldt-bay')!, id = `town:${p.id}`, s = start('valley'), g = new Game(api, { ...rich(s), towns: { ...s.towns, [p.id]: 'valley' }, founded: { [p.id]: { by: 'valley', ready: 1 } } }), c = api.city(g.s, id)!;
    expect(FOUND.size).toBe(1);
    expect(c.buildings!.map(b => b.level)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(c.buildings!.find(b => b.building === 'shipyard')!.next).toMatchObject({ level: 1, ok: true });
    g.do({ kind: 'erect', place: id, building: 'market' });
    wait(g, BUILD.market[0]![1]);
    expect(g.s.economy!.built).toEqual({ [id]: { market: 1 } });
    // Taken, it has nothing again, and nothing is left in the state.
    const t = api.apply({ ...put({ ...g.s, armies: g.s.armies.filter(a => a.faction === 'basin') }, armyOf(g.s, 'basin').id, { hex: neighbours(p.hex).find(h => !land.noGround(h) && !land.placeAt.has(h))!, left: land.full }), player: 'basin', garrisons: {} }, { kind: 'march', army: armyOf(g.s, 'basin').id, to: p.hex });
    expect(t.ok && t.state.towns[p.id]).toBe('basin');
    expect(t.ok && t.state.economy).not.toHaveProperty('built');
  });
});

describe('what they do', () => {
  it('names the troops of his own faction', () => {
    const says = (f: FactionCode, p: Place, b: Building): (string | undefined)[] => { const v = view(game(f), p, b); return [v.does, v.next?.does]; };
    expect(says('southland', named('Mojave'), 'barracks')).toEqual(['Trains Palm Shields and Quarry Swords.', 'Trains Sun Axes too.']);
    expect(says('southland', CORONADO, 'stables')).toEqual(['Trains Kiln Riders.', undefined]);
    expect(says('southland', named('Mojave'), 'stables')).toEqual(['', 'Trains Kiln Riders.']);
    expect(says('basin', named('Lamore'), 'stables')).toEqual(['', 'Trains Dust Riders.']);
    expect(says('basin', named('Payette'), 'stables')[0]).toMatch(/Cornel Lances/);
    expect(says('cascadia', named('Hood'), 'range')).toEqual(['Trains Skirmishers and Archers.', undefined]);
    // No level is sold that would do nothing: nobody in Aquilar rides heavy horse. Almadena has no other, and has it from level 1 on.
    expect(view(new Game(api, withBuilt(game().s, FRESNO, { stables: 1 })), FRESNO, 'stables')).toMatchObject({ does: 'Trains Citizen Horse.', next: null });
    expect(view(game('southland'), named('Descanso'), 'stables').next).toMatchObject({ level: 1, does: 'Trains Kiln Riders.' });
    expect(view(new Game(api, withBuilt(game('southland').s, named('Mojave'), { stables: 1 })), named('Mojave'), 'stables')).toMatchObject({ does: 'Trains Kiln Riders.', next: null });
    for (const f of FACTIONS) for (const p of places.filter(x => x.home === f)) for (const b of api.city(start(f), p.id)!.buildings!) for (const t of [b.does, b.next?.does ?? '', b.next && b.next.ok !== true ? b.next.ok : '']) expect(t).toMatch(/^(|[A-Z][^\u2014]*\.)$/);
  });

  it('a market brings what the panel says, at every tax, and the accounts have a line for it', () => {
    const g = wait(game().do(erect(YUBA, 'market')), BUILD.market[0]![1]), c = city(g, YUBA), line = c.coin.find(l => l.label === 'Markets')!, base = c.coin.filter(l => l !== line).reduce((n, l) => n + l.amount, 0);
    expect(Math.abs(line.amount - (base * MARKET_PERCENT[0]) / 100)).toBeLessThan(1.5);
    expect(view(g, YUBA, 'market')).toMatchObject({ level: 1, does: `Brings ${line.amount} more coin a turn.` });
    for (const level of ['low', 'normal', 'high'] as const) {
      const h = new Game(api, { ...g.s, economy: { ...g.s.economy!, taxes: { ...g.s.economy!.taxes, valley: level } } }), r = api.realm(h.s), m = r.coin.find(l => l.label === 'Markets')!.amount;
      expect(Math.abs(m - (line.amount * TAX[level].coin) / 100)).toBeLessThan(2);
      expect(r.taxes[level].coin).toBe(places.filter(p => holderOf(h.s, p) === 'valley').reduce((n, p) => n + api.city(h.s, p.id)!.coin.reduce((k, l) => k + l.amount, 0), 0));
      const was = coin(h), sum = r.coin.reduce((n, l) => n + l.amount, 0);
      h.do(end);
      expect(coin(h)).toBe(was + sum);
    }
  });

  it('a granary stores more, in a town too, and it is gone with the place', () => {
    const g = game(), was = granary(land, g.s, 'valley'), room = api.realm(g.s).room;
    g.s = withBuilt(withBuilt(g.s, FRESNO, { ...startOf(FRESNO), granary: 2 }), TRINITY, { barracks: 1, granary: 1 });
    expect(granary(land, g.s, 'valley')).toBe(was + GRANARY_MORE[0] + GRANARY_MORE[1]);
    expect(api.realm(g.s).room).toBe(room + GRANARY_MORE[0] + GRANARY_MORE[1]);
    expect(view(g, FRESNO, 'granary').does).toBe(`Stores ${GRANARY_MORE[1]} more grain.`);
    expect(view(g, TRINITY, 'granary')).toMatchObject({ does: `Stores ${GRANARY_MORE[0]} more grain.`, next: null });
  });

  it('a shipyard belongs to whoever holds the harbor, the town or else the capital, and lays down one squadron more', () => {
    const slots = (s: CampaignState, id: string): number => api.sea!.harbors(s).find(h => h.id === id)!.slots, g = game('southland'), was = slots(g.s, 'san-diego-bay');
    expect(view(g, CORONADO, 'shipyard').next).toMatchObject({ does: 'Builds 1 more squadron at a time in San Diego Bay.', ok: true });
    wait(g.do(erect(CORONADO, 'shipyard')), BUILD.shipyard[0]![1]);
    expect(slots(g.s, 'san-diego-bay')).toBe(was + 1);
    // Avalon's own harbor is Descanso's and Catalina Harbor is the capital's.
    const h = game('southland'), d = named('Descanso'), a = named('Avalon');
    h.do(erect(d, 'shipyard'));
    expect(view(h, a, 'shipyard').next!.does).toContain('Catalina Harbor');
    // No harbor, no next level: Fresno inland, and Joaquin, whose harbor is the town of Morro's.
    const v = game();
    for (const p of [FRESNO, named('Joaquin'), TRINITY]) { expect(view(v, p, 'shipyard')).toEqual({ building: 'shipyard', level: 0, does: '', next: null, end: `${p.name} has no harbor.` }); expect(v.no(erect(p, 'shipyard'))).toBe(`${p.name} has no harbor.`); }
    expect(view(v, named('Morro'), 'shipyard').next!.level).toBe(1);
  });

  it('the shipyard of a capital has nothing to do once a town is founded at its harbor', () => {
    const s = start('cascadia'), p = sitesOf(land).find(x => x.id === 'multnomah')!, m = at(`capital:${p.region}`), own = new Game(api, withBuilt(rich(s), m, { ...startOf(m), shipyard: 1 }));
    const slots = (g: Game): number => api.sea!.harbors(g.s).find(h => h.id === p.id)!.slots, was = slots(own);
    expect(view(own, m, 'shipyard')).toMatchObject({ does: `Builds 1 more squadron at a time in ${p.name}.`, next: null });
    const g = new Game(api, { ...own.s, towns: { ...own.s.towns, [p.id]: 'cascadia' }, founded: { [p.id]: { by: 'cascadia', ready: 1 } } });
    expect(slots(g)).toBe(was - 1);
    expect(view(g, m, 'shipyard')).toMatchObject({ level: 1, does: 'Its harbor belongs to a town now.', next: null });
  });

  it('losses are made up where the type is trained, and the guard in any capital', () => {
    const g = game(), a = g.army('valley'), general = a.units.find(u => typeOf(u.t).cls === 'cap')!, worn = a.units.filter(u => u === general || u.t === 'heavy').map(u => ({ ...u, men: Math.ceil(u.men / 2) }));
    g.s = withBuilt(put(g.s, a.id, { hex: FRESNO.hex, units: worn }), FRESNO, { range: 1 });
    expect(city(g, FRESNO).refill).toMatchObject({ ok: true, units: [general.id] });
    expect(g.no({ kind: 'refill', place: FRESNO.id, units: [worn.find(u => u.t === 'heavy')!.id] })).toBe('It takes barracks of level 2, and Fresno has none.');
    g.s = withBuilt(g.s, FRESNO, { barracks: 2 });
    expect(city(g, FRESNO).refill!.units).toHaveLength(worn.length);
  });

  it('`idle` lists the places where something could begin now, the largest first', () => {
    const g = game(), all = api.realm(g.s).idle!;
    expect(all[0]).toBe(GABRIEL.id);
    expect(all).toHaveLength(places.filter(p => p.home === 'valley').length);
    expect(all.map(id => at(id).size!)).toEqual(all.map(id => at(id).size!).sort((a, b) => b - a));
    g.do(erect(GABRIEL, 'market'));
    expect(api.realm(g.s).idle).toEqual(all.slice(1));
    expect(api.realm(rich(g.s, 100)).idle).toEqual([]);
    const near = put(g.s, armyOf(g.s, 'basin').id, { hex: beside(g.s, FRESNO) });
    expect(api.realm(near).idle).not.toContain(FRESNO.id);
    expect(api.realm(near).idle).toEqual(idlePlaces(land, near));
  });

  it('the forces and the trade views know nothing of them', () => {
    const g = game(), was = [api.forces!(g.s), api.trade!.roads(g.s), api.trade!.partners(g.s), api.trade!.idle(g.s)];
    g.s = withBuilt({ ...g.s, economy: { ...g.s.economy!, works: { [YUBA.id]: { building: 'market', level: 1, ready: 3 } } } }, FRESNO, { market: 2 });
    expect([api.forces!(g.s), api.trade!.roads(g.s), api.trade!.partners(g.s), api.trade!.idle(g.s)]).toEqual(was);
  });
});

describe('a place that is taken', () => {
  const MARKET: Work = { building: 'market', level: 1, ready: 9 }, busy = (s: CampaignState, p: Place, w = MARKET): CampaignState => ({ ...s, economy: { ...s.economy!, works: { ...s.economy!.works, [p.id]: w } } });

  it('has every building a level lower, and what was going up is lost with its coin', () => {
    const t = take(busy(start('valley'), YUBA), 'basin', YUBA);
    expect(standing(t.s, YUBA)).toEqual({ barracks: 1, stables: 1 });
    expect(workAt(t.s, YUBA)).toBeUndefined();
    expect(t.s.economy!.treasury.valley!.coin).toBe(start('valley').economy!.treasury.valley!.coin);
    // The taker is not told that something was going up.
    expect(lines(t)).toEqual(['The sack of Yuba destroys its range and leaves its barracks and stables a level lower. Empire lost buildings too.']);
  });

  it('twice has nothing left, also when the second time he takes it back himself, and it never goes below nothing', () => {
    const once = take(start('valley'), 'basin', YUBA).s, back = take(once, 'valley', YUBA), more = take(back.s, 'basin', YUBA);
    expect(standing(back.s, YUBA)).toEqual({});
    expect(lines(back)).toEqual(['The sack of Yuba destroys its barracks and stables.']);
    expect(standing(more.s, YUBA)).toEqual({});
    expect(lines(more)).toEqual([]);
    const g = new Game(api, rich(back.s));
    expect(city(g, YUBA).slots).toBe(2);
    expect(city(g, YUBA).offers.every(o => o.ok !== true)).toBe(true);
    // Built up again as it was, nothing of it is left in the state.
    for (const b of ['barracks', 'range', 'stables', 'barracks', 'stables'] as const) { const n = view(g, YUBA, b).next; if (!n) continue; g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction === 'valley') }; g.do(erect(YUBA, b)); wait(g, n.turns); }
    expect(standing(g.s, YUBA)).toEqual({ barracks: 2, range: 1, stables: 1 });
  });

  it('takes the towns that fall with it along, in one line', () => {
    const t = take(withBuilt(start('valley'), TRINITY, { barracks: 1, market: 1 }), 'basin', at(`capital:${TRINITY.region}`));
    expect(holderOf(t.s, TRINITY)).toBe('basin');
    expect(standing(t.s, TRINITY)).toEqual({});
    expect(lines(t)).toHaveLength(1);
    expect(lines(t)[0]).toMatch(/^The sack of .* Trinity and Bluff lost buildings too\.$/);
    expect(t.events.find(e => e.kind === 'works')?.also?.map(id => at(id).name)).toEqual(['Trinity', 'Bluff']);
  });

  it('tells the player what he lost when it was his, once for a place, and says nothing of wars between others', () => {
    // A steward's army walks into Fresno in its own turn. It was his own, so it goes there.
    const s = busy(start('cascadia'), FRESNO), mine: CampaignState = { ...s, regions: { ...s.regions, [FRESNO.key]: 'cascadia' }, armies: s.armies.filter(a => a.faction !== 'cascadia') }, foe = armyOf(mine, 'valley').id, { [FRESNO.id]: _, ...garrisons } = mine.garrisons!;
    const g = new Game(api, put({ ...mine, garrisons }, foe, { hex: beside(mine, FRESNO) })).do(end);
    expect(holderOf(g.s, FRESNO)).toBe('valley');
    expect(lines(g)).toEqual(['The sack of Fresno destroys its barracks and range and ends the work on its market.']);
    expect(standing(g.s, FRESNO)).toEqual({});
    const h = new Game(api, put({ ...mine, player: 'southland', garrisons, economy: { ...mine.economy!, works: { [FRESNO.id]: MARKET } } }, foe, { hex: beside(mine, FRESNO) })).do(end);
    expect(holderOf(h.s, FRESNO)).toBe('valley');
    expect(standing(h.s, FRESNO)).toEqual({});
    expect(lines(h)).toEqual([]);
  });

  it('a garrison that is beaten loses the place and its buildings in the same way', () => {
    const s = start('valley'), a = armyOf(s, 'valley'), p = named('Lassen'), g = new Game(api, put({ ...s, armies: s.armies.filter(x => x.hex !== p.hex) }, a.id, { hex: beside(s, p) })).do({ kind: 'march', army: a.id, to: p.hex });
    expect(g.s.battle?.place).toBe(p.id);
    g.fight(0, [0.9, 0]);
    expect(holderOf(g.s, p)).toBe('valley');
    expect(standing(g.s, p)).toEqual({ barracks: 1, stables: 1 });
    expect(lines(g)).toHaveLength(1);
  });

  it('no place ever changes hands without it: ten years of wars, by march, battle and with a capital', () => {
    warlike('fierce');
    let changed = 0;
    for (const [f, seed] of [['cascadia', 3], ['basin', 5], ['valley', 8]] as const) {
      const g = new Game(api, start(f, seed));
      for (let i = 0; i < 40; i++) {
        const was = g.s;
        g.do(end);
        while (g.s.battle) { const mid = g.s, r = api.apply(g.s, api.settling!(g.s)!.order); if (!r.ok) throw new Error(r.reason); g.s = r.state; compare(mid, g.s); }
        compare(was, g.s);
      }
    }
    function compare(a: CampaignState, b: CampaignState): void {
      for (const p of places) {
        if (holderOf(a, p) === holderOf(b, p)) continue;
        changed++;
        expect(workAt(b, p), p.name).toBeUndefined();
        for (const x of BUILDINGS) { const w = workAt(a, p), had = w?.building === x && w.ready <= b.turn ? w.level : levelOf(a, p, x); expect(levelOf(b, p, x), `${p.name} ${x}`).toBeLessThanOrEqual(Math.max(0, had - 1)); }
      }
    }
    warlike('never');
    expect(STEWARD_WAR.looks).toBe(0);
    expect(changed).toBeGreaterThan(20);
  }, 60_000);
});

describe('the other factions', () => {
  it('build up again what a capital of theirs began with, one work a turn, and nothing else', () => {
    STEWARD_SMITHS.on = false; // what they build besides is in metals.test.ts
    const p = named('Groom'), sacked = withBuilt(withBuilt(start('valley'), p, {}), named('Ruby'), { barracks: 1 }), g = new Game(api, rich(sacked, 9000, 'basin')), seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const before = Object.keys(g.s.economy!.works ?? {}).length;
      g.s = rich(g.s, 6000, 'basin'); g.do(end);
      expect(Object.keys(g.s.economy!.works ?? {}).length).toBeLessThanOrEqual(before + 1);
      for (const [id, w] of Object.entries(g.s.economy!.works ?? {})) { expect(startOf(at(id))[w.building] ?? 0).toBeGreaterThanOrEqual(w.level); seen.add(id); }
    }
    expect([...seen].sort()).toEqual([named('Groom').id, named('Ruby').id].sort());
    expect(g.s.economy).not.toHaveProperty('built'); // all as it was
    STEWARD_SMITHS.on = true;
  });
  it('but not with coin that their men and their bread need', () => {
    const g = new Game(api, rich(withBuilt(start('valley'), named('Groom'), {}), 700, 'basin'));
    g.do(end);
    expect(g.s.economy).not.toHaveProperty('works');
  });
});

describe('saves', () => {
  it('one made in the middle plays on exactly the same', () => {
    const a = game('basin').do(erect(named('Groom'), 'market')).do(erect(named('Lamore'), 'stables')); wait(a, 1);
    const b = new Game(createCampaign(realWorld()), reload(a.s));
    for (let i = 0; i < 8; i++) { if (i === 4) for (const g of [a, b]) g.do(erect(named('Ruby'), 'granary')); a.do(end); b.do(end); b.s = reload(b.s); expect(b.api.hash(b.s)).toBe(a.api.hash(a.s)); }
    expect(standing(a.s, named('Groom')).market).toBe(1);
  });
  it('one from before buildings, or from before the economy, counts as the start', () => {
    const { economy: _, ...old } = start('valley');
    expect(api.city(old, FRESNO.id)!.buildings!.map(b => b.level)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(api.realm(old).idle).toBeDefined();
    expect(api.apply(old, erect(FRESNO, 'market')).ok).toBe(true);
  });
});
