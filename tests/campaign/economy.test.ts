// Coin, grain and men (#306). On the real map, because the numbers come from its data.
import { describe, expect, it } from 'vitest';
import { TYPES } from '../../src/data/units';
import { createCampaign } from '../../src/campaign';
import { drawn, eats, granary, priced } from '../../src/campaign/economy';
import { readLand } from '../../src/campaign/land';
import { roster, trained } from '../../src/campaign/recruit';
import { COURT_PERCENT, HOARD, START_COIN, TAKEN_MEN_PERCENT } from '../../src/campaign/rules';
import { FACTIONS, type AccountLine, type CampaignState, type CityView, type Economy } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, Game, put, realWorld, reload, warlike } from './world';

warlike('never'); // the accounts and the hunger of a realm nobody attacks: a lost place or battle would change every sum


const world = realWorld(), api = createCampaign(world), land = readLand(world);
const game = (faction: FactionCode, seed = 1): Game => new Game(api, api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }));
const total = (ls: readonly AccountLine[]): number => ls.reduce((n, l) => n + l.amount, 0);
const chest = (g: Game, f = g.s.player) => g.s.economy!.treasury[f]!;
const units = (s: CampaignState, f: FactionCode) => [...s.armies.filter(a => a.faction === f).flatMap(a => a.units), ...land.places.filter(p => (p.kind === 'capital' ? s.regions[p.key] : s.towns[p.key]) === f).flatMap(p => s.garrisons?.[p.id] ?? [])];
const heads = (s: CampaignState, f: FactionCode): number => units(s, f).reduce((n, u) => n + u.men, 0);
const seat = (f: FactionCode): string => land.posts[f][0]!.id;
const with_ = (s: CampaignState, c: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const rich = (s: CampaignState, coin: number, grain = s.economy!.treasury[s.player]!.grain): CampaignState => with_(s, { treasury: { ...s.economy!.treasury, [s.player]: { coin, grain } } });
const best = (c: CityView) => c.offers.find(o => o.turns === 3)!, plain = (c: CityView) => c.offers.find(o => o.turns === 1 && o.ok === true)!;

describe('the accounts', () => {
  it('say exactly what the end of the turn then does, for every faction and tax, hungry or rich', () => {
    for (const faction of FACTIONS) {
      const g = game(faction);
      g.s = { ...g.s, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } }; // a new general brings men who are in no account
      for (let i = 0; i < 12; i++) {
        if (i === 3) g.do({ kind: 'tax', level: 'high' });
        if (i === 6) g.do({ kind: 'tax', level: 'low' });
        if (i === 5) g.s = rich(g.s, 9000, 20);
        const c = api.city(g.s, seat(faction))!, o = c.offers.find(x => x.ok === true);
        if (o) g.do({ kind: 'recruit', place: c.place, t: o.t });
        const r = api.realm(g.s), cities = [...api.places(g.s).values()].filter(p => p.faction === faction).map(p => api.city(g.s, p.id)!), men = heads(g.s, faction);
        expect(r.treasury).toEqual(chest(g));
        // The cities add up to the realm. The court and the trade in metal (#257) belong to no city, and no tax changes them.
        expect(cities.reduce((n, x) => n + total(x.coin), 0)).toBe(r.taxes[r.tax].coin);
        expect(total(r.coin.filter(l => !['Court', 'Metal bought', 'Metal sold'].includes(l.label)))).toBe(r.taxes[r.tax].coin);
        expect(cities.filter(x => x.place.startsWith('capital:')).reduce((n, x) => n + x.men.grows, 0)).toBe(r.taxes[r.tax].men);
        const joins = g.s.economy!.training.filter(t => t.ready === g.s.turn + 1 && api.city(g.s, t.place)).reduce((n, t) => n + (TYPES as unknown as Record<string, { men: number }>)[t.t]!.men, 0);
        const pools = cities.filter(x => x.place.startsWith('capital:')).map(x => [x.place.slice(8), x.men.now + x.men.grows] as const);
        g.do({ kind: 'endTurn' });
        expect(chest(g)).toEqual({ coin: r.treasury.coin + total(r.coin), grain: r.treasury.grain + total(r.grain) });
        expect(heads(g.s, faction)).toBe(men + joins - r.starving);
        for (const [region, n] of pools) expect(g.s.economy!.men[region]).toBe(n);
      }
    }
  });

  it('follow the soil: Tallas grows most of the grain, and Almadena cannot feed what it starts with', () => {
    const farms = FACTIONS.map(f => api.realm(game(f).s).grain.find(l => l.label === 'Farms')!.amount), all = farms.reduce((a, b) => a + b, 0);
    expect(farms[1]! / all).toBeGreaterThan(0.4);
    expect(farms[2]! / all).toBeLessThan(0.07);
    expect(total(api.realm(game('southland').s).grain)).toBeLessThan(0);
  });

  it('a full treasury is soon spent, and grain over the granaries rots', () => {
    const g = game('basin'), full = granary(land, g.s, 'basin');
    g.s = rich(g.s, HOARD + 1000, full);
    const r = api.realm(g.s);
    // Tallas sends for metal first, and the court takes its part of what is left over HOARD.
    const metal = r.coin.find(l => l.label === 'Metal bought')!.amount;
    expect(metal).toBeLessThan(0);
    expect(r.coin.find(l => l.label === 'Court')!.amount).toBe(-Math.floor(((1000 + metal) * COURT_PERCENT) / 100));
    expect(r.grain.find(l => l.label === 'Does not fit')!.amount).toBeLessThan(0);
    g.do({ kind: 'endTurn' });
    expect(chest(g).grain).toBe(full);
    expect(game('basin').no({ kind: 'buyGrain', grain: 5000 })).toMatch(/granaries have room for \d+ more/);
  });

  it('a town brings its share and its mines to whoever holds it, and its region keeps the rest', () => {
    const g = game('southland'), town = land.placeById.get('town:bodie')!, cap = `capital:${town.region}`, sum = (s: CampaignState) => total(api.city(s, cap)!.coin), before = sum(g.s), its = api.city(g.s, town.id)!;
    expect(its.coin.map(l => l.label)).toEqual(['Cities', 'Land', 'Mines']);
    expect(its.coin.find(l => l.label === 'Mines')!.tip).toMatch(/Bodie/);
    const lost = { ...g.s, towns: { ...g.s.towns, bodie: 'basin' as const } };
    expect(sum(lost)).toBe(before);
    expect(api.realm(g.s).taxes.normal.coin - api.realm(lost).taxes.normal.coin).toBe(total(its.coin));
    expect(api.city(lost, town.id)).toBeNull();
  });
});

