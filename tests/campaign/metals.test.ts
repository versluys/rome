// Foundries, forges and better arms (#359): who begins with what, what smiths make and why they stand still, arming men, what
// arms are worth where armies are compared, iron and finished pieces on the road, what stewards do, and saves. On the real map.
import type { SideId } from '../../src/shared/campaign';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { costOf, farBigger, strongest, typeOf } from '../../src/campaign/armies';
import { levelOf, startOf, standing } from '../../src/campaign/built';
import { caravansOf, goalsFor, offers, tradeTurn } from '../../src/campaign/caravans';
import { kitFor, menFor } from '../../src/campaign/kit';
import { readLand, type Place } from '../../src/campaign/land';
import { fieldsBronze, mined, pitsOf, spoils, storeOf, withStores, workAll } from '../../src/campaign/metal';
import { BATCH, FORGE_LEAVES, FORGE_MAKES, FOUNDRY_BATCHES, KIT_COIN, KIT_KEEPS, KIT_PLATED, KIT_WORTH, START_MINED, STEWARD_SMITHS, STORE_MOST, WARES } from '../../src/campaign/rules';
import { chances, strength } from '../../src/campaign/settle';
import { FACTIONS, type Built, type CampaignArmy, type CampaignState, type CampaignUnit, type Economy, type Goods } from '../../src/shared/campaign';
import type { Kit } from '../../src/shared/battle';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours, stepCost } from '../../src/shared/march';
import { armyOf, Game, put, realWorld, reload, warlike } from './world';

warlike('never');
const world = realWorld(), api = createCampaign(world), land = readLand(world), end = { kind: 'endTurn' } as const, places = land.places;
const start = (faction: FactionCode, seed = 1): CampaignState => api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
const eco = (s: CampaignState, e: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...e } });
const rich = (s: CampaignState, coin = 9000, f = s.player): CampaignState => eco(s, { treasury: { ...s.economy!.treasury, [f]: { coin, grain: 900 } } });
const named = (name: string): Place => places.find(p => p.name === name)!, seat = (f: SideId): Place => places.find(p => p.seat && p.home === f)!;
/** Only these stores in the whole campaign, and these buildings on top of the start. One iron lies far away in the hands of others, as in any campaign since there are forges. */
const lay = (s: CampaignState, stores: Record<string, Goods>, built: Record<string, Built> = {}): CampaignState => { const far = named(s.player === 'cascadia' ? 'Gabriel' : 'Rainier').id, all = { ...s.economy!.built, ...built }; return eco(s, { stores: { ...stores, [far]: { iron: 1, ...stores[far] } }, ...(Object.keys(all).length && { built: all }) }); };
const game = (f: FactionCode, stores: Record<string, Goods>, built: Record<string, Built> = {}): Game => new Game(api, lay(rich(start(f)), stores, built));
const store = (g: { s: CampaignState }, p: Place): Goods => storeOf(g.s, p.id), smith = (g: Game, p: Place, b: 'foundry' | 'forge') => api.city(g.s, p.id)!.smiths?.find(x => x.building === b);
/** An army of the player in one of his places, with these units and nobody else inside. */
function camp(g: Game, p: Place, ts: readonly (readonly [string, Kit?, number?])[]): Game {
  const { [p.id]: _, ...garrisons } = g.s.garrisons!, id = g.army(g.s.player).id, n = g.s.nextId, units = ts.map(([t, kit, men], i): CampaignUnit => ({ id: n + i, t, name: `${t} ${i}`, men: men ?? typeOf(t).men, ...(kit && { kit }) }));
  g.s = put({ ...g.s, nextId: n + units.length, garrisons }, id, { hex: p.hex, units });
  return g;
}
const ids = (g: Game): number[] => g.army(g.s.player).units.map(u => u.id), arm = (p: Place, units: readonly number[], kit: Kit = { arms: true }) => ({ kind: 'equip', place: p.id, units, kit }) as const;
const CORONADO = seat('southland'), FRESNO = named('Fresno'), GABRIEL = seat('valley'), PAYETTE = seat('basin');

