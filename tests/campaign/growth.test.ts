// How a city grows (#352): the good turns, the order, what stops it, what a size brings and what it does not, taken places, towns
// in the land of others, and saves. On the real map, because its sizes, men and towns matter.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { idlePlaces, roomOf, slotsOf } from '../../src/campaign/buildings';
import { standing } from '../../src/campaign/built';
import { granary, mostMen } from '../../src/campaign/economy';
import { readLand, sitesOf, type Place } from '../../src/campaign/land';
import { holderOf } from '../../src/campaign/places';
import { BUILD, GROW, GROW_FULL, GROW_TURNS, ROOM } from '../../src/campaign/rules';
import { garrisonSize } from '../../src/campaign/start';
import { FACTIONS, type CampaignState, type CityView, type GrowthView, type TaxLevel } from '../../src/shared/campaign';
import type { FactionCode, SettlementSize } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { armyOf, Game, put, realWorld, reload, warlike } from './world';

warlike('never');
const world = realWorld(), api = createCampaign(world), land = readLand(world), end = { kind: 'endTurn' } as const;
const start = (faction: FactionCode, seed = 1): CampaignState => api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
const named = (name: string): Place => land.places.find(p => p.name === name)!;
const FRESNO = named('Fresno'), YUBA = named('Yuba'), GABRIEL = named('Gabriel'), TRINITY = named('Trinity'), RUBY = named('Ruby');
const econ = (s: CampaignState, c: Partial<NonNullable<CampaignState['economy']>>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const rich = (s: CampaignState, coin = 9000, f = s.player, grain = 900): CampaignState => econ(s, { treasury: { ...s.economy!.treasury, [f]: { coin, grain } } });
const men = (s: CampaignState, p: Place, n: number): CampaignState => econ(s, { men: { ...s.economy!.men, [p.region]: n } });
const tax = (s: CampaignState, level: TaxLevel, f = s.player): CampaignState => econ(s, { taxes: { ...s.economy!.taxes, [f]: level } });
const most = (s: CampaignState, p: Place, level: TaxLevel = 'normal'): number => mostMen(land.of(s), p.region, level);
/** Coin, bread and men for everything, and all the good turns it takes. */
const ready = (s: CampaignState, ...ps: Place[]): CampaignState => econ(ps.reduce((x, p) => men(x, p, most(x, p)), rich(s)), { good: Object.fromEntries(ps.map(p => [p.region, GROW_TURNS])) });
const game = (f: FactionCode = 'valley', ...ps: Place[]): Game => new Game(api, ready(start(f), ...ps));
const grow = (p: Place) => ({ kind: 'grow', place: p.id }) as const, drop = (p: Place) => ({ kind: 'abandon', place: p.id }) as const;
const view = (g: Game, p: Place): GrowthView => api.city(g.s, p.id)!.growth!, city = (g: Game, p: Place): CityView => api.city(g.s, p.id)!;
const coin = (g: Game): number => g.s.economy!.treasury[g.s.player]!.coin, good = (g: Game, p: Place): number => g.s.economy!.good?.[p.region] ?? 0;
const wait = (g: Game, n: number): Game => { for (let i = 0; i < n; i++) { g.s = rich(g.s, coin(g)); g.do(end); } return g; };
const now = (s: CampaignState, p: Place): Place => land.of(s).placeById.get(p.id)!;
const sized = (s: CampaignState, p: Place, size: SettlementSize): CampaignState => econ(s, { sizes: { ...s.economy!.sizes, [p.id]: size } });
const step = (p: Place, size: SettlementSize): readonly [number, number] => GROW[p.kind][size]!;
/** Grows a place by one size, with everything it takes. */
const grown = (g: Game, p: Place): Game => { const size = (now(g.s, p).size! + 1) as SettlementSize; g.s = ready(g.s, p); return wait(g.do(grow(p)), step(p, size)[1]); };
/** A hex of the region, away from its places, where an army can stand. */
const field = (s: CampaignState, p: Place): string => [...land.regionOf].find(([h, r]) => r === p.region && !land.noGround(h) && !land.placeAt.has(h) && !s.armies.some(a => a.hex === h) && !neighbours(h).some(n => land.placeAt.has(n)))![0];
const beside = (s: CampaignState, p: Place): string => neighbours(p.hex).find(h => !land.noGround(h) && !land.placeAt.has(h) && !s.armies.some(a => a.hex === h))!;
/** The first army of a faction walks into a place with nobody in it. */
function take(s: CampaignState, by: FactionCode, p: Place): { s: CampaignState; events: Game['events'] } {
  const { [p.id]: _, ...garrisons } = s.garrisons!, bare = { ...s, garrisons, armies: s.armies.filter(a => a.hex !== p.hex) }, id = armyOf(bare, by).id, g = new Game(api, { ...put(bare, id, { hex: beside(bare, p), left: land.full }), player: by });
  g.do({ kind: 'march', army: id, to: p.hex });
  expect(holderOf(g.s, p)).toBe(by);
  return { s: { ...g.s, player: s.player }, events: g.events };
}
const lines = (g: { events: Game['events'] }): string[] => g.events.filter(e => e.kind === 'works').map(e => e.text);
/** Nobody but the player is on the map, so nobody comes. */
const alone = (g: Game): Game => { g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction === g.s.player) }; return g; };