describe('taxes', () => {
  it('high brings coin and fewer men, low the other way round, and it counts at the end of the turn', () => {
    const g = game('valley'), { taxes, treasury } = api.realm(g.s);
    expect(taxes.low.coin).toBeLessThan(taxes.normal.coin); expect(taxes.normal.coin).toBeLessThan(taxes.high.coin);
    expect(taxes.low.men).toBeGreaterThan(taxes.normal.men); expect(taxes.normal.men).toBeGreaterThan(taxes.high.men);
    g.do({ kind: 'tax', level: 'high' });
    expect(chest(g)).toEqual(treasury);
    expect(g.no({ kind: 'tax', level: 'high' })).toBe('Taxes are high already.');
    g.do({ kind: 'endTurn' });
    expect(chest(g).coin).toBe(START_COIN + taxes.high.coin);
  });
  it('a region full of men slowly loses some to high taxes', () => {
    const g = game('valley'), most = api.city(g.s, seat('valley'))!.men.most;
    g.s = with_(g.s, { men: { ...g.s.economy!.men, [seat('valley').slice(8)]: most } });
    g.do({ kind: 'tax', level: 'high' });
    const { men } = api.city(g.s, seat('valley'))!;
    expect(men.most).toBeLessThan(most); expect(men.grows).toBeLessThan(0);
    g.do({ kind: 'endTurn' });
    expect(api.city(g.s, seat('valley'))!.men.now).toBe(most + men.grows);
  });
});