describe('at the start', () => {
  it('a foundry stands where metal of a people that needs bronze is mined, a forge at the seat of Almadena, and there is room for both', () => {
    for (const p of places) {
      const smelts = p.kind === 'capital' && fieldsBronze(p.home) && pitsOf(land).some(m => m.capital === p && m.metal !== 'iron');
      expect(startOf(p).foundry ?? 0, p.name).toBe(smelts ? 1 : 0);
      expect(startOf(p).forge ?? 0, p.name).toBe(p === CORONADO ? 1 : 0);
    }
    expect(places.filter(p => startOf(p).foundry).map(p => p.home).sort()).toEqual(['basin', 'basin', 'basin', 'basin', 'basin', 'basin', 'southland', 'southland', 'southland', 'southland']);
    for (const f of FACTIONS) for (const p of places.filter(x => x.home === f)) { const { used, most } = api.city(start(f), p.id)!.room!; expect(used, p.name).toBeLessThan(most); }
  });
  it('three turns of iron lie at the mines, and every faction digs some', () => {
    const s = start('valley');
    for (const m of pitsOf(land).filter(x => x.metal === 'iron')) expect(storeOf(s, m.capital.id).iron).toBe(Math.min(STORE_MOST, mined(land, s, m.capital, 'iron') * START_MINED));
    const all = FACTIONS.map(f => places.filter(p => p.home === f).reduce((n, p) => n + mined(land, s, p, 'iron'), 0));
    expect(Object.fromEntries(FACTIONS.map((f, i) => [f, all[i]]))).toEqual({ valley: 6, basin: 14, southland: 16, cascadia: 2 });
  });
  it('every place a load of tin or copper can be sent to has a foundry, also when others have lost theirs', () => {
    for (const f of ['basin', 'southland'] as const) {
      const s = start(f), goals = goalsFor(land, s, f, f === 'basin' ? 'tin' : 'copper');
      expect(goals.length).toBe(places.filter(p => p.home === f && startOf(p).foundry).length);
      const one = eco(s, { built: { [goals[0]!.id]: { barracks: 1 } } });
      expect(goalsFor(land, one, f, f === 'basin' ? 'tin' : 'copper')).toEqual(goals.slice(1));
    }
  });
});

describe('a foundry', () => {
  it('is what bronze takes: without one the metals lie still, and the panel promises what comes', () => {
    const p = named('Groom'), metal = { copper: 12, tin: 4 };
    for (const [built, bronze] of [[{}, 0], [{ foundry: 1 }, 16]] as const) {
      const g = game('basin', { [p.id]: metal }, Object.fromEntries(places.filter(x => startOf(x).foundry).map(x => [x.id, x === p ? built : { range: 1 }]))), told = api.city(g.s, p.id)!.stores!, change = (k: string): number => told.find(x => x.good === k)?.change ?? 0;
      expect(smith(g, p, 'foundry')?.makes.bronze ?? 0).toBe(bronze);
      const was = store(g, p);
      g.do(end);
      expect((store(g, p).bronze ?? 0)).toBe(bronze);
      for (const k of ['copper', 'tin', 'iron', 'bronze'] as const) expect((store(g, p)[k] ?? 0) - (was[k] ?? 0), k).toBe(change(k));
    }
  });
  it('makes 16 a turn, and 32 with the second level, as far as metal and room go', () => {
    const p = named('Groom'), on = (level: 1 | 2, has: Goods): Goods => storeOf(workAll(land, lay(start('basin'), { [p.id]: has }, { [p.id]: { foundry: level } })).s, p.id);
    expect(on(1, { copper: 30, tin: 10 }).bronze).toBe(FOUNDRY_BATCHES[0] * BATCH.bronze);
    expect(on(2, { copper: 30, tin: 10 }).bronze).toBe(FOUNDRY_BATCHES[1] * BATCH.bronze);
    expect(on(2, { copper: 30, tin: 10, bronze: 30 }).bronze).toBe(38);
    expect(on(1, { copper: 30, bronze: 5 }).bronze).toBe(5);
  });
  it('takes metal from the cities it is joined to, after each has used its own, and says what it lacks', () => {
    const p = named('Payette'), q = named('Palouse'), g = game('basin', { [p.id]: { copper: 9 }, [q.id]: { tin: 3 } }, { [q.id]: { range: 1 } });
    g.s = workAll(land, g.s).s;
    // Palouse has no foundry now. Another that can draw on it makes the bronze, wherever the copper lies.
    expect(places.filter(x => x.home === 'basin').reduce((n, x) => n + (store(g, x).bronze ?? 0), 0)).toBe(12);
    expect(store(g, q).tin).toBeUndefined();
    const dry = game('basin', {});
    expect(smith(dry, p, 'foundry')).toMatchObject({ makes: {}, uses: {}, why: 'It takes 1 tin for 4 bronze, and Payette can draw on none.' });
  });
});