describe('good turns', () => {
  it('count while men, bread and peace are all there, and one bad turn starts them again', () => {
    const g = alone(new Game(api, rich(men(start('valley'), FRESNO, most(start('valley'), FRESNO)))));
    expect(view(g, FRESNO)).toMatchObject({ size: 3, now: null, good: { turns: 0, of: GROW_TURNS }, wants: [{ want: 'men', ok: true }, { want: 'bread', ok: true }, { want: 'peace', ok: true }] });
    expect(g.no(grow(FRESNO))).toBe(`It takes ${GROW_TURNS} good turns in a row, and the region has had none.`);
    wait(g, 2);
    expect(view(g, FRESNO).good.turns).toBe(2);
    expect(g.no(grow(FRESNO))).toBe(`It takes ${GROW_TURNS} good turns in a row, and the region has had 2.`);
    const most0 = most(g.s, FRESNO), need = Math.ceil((most0 * GROW_FULL.normal) / 100), low = Math.ceil((most0 * GROW_FULL.low) / 100);
    g.s = men(g.s, FRESNO, 10);
    expect(view(g, FRESNO).wants[0]).toEqual({ want: 'men', ok: `The region has 10 men to recruit, and it takes ${need}. At low taxes ${low} are enough.` });
    expect(view(g, FRESNO).next!.ok).toBe(view(g, FRESNO).wants[0]!.ok);
    expect(g.no(grow(FRESNO))).toBe(view(g, FRESNO).wants[0]!.ok);
    wait(g, 1);
    expect(good(g, FRESNO)).toBe(0);
    g.s = men(g.s, FRESNO, most0);
    wait(g, GROW_TURNS + 3);
    expect(view(g, FRESNO)).toMatchObject({ good: { turns: GROW_TURNS, of: GROW_TURNS }, next: { size: 4, ok: true } }); // it counts no further
  });

  it('what the wants say when a turn ends is what is counted, for every region of every faction', () => {
    for (const f of FACTIONS) {
      let s = start(f, 4);
      for (let i = 0; i < 14; i++) {
        // Each faction looks at its own places: the count is the same whoever plays.
        const says = new Map(land.places.filter(p => p.kind === 'capital' && holderOf(s, p) === f).map(p => [p.region, api.city(s, p.id)!.growth!.wants.every(w => w.ok === true)] as const)), was = s;
        const r = api.apply(s, end); if (!r.ok) throw new Error(r.reason);
        s = r.state;
        for (const [region, ok] of says) if (s.regions[region] === f) expect(s.economy!.good?.[region] ?? 0, `${region} ${i}`).toBe(ok ? Math.min(GROW_TURNS, (was.economy!.good?.[region] ?? 0) + 1) : 0);
        if (s.battle) break;
      }
      expect(Object.keys(s.economy!.good!).some(r => s.regions[r] !== f)).toBe(true);
    }
  });

  it('hunger breaks them in the whole realm, and says how much is missing', () => {
    const g = alone(game('valley', FRESNO, YUBA));
    g.s = rich(g.s, 9000, 'valley', 0);
    const units = Array.from({ length: 60 }, (_, i) => ({ id: 5000 + i, t: 'heavy', name: `Foot ${i}`, men: 80 }));
    g.s = { ...g.s, nextId: 9000, garrisons: { ...g.s.garrisons, [GABRIEL.id]: units } };
    const short = api.realm(g.s).missing;
    expect(short).toBeGreaterThan(0);
    for (const p of [FRESNO, YUBA]) expect(g.no(grow(p))).toBe(`Your people are ${short} grain short this turn.`);
    g.do(end);
    expect([good(g, FRESNO), good(g, YUBA)]).toEqual([0, 0]);
  });

  it('an enemy anywhere in the region breaks them there and nowhere else, and he is named', () => {
    const g = game('valley', FRESNO, YUBA), foe = armyOf(g.s, 'basin');
    g.s = put(g.s, foe.id, { hex: field(g.s, FRESNO) });
    expect(api.sight(g.s).has(foe.id)).toBe(true);
    expect(g.no(grow(FRESNO))).toBe(`The ${g.army('basin').name} stands in the region.`);
    expect(view(g, YUBA).next!.ok).toBe(true);
    g.do(end);
    expect(good(g, FRESNO)).toBe(0);
    expect(good(g, YUBA)).toBe(GROW_TURNS);
  });

  it('low taxes need fewer men, and high ones never have enough', () => {
    const s = start('valley'), n = Math.ceil((most(s, FRESNO) * GROW_FULL.low) / 100), g = new Game(api, men(rich(s), FRESNO, n)), at = (t: TaxLevel) => view(new Game(api, tax(g.s, t)), FRESNO).wants[0]!.ok;
    expect([at('low'), at('normal')]).toEqual([true, expect.stringContaining('At low taxes')]);
    for (const p of land.places.filter(x => x.kind === 'capital')) expect(most(s, p, 'high')).toBeLessThan((most(s, p) * GROW_FULL.high) / 100);
    expect(at('high')).toBe(`The region has ${n} men to recruit, and it takes ${Math.ceil((most(s, FRESNO) * GROW_FULL.high) / 100)}. At high taxes it holds no more than ${most(s, FRESNO, 'high')}.`);
    // Low for the moment of the order alone does not help: the turns before it had to be good.
    expect(new Game(api, tax(g.s, 'low')).no(grow(FRESNO))).toBe(`It takes ${GROW_TURNS} good turns in a row, and the region has had none.`);
  });

  it('low taxes let the same city grow turns sooner, also when it gives a unit now and then', () => {
    const when = (level: TaxLevel, every: number): number[] => {
      const g = alone(new Game(api, tax(start('valley'), level))), out: number[] = [];
      for (let t = 1; t <= 30; t++) {
        g.s = rich(g.s);
        if (view(g, FRESNO).next?.ok === true) g.do(grow(FRESNO));
        if (every && t % every === 0) { const o = city(g, FRESNO).offers.find(x => x.ok === true); if (o) g.do({ kind: 'recruit', place: FRESNO.id, t: o.t }); }
        g.do(end);
        if (g.events.some(e => e.works === 'grown' && e.place === FRESNO.id)) out.push(g.s.turn);
      }
      return out;
    };
    const low = when('low', 0), normal = when('normal', 0);
    expect(low).toHaveLength(2); expect(normal).toHaveLength(2);
    expect(low[0]!).toBeLessThan(normal[0]!);
    expect(low[1]!).toBeLessThan(normal[1]! - 3);
    expect(when('high', 0)).toEqual([]);
    expect(when('low', 4).length).toBeGreaterThan(when('normal', 4).length);
  }, 60_000);
});