describe('recruiting', () => {
  it('takes coin and men at once, and the unit joins the garrison when it is trained', () => {
    const g = game('valley'), c = api.city(g.s, seat('valley'))!, o = plain(c);
    g.do({ kind: 'recruit', place: c.place, t: o.t });
    const after = api.city(g.s, c.place)!;
    expect(chest(g).coin).toBe(START_COIN - o.coin);
    expect(after.men.now).toBe(c.men.now - o.men);
    expect(after.training).toMatchObject([{ t: o.t, turnsLeft: 1 }]);
    g.do({ kind: 'endTurn' });
    expect(g.events.find(e => e.kind === 'trained')).toMatchObject({ place: c.place, text: expect.stringMatching(/ready in/) as string });
    expect(g.s.garrisons![c.place]!.at(-1)).toMatchObject({ t: o.t, id: after.training[0]!.id });
    expect(api.city(g.s, c.place)!.training).toEqual([]);
  });

  it('every faction trains only its own, never a general, and offers all of it with a reason why not', () => {
    for (const f of FACTIONS) {
      const g = game(f), cities = land.places.filter(p => p.home === f).map(p => ({ p, c: api.city(g.s, p.id)! }));
      for (const { p, c } of cities) {
        expect(c.offers.map(o => o.t)).toEqual(trained(f)); // its elite last (#359)
        for (const o of c.offers) expect(o.ok === true || o.ok.length > 10).toBe(true);
        const can = new Set(c.offers.filter(o => o.ok === true).map(o => o.t));
        // Barracks in a town train all plain foot (#352). Who trains what is in buildings.test.ts.
        if (p.kind === 'town') { expect(p.size! > 1 || !can.size).toBe(true); expect(c.offers.filter(o => can.has(o.t) && o.turns !== 2)).toEqual([]); }
        else if (p.size! < 4) expect(can.has(best(c).t)).toBe(false);
      }
      expect(api.city(rich(g.s, 5000), seat(f))!.offers.find(o => o.t === best(cities[0]!.c).t)).toMatchObject({ turns: 3, ok: true });
      expect(g.no({ kind: 'recruit', place: seat(f), t: f === 'cascadia' ? 'heavy' : 'warband' })).toMatch(/does not field them/);
      expect(g.no({ kind: 'recruit', place: seat(f === 'valley' ? 'basin' : 'valley'), t: 'skirm' })).toMatch(/is not yours/);
    }
  });

  it('is refused without coin, men, a free slot, or with an enemy at the gate', () => {
    const g = game('valley'), place = seat('valley'), hex = land.placeById.get(place)!.hex, [q, r] = hex.split(',').map(Number) as [number, number], order = { kind: 'recruit', place, t: 'archer' } as const, set = (s: CampaignState) => new Game(api, s);
    expect(set(rich(g.s, 100)).no(order)).toBe('It costs 240 coin, and you have 100.');
    expect(set(with_(g.s, { men: { ...g.s.economy!.men, [place.slice(8)]: 10 } })).no(order)).toBe('It takes 60 men, and the region has 10.');
    expect(set(put(g.s, armyOf(g.s, 'basin').id, { hex: `${q + 1},${r}` })).no(order)).toMatch(/enemy army/);
    const full = set(rich(g.s, 9000));
    for (let i = 0; i < 3; i++) full.do(order);
    expect(full.no(order)).toMatch(/no more at a time/);
    expect(new Set(full.s.economy!.training.map(t => t.name)).size).toBe(3);
  });

  it('stopped in the same turn all comes back, later only the men', () => {
    const g = game('valley'), place = seat('valley'), before = g.s.economy!;
    g.s = rich(g.s, 3000);
    g.do({ kind: 'recruit', place, t: 'rr_horse' }).do({ kind: 'cancel', training: g.s.economy!.training[0]!.id });
    expect(g.s.economy).toEqual({ ...before, treasury: { ...before.treasury, valley: { ...before.treasury.valley, coin: 3000 } } });
    g.do({ kind: 'recruit', place, t: 'rr_horse' }).do({ kind: 'endTurn' });
    const { coin } = chest(g), { now } = api.city(g.s, place)!.men;
    g.do({ kind: 'cancel', training: g.s.economy!.training.find(t => t.place === place)!.id });
    expect(chest(g).coin).toBe(coin);
    expect(api.city(g.s, place)!.men.now).toBe(now + 120);
    expect(g.no({ kind: 'cancel', training: 99999 })).toMatch(/in training/);
  });

  it('losses are made up in a city that trains the type, as far as coin and men go, and the army rests', () => {
    const g = game('valley'), a = g.army('valley'), place = seat('valley'), half = a.units.map(u => ({ ...u, men: u.men / 2 }));
    g.s = rich(put(g.s, a.id, { units: half }), 5000);
    const c = api.city(g.s, place)!, ids = half.map(u => u.id);
    expect(c.refill).toMatchObject({ units: ids, ok: true });
    const some = new Game(api, g.s).do({ kind: 'refill', place, units: ids });
    expect(chest(some).coin).toBe(5000 - c.refill!.coin); // the men of the region do not reach for all of it, and he is told so before
    expect(some.army('valley').units.reduce((n, u, i) => n + u.men - half[i]!.men, 0)).toBe(c.refill!.men);
    expect(api.city(some.s, place)!.men.now).toBeLessThan(5);
    expect(some.army('valley').left).toBe(0);
    g.s = with_(g.s, { men: { ...g.s.economy!.men, [place.slice(8)]: 5000 } });
    const all = api.city(g.s, place)!.refill!;
    g.do({ kind: 'refill', place, units: ids });
    expect(chest(g).coin).toBe(5000 - all.coin);
    expect(all.men).toBe(half.reduce((n, u) => n + u.men, 0));
    expect(g.army('valley').units.map(u => u.men)).toEqual(a.units.map(u => u.men));
    expect(api.city(g.s, place)!.men.now).toBe(5000 - half.reduce((n, u) => n + drawn(u.t, u.men), 0));
    expect(api.city(g.s, place)!.refill).toBeNull();
    expect(g.no({ kind: 'refill', place, units: ids })).toMatch(/has any losses/);
  });

  it('sent home, men can be called up again in land of his own only, and the general stays', () => {
    const g = game('valley'), a = g.army('valley'), region = seat('valley').slice(8), u = a.units.find(x => x.t === 'rr_horse')!, now = g.s.economy!.men[region]!, ate = -api.realm(g.s).grain.find(l => l.label === 'Armies')!.amount;
    expect(g.no({ kind: 'disband', units: [a.units[0]!.id] })).toMatch(/general/);
    const abroad = new Game(api, put(g.s, a.id, { hex: land.map.parts.has('0,0') && land.regionOf.get('0,0') ? '0,0' : a.hex }));
    g.do({ kind: 'disband', units: [u.id] });
    expect(g.s.economy!.men[region]).toBe(Math.max(now, Math.min(api.city(g.s, seat('valley'))!.men.most, now + 120)));
    expect(-api.realm(g.s).grain.find(l => l.label === 'Armies')!.amount).toBe(ate - eats(u));
    const there = land.regionOf.get(abroad.army('valley').hex)!, foreign = { ...abroad.s, regions: { ...abroad.s.regions, [there]: 'basin' as const } }, had = foreign.economy!.men[there];
    expect(new Game(api, foreign).do({ kind: 'disband', units: [u.id] }).s.economy!.men[there]).toBe(had);
  });

  it('a town alone in the region of another trains nobody, and tells nothing of the men there', () => {
    const g = game('valley'), t = land.places.find(p => p.kind === 'town' && p.home === 'basin' && p.size! > 1)!;
    g.s = { ...g.s, towns: { ...g.s.towns, [t.key]: 'valley' } };
    const c = api.city(g.s, t.id)!;
    expect(c.men).toEqual({ now: 0, most: 0, grows: 0 });
    expect(c.offers.every(o => o.ok !== true)).toBe(true);
  });
});