describe('a forge', () => {
  /** What a turn of smiths leaves with Fresno's forge, Aquilar having no bronze to save. */
  const on = (level: 1 | 2, has: Goods): Goods => storeOf(workAll(land, lay(start('valley'), { [FRESNO.id]: has }, { [FRESNO.id]: { forge: level } }), 'valley').s, FRESNO.id);
  it('makes arms of iron, and with the second level armor of iron and bronze, each time what there is less of', () => {
    expect(on(1, { iron: 20, bronze: 20 })).toMatchObject({ arms: FORGE_MAKES[0], bronze: 20 });
    expect(on(2, { iron: 20, bronze: 20 })).toMatchObject({ arms: 5, armor: 5, bronze: 15 });
    expect(on(2, { iron: 20, bronze: 20, arms: 6 })).toMatchObject({ arms: 8, armor: 8 });
    expect(on(2, { iron: 20 }).arms).toBe(FORGE_MAKES[1]);
    expect(on(2, { iron: 20, bronze: 20, arms: 40 })).toMatchObject({ arms: 40, armor: 10 });
  });
  it('takes no more iron than there is, over all his joined cities', () => {
    const g = game('valley', { [GABRIEL.id]: { iron: 4 } }, { [FRESNO.id]: { forge: 1 } }), dug = mined(land, g.s, named('Shasta'), 'iron');
    expect(smith(g, FRESNO, 'forge')).toEqual({ building: 'forge', makes: { arms: 6 }, uses: { iron: 6 } });
    g.do(end);
    expect(store(g, FRESNO).arms).toBe(6);
    expect((store(g, GABRIEL).iron ?? 0) + (store(g, named('Shasta')).iron ?? 0)).toBe(4 + dug - 6);
  });
  it('of Morivik makes fewer pieces, and two out of each iron, and tells so', () => {
    const p = seat('cascadia'), at = (iron: number, level: 1 | 2, bronze = 0): Game => game('cascadia', { [p.id]: { iron, bronze } }, { [p.id]: { forge: level } }), dug = mined(land, start('cascadia'), named('Multnomah'), 'iron');
    expect(smith(at(9, 1), p, 'forge')).toEqual({ building: 'forge', makes: { arms: 4 }, uses: { iron: 2 } });
    expect(smith(at(9, 2, 20), p, 'forge')).toEqual({ building: 'forge', makes: { arms: 4, armor: 3 }, uses: { iron: 4, bronze: 3 } });
    // One iron is enough for two, and an odd piece costs a whole one.
    const g = at(1, 2), before = smith(g, p, 'forge')!;
    expect(before).toEqual({ building: 'forge', makes: { arms: 2 * (1 + dug) }, uses: { iron: 1 + dug }, why: 'It takes bronze for armor, and there is none.' });
    g.do(end); expect(store(g, p)).toEqual({ arms: 6 });
    expect(api.city(at(0, 1).s, p.id)!.buildings!.find(b => b.building === 'forge')!.does).toBe('Makes arms of iron, up to 4 arms a turn.');
    // The same forge in other hands works as theirs do.
    const s = at(9, 1).s, taken = { ...s, regions: { ...s.regions, [p.region]: 'basin' as const } };
    expect(workAll(land, taken, 'basin').shops.get(p.id)!.find(x => x.building === 'forge')!.makes).toEqual({ arms: FORGE_MAKES[0] });
  });
  it('leaves the bronze that men need, and says why it stands still', () => {
    const p = CORONADO, at = (has: Goods, level: 1 | 2 = 2, extra: Record<string, Built> = {}): ReturnType<typeof smith> => smith(new Game(api, lay(start('southland'), { [p.id]: has }, { [p.id]: { forge: level }, ...extra })), p, 'forge');
    expect(at({ iron: 9, bronze: FORGE_LEAVES })).toMatchObject({ makes: { arms: 10 }, why: 'There is no bronze to spare for armor. The last 16 are for your men.' });
    expect(at({ iron: 9, bronze: FORGE_LEAVES + 3 })).toMatchObject({ makes: { arms: 7, armor: 3 }, uses: { iron: 10, bronze: 3 } });
    expect(at({ arms: 40 }, 1)).toMatchObject({ makes: {}, why: 'Coronado has 40 arms, and no room for more.' });
    const cut = game('valley', {}, { [FRESNO.id]: { forge: 1 } });
    cut.s = { ...cut.s, regions: { ...cut.s.regions, [named('Shasta').region]: 'basin' } };
    expect(smith(cut, FRESNO, 'forge')).toMatchObject({ makes: {}, uses: {}, why: 'It takes iron, and Fresno can draw on none.' });
  });
  it('tells in the panel what it would do, and costs what the rules say', () => {
    const g = game('valley', {}), b = api.city(g.s, FRESNO.id)!.buildings!;
    expect(b.find(x => x.building === 'forge')!.next!.does).toBe('Makes arms of iron, up to 6 arms a turn.');
    expect(b.find(x => x.building === 'foundry')!.next!.does).toBe('Makes up to 16 bronze a turn out of copper and tin.');
    g.do({ kind: 'erect', place: FRESNO.id, building: 'forge' });
    for (let i = 0; i < 3; i++) { g.s = rich(g.s); g.do(end); }
    expect(api.city(g.s, FRESNO.id)!.buildings!.find(x => x.building === 'forge')).toMatchObject({ level: 1, next: { level: 2, does: 'Makes armor of iron and bronze too, up to 10 pieces a turn.' } });
  });
});