describe('growing', () => {
  it('takes its coin at once, stands at the start of its turn, and everybody reads the new size', () => {
    const g = alone(game('valley', FRESNO)), [price, turns] = step(FRESNO, 4), was = now(g.s, FRESNO);
    g.do(grow(FRESNO));
    expect(coin(g)).toBe(9000 - price);
    expect(view(g, FRESNO)).toMatchObject({ size: 3, now: { size: 4, turnsLeft: turns }, next: { size: 4, ok: 'Fresno is growing now.' } });
    wait(g, turns - 1);
    expect([view(g, FRESNO).size, view(g, FRESNO).now!.turnsLeft]).toEqual([3, 1]);
    const before = { coin: api.realm(g.s).coin.find(l => l.label === 'Cities')!.amount, men: city(g, FRESNO).men.most, room: api.realm(g.s).room };
    wait(g, 1);
    expect(lines(g)).toEqual(['Fresno has grown to size 4.']);
    expect(g.events.find(e => e.works)).toMatchObject({ kind: 'works', works: 'grown', place: FRESNO.id, hex: FRESNO.hex });
    expect(g.s.economy).not.toHaveProperty('growing');
    expect(g.s.economy!.sizes).toEqual({ [FRESNO.id]: 4 });
    const p = now(g.s, FRESNO), l = land.of(g.s);
    expect(p).toMatchObject({ size: 4, born: 3 });
    expect([l.placeAt.get(p.hex), l.places.find(x => x.id === p.id), l.posts.valley.every(x => l.places.includes(x)), l.water.ports.every(x => !x.town || l.places.includes(x.town))]).toEqual([p, p, true, true]);
    expect(api.places(g.s).get(p.id)!.size).toBe(4);
    expect(view(g, FRESNO)).toMatchObject({ size: 4, now: null, next: { size: 5 } });
    expect(city(g, FRESNO)).toMatchObject({ slots: slotsOf(g.s, p), room: { used: 2, most: ROOM.capital[4] } });
    expect(slotsOf(g.s, p)).toBeGreaterThan(slotsOf(g.s, was));
    expect(garrisonSize(p)).toBeGreaterThan(garrisonSize(was));
    expect(api.realm(g.s).coin.find(x => x.label === 'Cities')!.amount).toBeGreaterThan(before.coin);
    expect(city(g, FRESNO).men.most).toBeGreaterThan(before.men);
    expect(granary(l, g.s, 'valley')).toBeGreaterThan(granary(land, g.s, 'valley'));
  });

  it('every list of places has the new size, those of the posts and the harbors too', () => {
    const s = start('valley'), all = land.places.filter(p => p.size! < 5), l = land.of(econ(s, { sizes: Object.fromEntries(all.map(p => [p.id, (p.size! + 1) as SettlementSize])) }));
    const lists = [l.places, [...l.placeAt.values()], [...l.placeById.values()], ...FACTIONS.map(f => l.posts[f]), l.water.ports.flatMap(x => x.town ?? []), l.water.passages.flatMap(x => x.port.town ?? [])];
    for (const list of lists) for (const p of list) { const was = land.placeById.get(p.id)!; expect(p.size, p.name).toBe(was.size! < 5 ? was.size! + 1 : 5); expect(l.placeById.get(p.id)).toBe(p); }
    expect(l.posts.basin.map(p => p.id)).toEqual(land.posts.basin.map(p => p.id));
    expect(l.water.passages.every(x => l.water.ports.includes(x.port))).toBe(true);
  });

  it('counts already in the turn that begins: a new general without his seat comes to the city that has just become the largest', () => {
    const g = alone(game('valley', FRESNO)), s = econ(g.s, { growing: { [FRESNO.id]: { size: 5, ready: g.s.turn + 1 } } });
    const h = new Game(api, { ...s, regions: { ...s.regions, [GABRIEL.key]: 'basin' }, armies: s.armies.map(a => ({ ...a, units: a.units.filter(u => u.t !== 'general') })), generals: { valley: s.turn + 1, basin: 99, southland: 99, cascadia: 99 } }).do(end);
    expect(h.events.find(e => e.kind === 'general')).toMatchObject({ place: FRESNO.id });
  });

  it('brings what the panel said before, for every place that can grow', () => {
    for (const f of FACTIONS) {
      const s = ready(start(f), ...land.places.filter(p => p.kind === 'capital' && p.home === f));
      for (const p of land.places.filter(x => x.home === f)) {
        const c = api.city(s, p.id)!, n = c.growth!.next;
        if (!n) continue;
        const to = sized(s, p, n.size), big = api.city(to, p.id)!, sum = (v: CityView): number => v.coin.reduce((k, l) => k + l.amount, 0), says = (w: RegExp): number => +(n.does.map(x => w.exec(x)?.[1]).find(Boolean) ?? 0);
        expect(says(/^Brings (\d+) more coin a turn\.$/), p.name).toBe(sum(big) - sum(c));
        expect(says(/^The region holds (\d+) more men\.$/), p.name).toBe(big.men.most - c.men.most);
        expect(says(/^Has room for (\d+) more levels? of buildings\.$/), p.name).toBe(big.room!.most - c.room!.most);
        expect(says(/^Stores (\d+) more grain\.$/), p.name).toBe(api.realm(to).room - api.realm(s).room);
        expect(says(/^Trains (\d+) units at a time\.$/), p.name).toBe(big.slots > c.slots && big.buildings!.slice(0, 3).some(b => b.level) ? big.slots : 0);
        for (const t of n.does) expect(t).toMatch(/^[A-Z][^\u2014]*\.$/);
      }
    }
  });

  it('hands out no buildings and no level of one: what a place began with goes by the size it had then', () => {
    const g = alone(game('valley', FRESNO)), b = standing(g.s, FRESNO);
    grown(g, FRESNO); grown(g, FRESNO);
    expect(now(g.s, FRESNO)).toMatchObject({ size: 5, born: 3 });
    expect(standing(g.s, now(g.s, FRESNO))).toEqual(b);
    expect(g.s.economy!.built ?? {}).not.toHaveProperty(FRESNO.id);
    expect(roomOf(now(g.s, FRESNO))).toBe(ROOM.capital[5]);
    expect(city(g, FRESNO).slots).toBe(3);
    // Now it has room for what a small capital never had.
    g.do({ kind: 'erect', place: FRESNO.id, building: 'barracks' });
    wait(g, BUILD.barracks[1]![1]);
    for (const x of ['stables', 'market', 'market', 'granary', 'granary'] as const) { const n = city(g, FRESNO).buildings!.find(v => v.building === x)!.next!; g.s = rich(g.s); g.do({ kind: 'erect', place: FRESNO.id, building: x }); wait(g, n.turns); }
    expect(city(g, FRESNO).room).toEqual({ used: 8, most: ROOM.capital[5] });
    // A steward who holds it rebuilds a capital of size 3, not one of size 5.
    const s = econ({ ...sized(start('cascadia'), FRESNO, 5) }, { built: { [FRESNO.id]: {} } }), h = new Game(api, s);
    for (let i = 0; i < 16; i++) { h.s = rich(h.s, 8000, 'valley'); h.do(end); }
    expect(standing(h.s, FRESNO)).toEqual({ barracks: 1, range: 1 });
  });

  it('a town of size 1 that grows still has nothing to train in, and its panel does not say otherwise', () => {
    const p = land.places.find(x => x.home === 'valley' && x.kind === 'town' && x.size === 1)!, g = alone(game('valley', p));
    expect(view(g, p).next!.does.some(x => x.startsWith('Trains'))).toBe(false);
    grown(g, p);
    expect(now(g.s, p).size).toBe(2);
    expect(standing(g.s, now(g.s, p))).toEqual({});
    expect(city(g, p).offers.every(o => o.ok !== true)).toBe(true);
  });

  it('is refused in words: a town at 3, a capital at 5, no coin, at work, growing already, not his', () => {
    const g = game('valley', FRESNO, GABRIEL, TRINITY);
    expect(g.no(grow(GABRIEL))).toBe('Gabriel is as large as a city gets.');
    expect(view(g, GABRIEL)).toMatchObject({ size: 5, next: null });
    const town = new Game(api, sized(g.s, TRINITY, 3));
    expect(town.no(grow(TRINITY))).toBe('Trinity is a town, and grows no larger.');
    expect(view(town, TRINITY)).toMatchObject({ size: 3, next: null });
    expect(new Game(api, rich(g.s, 90)).no(grow(FRESNO))).toBe(`It costs ${step(FRESNO, 4)[0]} coin, and you have 90.`);
    const busy = new Game(api, g.s).do({ kind: 'erect', place: FRESNO.id, building: 'market' });
    expect(busy.no(grow(FRESNO))).toBe('Fresno is at work on its market. It can grow after that.');
    g.do(grow(FRESNO));
    expect(g.no(grow(FRESNO))).toBe('Fresno is growing now.');
    expect(g.no({ kind: 'erect', place: FRESNO.id, building: 'market' })).toBe('Fresno is growing, and nothing else goes up there meanwhile.');
    expect(city(g, FRESNO)).toMatchObject({ work: null, room: { used: 2, most: 5 } });
    expect(g.no(grow(RUBY))).toBe('Ruby is not yours.');
    expect(g.no({ kind: 'grow', place: 'capital:nowhere' })).toBe('There is no such place.');
  });

  it('stopped in the same turn the coin comes back, later it does not', () => {
    const g = alone(game('valley', FRESNO)), was = g.s.economy;
    g.do(grow(FRESNO)).do(drop(FRESNO));
    expect(g.s.economy).toEqual(was);
    wait(g.do(grow(FRESNO)), 1);
    const has = coin(g);
    g.do(drop(FRESNO));
    expect(coin(g)).toBe(has);
    expect(g.s.economy).not.toHaveProperty('growing');
    expect(g.no(drop(FRESNO))).toBe('Nothing is going up in Fresno.');
  });

  it('an enemy in the region stops the work for as long as he stands there, and brings no coin back', () => {
    const g = game('valley', FRESNO), turns = step(FRESNO, 4)[1], foe = armyOf(g.s, 'basin').id, camp = field(g.s, FRESNO), home = g.army('basin').hex;
    const night = (hex: string): void => { g.s = put({ ...rich(g.s), garrisons: { ...g.s.garrisons, [FRESNO.id]: Array.from({ length: 12 }, (_, i) => ({ id: 5000 + i, t: 'heavy', name: `Foot ${i}`, men: 80 })) } }, foe, { hex }); g.do(end); };
    g.s = { ...g.s, nextId: 9000 };
    g.do(grow(FRESNO));
    const left = (): number => view(g, FRESNO).now!.turnsLeft;
    night(home); expect(left()).toBe(turns - 1);
    night(camp); night(camp); expect(left()).toBe(turns - 1);
    const has = coin(g); expect(coin(new Game(api, g.s).do(drop(FRESNO)))).toBe(has);
    for (let i = 1; i < turns; i++) night(home);
    expect(now(g.s, FRESNO).size).toBe(4);
    // One who comes in the turn it begins changes nothing yet, or the coin would come back a turn later.
    const h = game('valley', FRESNO).do(grow(FRESNO)); h.s = { ...put(h.s, foe, { hex: camp }), nextId: 9000 }; h.do(end);
    const later = coin(h); expect(coin(new Game(api, h.s).do(drop(FRESNO)))).toBe(later);
  });

  it('`idle` has nothing that grows, and a full city that could grow', () => {
    const g = game('valley', FRESNO);
    expect(api.realm(g.s).idle).toContain(FRESNO.id);
    expect(api.realm(new Game(api, g.s).do(grow(FRESNO)).s).idle).not.toContain(FRESNO.id);
    const full = econ(g.s, { built: { [FRESNO.id]: { barracks: 2, range: 1, stables: 1, market: 1 } } });
    expect(idlePlaces(land, full)).toContain(FRESNO.id);
    expect(idlePlaces(land, econ(full, { good: {} }))).not.toContain(FRESNO.id);
  });
});