describe('grain', () => {
  it('can be bought at a poor price', () => {
    const g = game('southland'), { price } = api.realm(g.s), { grain } = chest(g);
    g.do({ kind: 'buyGrain', grain: 100 });
    expect(chest(g)).toEqual({ coin: START_COIN - 100 * price.coin / price.grain, grain: grain + 100 });
    expect(g.no({ kind: 'buyGrain', grain: 400 })).toMatch(/costs \d+ coin, and you have/);
    expect(g.no({ kind: 'buyGrain', grain: 1.5 })).toMatch(/whole numbers/);
    // To feed the main army for a turn costs at least a tenth of what the realm brings in.
    expect(armyOf(g.s, 'southland').units.reduce((n, u) => n + eats(u), 0) * price.coin).toBeGreaterThan(api.realm(g.s).taxes.normal.coin / 10);
  });

  it('when it runs out he is told a turn ahead, then men leave every turn until the rest is fed, and never the guard', () => {
    const g = game('southland'), guard = g.army('southland').units[0]!, men = heads(g.s, 'southland');
    g.s = { ...g.s, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } };
    let warned = false, left = 0;
    for (let i = 0; i < 30; i++) {
      const { starving } = api.realm(g.s);
      if (starving) expect(warned, `turn ${g.s.turn}`).toBe(true);
      g.do({ kind: 'endTurn' });
      const said = g.events.filter(e => e.kind === 'hungry');
      if (starving) expect(said[0]!.text).toMatch(new RegExp(`no grain left. ${starving} m[ae]n leave`)); 
      left += starving;
      warned = said.some(e => /runs out at the end of this turn/.test(e.text));
      expect(warned).toBe(api.realm(g.s).starving > 0);
    }
    expect(left).toBeGreaterThan(300);
    expect(heads(g.s, 'southland')).toBe(men - left);
    expect(g.army('southland').units[0]).toEqual(guard);
  });

  it('is the same rule for a faction he does not play', () => {
    // Almadena with nothing to buy grain with: played or not, as many leave as its books say.
    const mine = game('southland'), poor = (s: CampaignState): CampaignState => with_(s, { treasury: { ...s.economy!.treasury, southland: { coin: 0, grain: 0 } } });
    mine.s = poor(mine.s);
    const { starving } = api.realm(mine.s), before = heads(mine.s, 'southland'), other = game('valley');
    mine.do({ kind: 'endTurn' });
    expect(heads(mine.s, 'southland')).toBe(before - starving);
    other.s = poor(other.s);
    other.do({ kind: 'endTurn' });
    // Its steward sends whole units home instead, before anybody starves.
    expect(heads(other.s, 'southland')).toBeLessThan(before);
    expect(units(other.s, 'southland').every(u => u.men === (TYPES as unknown as Record<string, { men: number }>)[u.t]!.men)).toBe(true);
    expect(other.events.every(e => e.kind !== 'hungry')).toBe(true);
  });
});