describe('arming men', () => {
  it('counts one piece for 10 on foot or 5 riders, and armor twice where the horse wears it', () => {
    for (const f of FACTIONS) for (const { t } of armyOf(start(f), f).units) {
      const ty = typeOf(t), n = Math.ceil(ty.men / (ty.mounted ? 5 : 10));
      expect(kitFor(t, ty.men, 'arms'), t).toBe(n);
      const horse = ty.mounted && (costOf(t).bronze ?? 0) >= 2 * n;
      expect(kitFor(t, ty.men, 'armor'), t).toBe(horse ? 2 * n : n);
      for (const k of ['arms', 'armor'] as const) for (let i = 1; i <= ty.men; i++) { expect(kitFor(t, menFor(t, i, k), k)).toBeLessThanOrEqual(i); expect(menFor(t, kitFor(t, i, k), k)).toBeGreaterThanOrEqual(i); }
    }
  });
  it('takes the pieces out of the stores and coin for fitting, and the army can still march', () => {
    const g = camp(game('valley', { [FRESNO.id]: { arms: 5 }, [GABRIEL.id]: { arms: 30, armor: 9 } }), FRESNO, [['heavy'], ['archer']]), [a, b] = ids(g) as [number, number], left = g.army('valley').left, need = kitFor('heavy', 80, 'arms') + kitFor('archer', typeOf('archer').men, 'arms');
    expect(api.city(g.s, FRESNO.id)!.equip![a]).toEqual([
      { piece: 'arms', need: 8, coin: 8 * KIT_COIN.arms, does: 'Hits harder.', ok: true },
      { piece: 'armor', need: 8, coin: 8 * KIT_COIN.armor, does: 'Loses fewer men to blows and arrows.', ok: true },
    ]);
    g.do(arm(FRESNO, [a, b]));
    expect(g.text).toBe(`${80 + typeOf('archer').men} men at Fresno take up new arms, for ${need * KIT_COIN.arms} coin.`);
    expect(g.army('valley').units.map(u => u.kit)).toEqual([{ arms: true }, { arms: true }]);
    expect(g.army('valley').left).toBe(left);
    expect(store(g, FRESNO).arms).toBeUndefined();
    expect(store(g, GABRIEL).arms).toBe(35 - need);
    expect(g.s.economy!.treasury.valley!.coin).toBe(9000 - need * KIT_COIN.arms);
    // Whoever has a piece pays only for the other, and the pieces are always in one order.
    g.do(arm(FRESNO, [a], { armor: true, arms: true }));
    expect(JSON.stringify(g.army('valley').units[0]!.kit)).toBe('{"arms":true,"armor":true}');
    expect(store(g, GABRIEL)).toEqual({ arms: 35 - need, armor: 1 });
    expect(api.city(g.s, FRESNO.id)!.equip).not.toHaveProperty(String(a));
  });
  it('is refused in words, all or nothing', () => {
    const g = camp(game('valley', { [FRESNO.id]: { arms: 3 } }), FRESNO, [['heavy'], ['heavy', { arms: true }]]), [a, b] = ids(g) as [number, number], before = g.s;
    expect(g.no(arm(FRESNO, [a]))).toBe('It takes 8 arms, and Fresno can draw on 3.');
    expect(g.no(arm(FRESNO, [a], { armor: true }))).toBe('It takes 8 armor, and Fresno can draw on none.');
    expect(g.no(arm(FRESNO, [b]))).toBe('They have arms already.');
    expect(g.no(arm(FRESNO, []))).toBe('Pick at least one unit.');
    expect(g.no(arm(FRESNO, [a], {}))).toBe('Pick arms, armor or both.');
    expect(g.no(arm(FRESNO, [a, a]))).toBe('Every unit can be named once.');
    expect(g.no(arm(GABRIEL, [a]))).toBe('Not all of those units are at Gabriel.');
    expect(g.no(arm(CORONADO, [a]))).toBe('Coronado is not yours.');
    g.s = lay(rich(g.s, 5), { [FRESNO.id]: { arms: 30 } });
    expect(g.no(arm(FRESNO, [a]))).toBe('It costs 24 coin, and you have 5.');
    g.s = put(before, armyOf(before, 'basin').id, { hex: neighbours(FRESNO.hex).find(h => !land.noGround(h) && !land.placeAt.has(h))! });
    expect(g.no(arm(FRESNO, [a]))).toBe('An enemy army stands at the gate.');
  });
  it('is not spoken of before he has a forge or a piece', () => {
    const g = camp(game('valley', {}), FRESNO, [['heavy']]);
    expect(api.city(g.s, FRESNO.id)!.equip).toBeUndefined();
    g.s = lay(g.s, {}, { [GABRIEL.id]: { forge: 1 } });
    expect(Object.values(api.city(g.s, FRESNO.id)!.equip!)[0]![0]!.ok).toBe('It takes 8 arms, and Fresno can draw on none.');
  });
  it('making up losses takes the same share again, as far as it lasts', () => {
    const worn = (arms: number): Game => camp(game('valley', { [GABRIEL.id]: { arms } }, { [GABRIEL.id]: standing(start('valley'), GABRIEL) }), GABRIEL, [['heavy', { arms: true }, 45]]);
    // He reads beforehand what it takes, and that is what is taken: 35 men lack, and three arms are enough for 30 of them.
    expect(api.city(worn(10).s, GABRIEL.id)!.refill).toMatchObject({ arms: 4, men: 35 });
    expect(api.city(worn(10).s, GABRIEL.id)!.refill).not.toHaveProperty('armor');
    expect(api.city(worn(3).s, GABRIEL.id)!.refill).toMatchObject({ arms: 3, men: 30 });
    expect(api.city(worn(0).s, GABRIEL.id)!.refill).toMatchObject({ arms: 4, men: 35 });
    const full = worn(10); full.do({ kind: 'refill', place: GABRIEL.id, units: ids(full) });
    expect(full.army('valley').units[0]).toMatchObject({ men: 80, kit: { arms: true } });
    expect(store(full, GABRIEL).arms).toBe(10 - 4);
    const some = worn(2); some.do({ kind: 'refill', place: GABRIEL.id, units: ids(some) });
    expect(some.army('valley').units[0]!.men).toBe(65);
    const none = worn(0);
    expect(none.no({ kind: 'refill', place: GABRIEL.id, units: ids(none) })).toBe('It takes 4 arms, and Gabriel can draw on none.');
    expect(api.city(none.s, GABRIEL.id)!.refill!.ok).toBe('It takes 4 arms, and Gabriel can draw on none.');
  });
  it('a new unit can be trained with them, and a stop in the same turn gives them back', () => {
    const none = game('valley', {}); expect(api.city(none.s, GABRIEL.id)!.offers[0]).not.toHaveProperty('kits');
    const g = game('valley', { [GABRIEL.id]: { arms: 20, armor: 3 } }), was = g.s, price = costOf('heavy').coin, train = { kind: 'recruit', place: GABRIEL.id, t: 'heavy', kit: { arms: true } } as const;
    expect(api.city(g.s, GABRIEL.id)!.offers.find(o => o.t === 'heavy')!.kits!.map(k => [k.piece, k.need, k.ok])).toEqual([['arms', 8, true], ['armor', 8, 'It takes 8 armor, and Gabriel can draw on 3.']]);
    expect(g.no({ ...train, kit: { arms: true, armor: true } })).toBe('It takes 8 armor, and Gabriel can draw on 3.');
    expect(new Game(api, rich(g.s, price + 10)).no(train)).toBe(`It costs ${price + 24} coin, and you have ${price + 10}.`);
    g.do(train);
    const t = g.s.economy!.training[0]!;
    expect(t.kit).toEqual({ arms: true });
    expect(store(g, GABRIEL).arms).toBe(12);
    expect(g.s.economy!.treasury.valley!.coin).toBe(9000 - price - 24);
    const back = new Game(api, g.s).do({ kind: 'cancel', training: t.id });
    expect(back.s.economy).toEqual(was.economy);
    for (let i = 0; i < 4; i++) g.do(end);
    expect(g.s.garrisons![GABRIEL.id]!.find(u => u.id === t.id)!.kit).toEqual({ arms: true });
    // Later a stop gives nothing back.
    const late = game('valley', { [GABRIEL.id]: { arms: 20 } }).do(train).do(end), had = store(late, GABRIEL).arms!;
    late.do({ kind: 'cancel', training: late.s.economy!.training[0]!.id });
    expect(store(late, GABRIEL).arms).toBe(had);
  });
  it('for everybody at once: all of them, or those it reaches, the best men first and generals last', () => {
    const guard = armyOf(start('valley'), 'valley').units[0]!.t, on = (arms: number): Game => camp(game('valley', { [FRESNO.id]: { arms } }), FRESNO, [[guard], ['archer'], ['heavy'], ['heavy', { arms: true }], ['heavy']]);
    const all = on(40), n = (t: string): number => kitFor(t, typeOf(t).men, 'arms'), need = 2 * n('heavy') + n('archer') + n(guard), us = ids(all), offer = api.city(all.s, FRESNO.id)!.equipAll!;
    expect(offer.arms).toEqual({ units: [us[2], us[4], us[1], us[0]], need, coin: need * KIT_COIN.arms, ok: true });
    expect(offer.armor).toMatchObject({ units: [], ok: `It takes ${need + n('heavy')} armor, and Fresno can draw on none.` });
    all.do(arm(FRESNO, offer.arms!.units));
    expect(api.city(all.s, FRESNO.id)!.equipAll).not.toHaveProperty('arms');
    const some = on(2 * n('heavy') + 1), few = api.city(some.s, FRESNO.id)!.equipAll!.arms!;
    expect(few).toEqual({ units: [us[2], us[4]], need: 2 * n('heavy'), coin: 2 * n('heavy') * KIT_COIN.arms, ok: `It takes ${need} arms, and Fresno can draw on 17.` });
    some.do(arm(FRESNO, few.units));
    // The chain counts them as the city does, and names the one who is first here.
    const v = on(40), men = api.trade!.chain!(v.s).gaps.find(g => g.kind === 'men')!, equip = api.city(v.s, men.place!)!.equip!;
    expect(men.unit).toBe(api.city(v.s, men.place!)!.equipAll!.arms!.units[0]);
    expect(men.text).toBe(`${Object.values(equip).filter(k => k.some(x => x.piece === 'arms' && x.ok === true)).length} units in ${land.placeById.get(men.place!)!.name} could have arms, and 40 arms lie ready.`);
  });
  it('the first arms and the first armor are told once', () => {
    const g = game('valley', { [GABRIEL.id]: { iron: 40, bronze: 20 } }, { [GABRIEL.id]: { forge: 2 } }), first = (): (string | undefined)[] => g.events.filter(e => e.works === 'first').map(e => e.good);
    g.do(end); expect(first()).toEqual(['arms', 'armor']);
    expect(g.events.find(e => e.works === 'first')!.text).toMatch(/^Your smiths in Gabriel make the first arms: \d+ for your men\.$/);
    for (let i = 0; i < 3; i++) { g.do(end); expect(first()).toEqual([]); }
  });
  it('stays with the unit in a garrison, in a new army and on a save', () => {
    const g = camp(game('valley', {}), FRESNO, [['heavy', { arms: true }], ['heavy'], ['archer', { armor: true }]]), all = ids(g);
    g.do({ kind: 'garrison', army: g.army('valley').id, units: [all[0]!] });
    expect(g.s.garrisons![FRESNO.id]!.find(u => u.id === all[0])!.kit).toEqual({ arms: true });
    g.do(end); g.do({ kind: 'muster', place: FRESNO.id, units: [all[0]!] });
    expect(reload(g.s).armies.flatMap(a => a.units).find(u => u.id === all[0])!.kit).toEqual({ arms: true });
  });
});