describe('a place that is taken', () => {
  it('while it grows loses the work and its coin, and its region counts anew', () => {
    const s = new Game(api, ready(start('valley'), YUBA)).do(grow(YUBA)).s, t = take(s, 'basin', YUBA);
    expect(t.s.economy).not.toHaveProperty('growing');
    expect(t.s.economy!.good?.[YUBA.region]).toBeUndefined();
    expect(t.s.economy!.treasury.valley).toEqual(s.economy!.treasury.valley);
    expect(now(t.s, YUBA).size).toBe(4);
    expect(lines(t)[0]).not.toContain('growth'); // the taker is not told
    // The holder is.
    const mine = start('cascadia'), his: CampaignState = econ({ ...mine, regions: { ...mine.regions, [FRESNO.key]: 'cascadia' }, armies: mine.armies.filter(a => a.faction !== 'cascadia') }, { growing: { [FRESNO.id]: { size: 4, ready: 9 } } }), { [FRESNO.id]: _, ...garrisons } = his.garrisons!;
    const g = new Game(api, put({ ...his, garrisons }, armyOf(his, 'valley').id, { hex: beside(his, FRESNO) })).do(end);
    expect(lines(g)).toEqual(['The sack of Fresno destroys its barracks and range and stops its growth.']);
    expect(g.s.economy).not.toHaveProperty('growing');
  });

  it('after it has grown keeps its size, and its buildings drop by one level', () => {
    const g = alone(game('valley', FRESNO)); grown(g, FRESNO);
    g.s = econ({ ...g.s, armies: [...g.s.armies, armyOf(start('valley'), 'basin')].sort((a, b) => a.id - b.id) }, { built: { [FRESNO.id]: { barracks: 2, range: 1, market: 2 } } });
    const t = take(g.s, 'basin', FRESNO);
    expect(now(t.s, FRESNO).size).toBe(4);
    expect(standing(t.s, now(t.s, FRESNO))).toEqual({ barracks: 1, market: 1 });
    expect(api.places(t.s).get(FRESNO.id)).toMatchObject({ faction: 'basin', size: 4 });
  });

  it('takes the growing towns that fall with it along', () => {
    const p = land.placeById.get(`capital:${TRINITY.region}`)!, s = econ(start('valley'), { growing: { [TRINITY.id]: { size: 3, ready: 9 } } }), t = take(s, 'basin', p);
    expect(holderOf(t.s, TRINITY)).toBe('basin');
    expect(t.s.economy).not.toHaveProperty('growing');
  });
});