describe('a place that falls', () => {
  it('takes those in training with it, and few men of the region want to serve the new lord', () => {
    const g = game('valley'), foe = land.places.find(p => p.kind === 'capital' && p.home === 'basin' && p.size! > 3)!, key = foe.key;
    g.s = put({ ...with_(g.s, { training: [{ id: g.s.nextId, place: foe.id, t: 'archer', name: 'Theirs', ready: 9 }], men: { ...g.s.economy!.men, [key]: 200 } }), nextId: g.s.nextId + 1, garrisons: {}, armies: g.s.armies.filter(a => a.faction === 'valley') }, g.army('valley').id, { hex: [...land.map.parts.keys()].find(h => { const [q, r] = foe.hex.split(',').map(Number) as [number, number]; return [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]].some(([x, y]) => h === `${q + x!},${r + y!}`) && api.reach(put(g.s, g.army('valley').id, { hex: h }), g.army('valley').id).size > 0; })! });
    g.do({ kind: 'march', army: g.army('valley').id, to: foe.hex });
    expect(g.s.regions[key]).toBe('valley');
    expect(g.s.economy!.men[key]).toBe(200 * TAKEN_MEN_PERCENT / 100);
    expect(g.s.economy!.training).toEqual([]);
    expect(g.text).not.toMatch(/Theirs|train/);
  });
});