describe('what arms are worth', () => {
  const unit = (kit?: Kit, men = 80, id = 1, t = 'heavy'): CampaignUnit => ({ id, t, name: 'Foot', men, ...(kit && { kit }) }), army = (id: number, us: CampaignUnit[]): CampaignArmy => ({ id, faction: 'valley', name: `Army ${id}`, hex: '0,0', left: 0, units: us });
  it('counts wherever armies are compared, by one set of numbers', () => {
    // Whoever wears heavy armor anyway gains less from more of it. That is read off the type, and not off a list.
    for (const [t, is] of [['heavy', KIT_WORTH.plain], ['al_axe', KIT_WORTH.plated], ['al_kiln', KIT_WORTH.plated]] as const) {
      expect(typeOf(t).arm >= KIT_PLATED, t).toBe(is === KIT_WORTH.plated);
      const at = (kit?: Kit): number => strength([unit(kit, 50, 1, t)]);
      for (const [kit, worth] of [[{ arms: true }, is.arms], [{ armor: true }, is.armor], [{ arms: true, armor: true }, is.both]] as const) expect(Math.round((at(kit) * 100) / at()), t).toBe(worth);
    }
    expect(chances([unit({ arms: true })], [unit()], 'open').chance).toBeGreaterThan(chances([unit()], [unit()], 'open').chance + 2000);
    expect(strongest([army(1, [unit(undefined, 80)]), army(2, [unit({ arms: true }, 75)])])!.id).toBe(2);
    // Twice as many men, and arms on one side or the other of the line.
    const n = [2, 3, 4, 5].find(k => farBigger(army(1, Array.from({ length: k }, () => unit())), army(2, [unit()])))!, big = Array.from({ length: n }, () => unit());
    expect(farBigger(army(1, big), army(2, [unit({ arms: true })]))).toBe(false);
  });
  it('goes into the battle with the unit, and comes back with it', () => {
    const g = camp(game('valley', {}), GABRIEL, [['heavy', { arms: true, armor: true }], ['heavy']]), foe = armyOf(g.s, 'basin'), a = g.army('valley');
    g.s = { ...g.s, battle: { attacker: a.id, defender: foe.id, hex: foe.hex, seed: 5 } } as CampaignState;
    const [mine, his] = api.battleArmies(g.s)!;
    expect(mine.units.map(u => u.kit)).toEqual([{ arms: true, armor: true }, undefined]);
    expect(his.units.every(u => !('kit' in u))).toBe(true);
    g.fight(0, [0.5, 0.2], [0, 0.5]);
    expect(g.army('valley').units.map(u => [u.men, u.kit])).toEqual([[40, { arms: true, armor: true }], [40, undefined]]);
  });
});