describe('towns', () => {
  const p = sitesOf(land).find(x => x.id === 'humboldt-bay')!, id = `town:${p.id}`, with_ = (s: CampaignState, by: FactionCode): CampaignState => ({ ...s, towns: { ...s.towns, [p.id]: by }, founded: { [p.id]: { by, ready: 1 } } });
  const TOWN = (s: CampaignState): Place => land.of(s).placeById.get(id)!;

  it('a founded one grows to 3 and no further, and the region still gives what it gave', () => {
    const g = alone(new Game(api, with_(start(p.home), p.home)));
    const total = (s: CampaignState): number => api.realm(s).coin.filter(l => l.label === 'Land').reduce((n, l) => n + l.amount, 0), was = total(g.s);
    for (const size of [2, 3] as const) {
      const t = TOWN(g.s); grown(g, t);
      expect(TOWN(g.s)).toMatchObject({ size, born: 1, founded: true });
      expect(standing(g.s, TOWN(g.s))).toEqual({});
      expect(api.city(g.s, id)!.room!.most).toBe(ROOM.town[size]);
      expect(api.places(g.s).get(id)).toMatchObject({ size, founded: true });
    }
    g.s = ready(g.s, TOWN(g.s));
    expect(g.no({ kind: 'grow', place: id })).toMatch(/ is a town, and grows no larger\.$/);
    expect(Math.abs(total(g.s) - was)).toBeLessThanOrEqual(1);
  });

  it('one in the land of others grows by the bread and peace of its holder, without good turns to wait for, and never asks for men', () => {
    const f = FACTIONS.find(x => x !== p.home && x !== 'valley')!, g = alone(new Game(api, rich(with_(start(f), f)))), t = TOWN(g.s);
    expect(view(g, t)).toMatchObject({ size: 1, good: { turns: 0, of: 0 }, wants: [{ want: 'bread', ok: true }, { want: 'peace', ok: true }], next: { size: 2, ok: true } });
    expect(view(g, t).next!.does.some(x => x.includes('men'))).toBe(false);
    // Of an army he cannot see he is not told, though it stands in the region.
    const lord = armyOf(start(f), p.home), far = [...land.regionOf].map(([h]) => h).find(h => land.regionOf.get(h) === p.region && !land.noGround(h) && !land.placeAt.has(h) && !api.sight(with0(g.s, { ...lord, hex: h })).has(lord.id));
    expect(far).toBeDefined();
    expect(view(new Game(api, with0(g.s, { ...lord, hex: far! })), t).next!.ok).toBe(true);
    const near = with0(g.s, { ...lord, hex: beside(g.s, t) });
    expect(new Game(api, near).no({ kind: 'grow', place: id })).toBe(`The ${lord.name} stands near the town.`);
    g.do({ kind: 'grow', place: id });
    wait(g, step(t, 2)[1]);
    expect(TOWN(g.s).size).toBe(2);
  });
  const with0 = (s: CampaignState, a: CampaignState['armies'][number]): CampaignState => ({ ...s, armies: [...s.armies, a].sort((x, y) => x.id - y.id) });
});