describe('saves and stewards', () => {
  it('a save from before spiral 2 gets the economy of a new campaign for the regions held now', () => {
    const g = game('basin'), { economy, ...old } = reload(g.s);
    expect(api.realm(old)).toEqual(api.realm(g.s));
    expect(api.city(old, seat('basin'))).toEqual(api.city(g.s, seat('basin')));
    const a = api.apply(old, { kind: 'endTurn' }), b = api.apply(g.s, { kind: 'endTurn' });
    expect(a).toEqual(b);
    const taken = { ...old, regions: { ...old.regions, solano: 'basin' as const } };
    expect(api.realm(taken).taxes.normal.coin).toBeGreaterThan(api.realm(old).taxes.normal.coin);
    expect(economy).toBeDefined();
  });

  it('stewards raise a lost main army again, starve nobody, and nothing of it is told', () => {
    const g = game('cascadia'), lost = armyOf(g.s, 'valley'), men = heads(g.s, 'valley');
    g.s = { ...g.s, armies: g.s.armies.filter(a => a !== lost) };
    for (let i = 0; i < 10; i++) {
      g.do({ kind: 'endTurn' });
      for (const e of g.events) if (e.kind !== 'hungry') expect(e.text).not.toMatch(/train|ready|grain|home/i); // his own grain runs out, as he does nothing about it
    }
    expect(heads(g.s, 'valley')).toBeGreaterThan(men - 120);
    expect(g.s.armies.some(a => a.faction === 'valley' && a.units.length >= 7 && a.hex === land.posts.valley[0]!.hex)).toBe(true);
  }, 30_000);

  it('a main army lost on turn 5 is trained again in 3 to 5 turns, whether he had saved or had spent it all', () => {
    for (const f of FACTIONS) for (const saved of [true, false]) {
      const g = game(f), lost = armyOf(g.s, f), near = land.places.filter(p => p.home === f && p.kind === 'capital').sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
      for (let i = 0; i < 4; i++) g.do({ kind: 'endTurn' });
      g.s = { ...g.s, armies: g.s.armies.filter(a => a.id !== lost.id) };
      if (!saved) g.s = rich(g.s, api.realm(g.s).taxes.normal.coin, 100);
      g.do({ kind: 'tax', level: 'high' });
      // One unit for each it had, the dearest first. He buys the grain he needs and spends the rest.
      const list = lost.units.slice(1).map(u => u.t).sort((a, b) => priced(b, 1) - priced(a, 1));
      let turns = 0;
      while (turns < 12) {
        const { grain, treasury, price } = api.realm(g.s), short = -(treasury.grain + grain.filter(l => l.label !== 'Missing').reduce((n, l) => n + l.amount, 0));
        if (short > 0 && treasury.coin >= short * price.coin) g.do({ kind: 'buyGrain', grain: short });
        for (const t of [...list]) { const p = near.find(x => api.city(g.s, x.id)!.offers.some(o => o.t === t && o.ok === true)); if (p) { g.do({ kind: 'recruit', place: p.id, t }); list.splice(list.indexOf(t), 1); } }
        if (!list.length && !g.s.economy!.training.some(t => api.city(g.s, t.place))) break;
        g.do({ kind: 'endTurn' }); turns++;
      }
      console.log(`${f}, ${saved ? 'saved' : 'spent'}: ${turns} turns`);
      expect(turns, f).toBeGreaterThanOrEqual(3); expect(turns, f).toBeLessThanOrEqual(5);
    }
  }, 30_000);
});

describe('a guard that lacks a man', () => {
  it('is filled up for nothing and marches on, and what is told is who will join', () => {
    const s0 = api.newGame({ seed: 1, faction: 'valley', heir: 'tavian' }), a = armyOf(s0, 'valley'), at = land.placeAt.get(a.hex)!, full = a.units.map(u => ({ ...u }));
    const worn = (foot: number): CampaignState => ({ ...put(s0, a.id, { units: full.map((u, i) => ({ ...u, men: u.men - (i === 0 ? 1 : i === 1 ? foot : 0) })) }), garrisons: {}, economy: { ...s0.economy!, men: { ...Object.fromEntries(Object.keys(s0.economy!.men).map(r => [r, 0])), [at.region]: 3 } } }), left = a.left;
    expect(left).toBeGreaterThan(0);
    const only = new Game(api, worn(0)), told = api.city(only.s, at.id)!.refill!;
    expect(told).toMatchObject({ coin: 0, men: 1, ok: true });
    only.do({ kind: 'refill', place: at.id, units: told.units });
    expect(only.text).toBe(`1 man joins the ranks at ${at.name}, for 0 coin.`);
    expect(only.army('valley')).toMatchObject({ left });
    expect(only.army('valley').units[0]!.men).toBe(full[0]!.men);
    // With others in need too: as many as the region has, when no other region has any to send (#439), and then the army rests.
    const both = new Game(api, worn(20)), more = api.city(both.s, at.id)!.refill!, had = both.s.economy!.treasury.valley!.coin, men = (g: Game): number => g.army('valley').units.reduce((n, u) => n + u.men, 0), was = men(both);
    both.do({ kind: 'refill', place: at.id, units: more.units });
    expect(men(both) - was).toBe(more.men);
    expect(had - both.s.economy!.treasury.valley!.coin).toBe(more.coin);
    expect(more.men).toBeLessThan(21);
    expect(both.army('valley').left).toBe(0);
  });
});