describe('on the road', () => {
  const far = (s: CampaignState): CampaignState => eco(s, { shut: { basin: ['southland'], southland: ['basin'] } });
  it('a faction whose forge lacks iron buys a load, and only one that has a forge', () => {
    const with_ = (built: Record<string, Built>): Game => { const g = game('valley', {}, built); g.s = eco(g.s, { stores: Object.fromEntries(places.filter(p => p.home === 'southland' && mined(land, g.s, p, 'iron')).map(p => [p.id, { iron: 30 }])) }); return g; };
    const none = with_({}); none.do(end);
    expect(caravansOf(none.s).filter(c => c.to === 'valley')).toEqual([]);
    const g = with_({ [FRESNO.id]: { forge: 2 } }), said = g.do(end).events.map(e => e.text), c = caravansOf(g.s).find(x => x.to === 'valley' && x.load.iron)!;
    expect(c).toMatchObject({ from: 'southland', goal: FRESNO.id });
    expect(said.some(t => t.startsWith(`A caravan with ${c.load.iron} iron sets out from `) && t.includes(` for Fresno. It costs ${c.paid} coin.`))).toBe(true);
    for (let i = 0; i < 9 && caravansOf(g.s).some(x => x.id === c.id); i++) { g.s = rich(g.s); g.do(end); }
    expect(caravansOf(g.s).some(x => x.id === c.id)).toBe(false);
  });
  it('finished arms go to a forge that gets no iron, out of what a city has over 24, and the maker is paid', () => {
    const p = seat('cascadia'), s0 = start('cascadia'), base = lay(rich(s0), { [CORONADO.id]: { arms: 40 } }, { [p.id]: { forge: 2 } }), deal = offers(land, base, 'cascadia', 'arms', 4).find(d => d.from === 'southland')!;
    expect(deal).toMatchObject({ batches: Math.min(4, (STORE_MOST - KIT_KEEPS) / WARES.arms.batch), goal: p });
    expect(offers(land, lay(base, { [CORONADO.id]: { arms: KIT_KEEPS + 4 } }), 'cascadia', 'arms', 4)).toEqual([]);
    const { s } = tradeTurn(land, base), c = caravansOf(s).find(x => x.to === 'cascadia' && x.load.arms)!;
    expect(c).toMatchObject({ from: 'southland', load: { arms: deal.batches * WARES.arms.batch }, paid: deal.price });
  });
  it('Tallas has armor from nobody but whoever holds the tin, and none when that road is shut', () => {
    const built = Object.fromEntries([PAYETTE, GABRIEL, seat('cascadia'), CORONADO].map(p => [p.id, { forge: 2 as const }])), stores = Object.fromEntries([GABRIEL, seat('cascadia'), CORONADO].map(p => [p.id, { arms: 40, armor: 40 }]));
    const s = lay(start('basin'), stores, built);
    expect(offers(land, s, 'basin', 'armor', 4).map(d => d.from)).toEqual(['southland']);
    expect(offers(land, far(s), 'basin', 'armor', 4)).toEqual([]);
  });
  it('a load whose foundry is gone goes to another, and with none left it goes where it was sent', () => {
    const g = new Game(api, rich(start('basin'))); g.do(end);
    const c = caravansOf(g.s).find(x => x.to === 'basin' && x.load.tin)!, others = places.filter(p => p.home === 'basin' && startOf(p).foundry && p.id !== c.goal);
    const gone = eco(g.s, { built: { [c.goal]: { barracks: 1 } } }), next = new Game(api, gone).do(end);
    expect(others.map(p => p.id)).toContain(caravansOf(next.s).find(x => x.id === c.id)!.goal);
    const none = eco(g.s, { built: Object.fromEntries([c.goal, ...others.map(p => p.id)].map(id => [id, { barracks: 1 as const }])) });
    expect(caravansOf(new Game(api, none).do(end).s).find(x => x.id === c.id)!.goal).toBe(c.goal);
    expect(api.trade!.idle(lay(none, {}))).toBe('You have no foundry to make bronze in.');
  });
});