describe('saves', () => {
  it('one from before any of this plays, with every place as the map has it', () => {
    const s = start('valley'), { economy: _, ...old } = s;
    expect(s.economy).not.toHaveProperty('good');
    expect(api.city(old, FRESNO.id)!.growth).toMatchObject({ size: 3, now: null, good: { turns: 0, of: GROW_TURNS } });
    expect(api.apply(old, end).ok).toBe(true);
    expect(land.of(s)).toBe(land);
  });

  it('one made while a city grows and another has grown plays on exactly the same', () => {
    const a = game('basin', RUBY, named('Lamore')); grown(a, RUBY); a.s = ready(a.s, named('Lamore')); a.do(grow(named('Lamore'))); wait(a, 1);
    const b = new Game(createCampaign(realWorld()), reload(a.s));
    for (let i = 0; i < 9; i++) { if (i === 5) for (const g of [a, b]) g.do({ kind: 'erect', place: RUBY.id, building: 'granary' }); a.do(end); b.do(end); b.s = reload(b.s); expect(b.api.hash(b.s)).toBe(a.api.hash(a.s)); }
    expect([now(a.s, RUBY).size, now(a.s, named('Lamore')).size]).toEqual([5, 4]);
  });

  it('two campaigns of one session know nothing of each other', () => {
    const plain = start('valley'), was = JSON.stringify([...api.places(plain)]), a = sized(plain, FRESNO, 5), b = sized(plain, FRESNO, 4), sizes = (): (number | undefined)[] => [a, plain, b, a].map(s => api.places(s).get(FRESNO.id)!.size);
    expect(sizes()).toEqual([5, 3, 4, 5]);
    expect(JSON.stringify([...api.places(plain)])).toBe(was);
    expect(land.of(a)).toBe(land.of(reload(a)));
    // Many others in between, and it is read anew and says the same.
    const ps = land.places.filter(p => p.size! < 5), first = JSON.stringify(api.city(a, FRESNO.id));
    for (const p of ps) land.of(sized(plain, p, 5));
    expect(sizes()).toEqual([5, 3, 4, 5]);
    expect(JSON.stringify(api.city(a, FRESNO.id))).toBe(first);
    expect(land.of(a).ground).toBe(land.ground);
  });

  it('a campaign in which nobody grows anything holds nothing new but a small count, which changes nothing else', () => {
    warlike('middle');
    const bare = (s: CampaignState): CampaignState => { const { good: _, ...e } = s.economy!; return { ...s, economy: e }; };
    let a = start('southland', 6), b = a;
    for (let i = 0; i < 16; i++) {
      const [x, y] = [api.apply(a, end), api.apply(bare(b), end)];
      if (!x.ok || !y.ok) throw new Error('refused');
      a = x.state; b = y.state;
      expect(api.hash(bare(a))).toBe(api.hash(bare(b)));
      expect(a.economy).not.toHaveProperty('sizes'); expect(a.economy).not.toHaveProperty('growing');
      if (a.battle) break;
    }
    const n = Object.values(a.economy!.good!);
    expect(n.length).toBeGreaterThan(0); expect(n.length).toBeLessThanOrEqual(land.regionIds.length);
    expect(n.every(x => Number.isInteger(x) && x > 0 && x <= GROW_TURNS)).toBe(true);
    expect(JSON.stringify(a.economy!.good).length).toBeLessThan(1200);
    warlike('never');
  });
});