describe('the other factions', () => {
  it('build a forge and arm their men, best first, when there is coin to spare, and not otherwise', () => {
    const run = (coin: number): Game => { const g = new Game(api, start('valley')); for (let i = 0; i < 16; i++) { g.s = rich(g.s, coin, 'basin'); g.do(end); } return g; }, armed = (g: Game): CampaignUnit[] => [...g.s.armies.filter(a => a.faction === 'basin').flatMap(a => a.units), ...places.filter(p => p.home === 'basin').flatMap(p => g.s.garrisons![p.id] ?? [])].filter(u => u.kit);
    const g = run(4000);
    expect(places.some(p => p.home === 'basin' && levelOf(g.s, p, 'forge') === 2)).toBe(true);
    expect(armed(g).length).toBeGreaterThan(3);
    const poor = run(500);
    expect(places.some(p => p.home === 'basin' && levelOf(poor.s, p, 'forge'))).toBe(false);
    STEWARD_SMITHS.on = false;
    expect(armed(run(4000))).toEqual([]);
    STEWARD_SMITHS.on = true;
  }, 60_000);
});

describe('saves', () => {
  const old = (s: CampaignState): CampaignState => eco(s, { stores: Object.fromEntries(Object.entries(s.economy!.stores!).flatMap(([id, { iron: _, ...rest }]) => (Object.keys(rest).length ? [[id, rest]] : []))) });
  it('one with something built before there were foundries has them all the same, once', () => {
    const p = named('Groom'), s = eco(old(start('basin')), { built: { [p.id]: { barracks: 1, range: 1, market: 1 }, [FRESNO.id]: { range: 1 } } }), g = new Game(api, reload(s)).do(end);
    expect(standing(g.s, p)).toEqual({ barracks: 1, range: 1, market: 1, foundry: 1 });
    expect(standing(g.s, FRESNO)).toEqual({ range: 1 });
    expect(api.city(s, p.id)!.buildings!.find(b => b.building === 'foundry')!.level).toBe(1);
    // Later a foundry that is gone stays gone.
    const sacked = eco(g.s, { built: { [p.id]: { barracks: 1 } } });
    expect(standing(new Game(api, sacked).do(end).s, p)).toEqual({ barracks: 1 });
  });
  it('one with nothing built counts as the start', () => { expect(startOf(named('Ruby'))).toMatchObject({ foundry: 1 }); expect(api.city(old(start('basin')), named('Ruby').id)!.buildings!.find(b => b.building === 'foundry')!.level).toBe(1); });
  it('one made in the middle plays on exactly the same, and two campaigns do not mix', () => {
    const a = new Game(api, rich(start('southland'), 6000)).do({ kind: 'erect', place: named('Eagle').id, building: 'forge' });
    for (let i = 0; i < 6; i++) a.do(end);
    const b = new Game(createCampaign(realWorld()), reload(a.s)), other = new Game(api, start('basin', 9));
    for (let i = 0; i < 10; i++) { a.do(end); other.do(end); b.do(end); b.s = reload(b.s); expect(b.api.hash(b.s)).toBe(a.api.hash(a.s)); }
    expect(a.s.armies.some(x => x.units.some(u => u.kit))).toBe(true);
  }, 60_000);
});

describe('metal with a place', () => {
  it('the line on a place that is taken says what goes with it, for him and against him', () => {
    const SHASTA = places.find(p => p.name === 'Shasta')!, beside = (s: CampaignState): string => neighbours(SHASTA.hex).find(h => land.regionOf.has(h) && !s.armies.some(a => a.hex === h) && Number.isFinite(stepCost(land.map, h, SHASTA.hex, { season: 'spring' })))!;
    const walk = (player: FactionCode, holder: SideId): Game => {
      const s0 = lay(rich(start(player)), { [SHASTA.id]: { iron: 34, arms: 1, armor: 5 } }), { [SHASTA.id]: _, ...garrisons } = s0.garrisons!, by = player === holder ? 'basin' : player;
      const s = { ...s0, garrisons, regions: { ...s0.regions, [SHASTA.region]: holder }, armies: s0.armies.filter(a => a.faction === by).slice(0, 1) }, g = new Game(api, { ...s, armies: s.armies.map(a => ({ ...a, hex: beside(s) })) });
      return player === by ? g.do({ kind: 'march', army: g.s.armies[0]!.id, to: SHASTA.hex }) : g;
    };
    const won = walk('basin', 'valley'), text = won.events.find(e => e.kind === 'taken' && e.place === SHASTA.id)!.text;
    expect(text).toContain('6 iron'); expect(text).toMatch(/ yours now\./); expect(text).toContain('You find 34 iron, a set of arms and 5 armor in its stores.');
    expect(store(won, SHASTA)).toMatchObject({ iron: 34, arms: 1, armor: 5 });
    // The other way round it is the same rule.
    const lost = walk('valley', 'valley').s, after = { ...lost, regions: { ...lost.regions, [SHASTA.region]: 'basin' as const } };
    expect(spoils(land, lost, after)).toMatch(/^ (A mine|Mines) of .*6 iron a turn (is|are) lost with it\. In its stores you lose 34 iron, a set of arms and 5 armor\.$/);
    expect(spoils(land, { ...lost, player: 'southland' }, { ...after, player: 'southland' })).toBe('');
  });
  it('an old save gets three turns of iron at every iron mine, once', () => {
    const s = start('valley'), bare = (g: Goods): Goods => ({ ...(g.copper && { copper: g.copper }), ...(g.tin && { tin: g.tin }), ...(g.bronze && { bronze: g.bronze }) });
    const old: CampaignState = { ...s, economy: { ...s.economy!, stores: Object.fromEntries(Object.entries(s.economy!.stores!).map(([id, g]) => [id, bare(g)] as const).filter(([, g]) => Object.keys(g).length)) } };
    expect(withStores(land, old).economy!.stores).toEqual(s.economy!.stores);
    expect(withStores(land, s)).toBe(s);
  });
});
