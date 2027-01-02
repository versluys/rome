// Leaving a battle before it begins, and men for lost ranks from farther away (Eric, Jan 1, #439).
import { beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { menOf } from '../../src/campaign/armies';
import { apart, readLand } from '../../src/campaign/land';
import type { CampaignArmy, CampaignState } from '../../src/shared/campaign';
import { neighbours } from '../../src/shared/march';
import { Game, put, realWorld, reload, warlike } from './world';

const world = realWorld(), api = createCampaign(world), LAND = readLand(world), at = (s: CampaignState) => LAND.of(s);
beforeAll(() => warlike('never'));
const fresh = (): CampaignState => api.newGame({ seed: 5, faction: 'valley', heir: 'livara' });
const hex = (s: CampaignState, region: string): string => at(s).placeById.get(`capital:${region}`)!.hex;
const main = (s: CampaignState, f: string): CampaignArmy => s.armies.filter(a => a.faction === f).sort((a, b) => b.units.length - a.units.length)[0]!;
/** Every man the player has, in the field and behind walls. */
const menIn = (s: CampaignState): number => [...s.armies.filter(a => a.faction === s.player), ...at(s).placeById.values()].reduce((n, x) => n + ('units' in x ? menOf(x) : (s.regions[x.region] === s.player || s.towns[x.key] === s.player ? (s.garrisons?.[x.id] ?? []).reduce((k, u) => k + u.men, 0) : 0)), 0);
const open = (s: CampaignState, h: string): string => neighbours(h).find(x => at(s).map.parts.has(x) && !at(s).placeAt.has(x))!;
/** Tallas attacks the player's main army in the open, in the region of one of its own capitals or of his. */
function caught(region: string): { s: CampaignState; me: CampaignArmy } {
  let s = fresh(); const me = main(s, 'valley'), foe = main(s, 'basin'), mine = open(s, hex(s, region)), theirs = neighbours(mine).find(x => x !== hex(s, region) && at(s).map.parts.has(x) && !at(s).placeAt.has(x))!;
  s = put(put({ ...s, armies: s.armies.filter(a => a.id === me.id || a.id === foe.id) }, me.id, { hex: mine }), foe.id, { hex: theirs, left: 0 });
  return { s: { ...s, battle: { attacker: foe.id, defender: me.id, hex: mine, seed: 1 } }, me };
}
/** Tallas attacks a capital of his with its garrison. `army`: his main army stands in it too. */
function stormed(region: string, army: boolean): { s: CampaignState; me: CampaignArmy; foe: CampaignArmy } {
  let s = fresh(); const me = main(s, 'valley'), foe = main(s, 'basin'), spot = hex(s, region), guard = [0, 1].map(i => ({ ...me.units.at(-1)!, id: s.nextId + i, name: `Guard ${i}` }));
  s = put(put({ ...s, nextId: s.nextId + 2, armies: s.armies.filter(a => a.id === me.id || a.id === foe.id), garrisons: { ...s.garrisons, [`capital:${region}`]: guard } }, me.id, { hex: army ? spot : hex(s, 'yuba') }), foe.id, { hex: open(s, spot), left: 0 });
  return { s: { ...s, battle: { attacker: foe.id, defender: army ? me.id : 0, place: `capital:${region}`, hex: spot, seed: 1 } }, me, foe };
}

describe('an army that is attacked', () => {
  it('falls back at home into a city of his, with every man, and nobody counts a battle', () => {
    const { s, me } = caught('fresno'), o = api.withdrawing!(s)!, all = menIn(s);
    expect(o).toMatchObject({ way: 'fallBack', men: menOf(me), ok: true }); expect(o.to).toHaveLength(1);
    const g = new Game(api, s).do({ kind: 'withdraw' });
    expect(g.s.battle).toBeUndefined(); expect(menIn(g.s)).toBe(all); expect([g.s.won, g.s.lost]).toEqual([s.won, s.lost]);
    expect(g.text).toContain(`withdraws to ${o.to[0]} and joins the garrison.`); expect(g.text).not.toContain('outnumbered'); expect(g.text).not.toContain('flees');
    expect(g.s.armies.find(a => a.faction === 'basin')!.hex).toBe(s.battle!.hex); // the ground is theirs
  });
  it('falls back 8 to 10 hexes in the land of others, and keeps its march', () => {
    const { s, me } = caught('lahontan'), g = new Game(api, s).do({ kind: 'withdraw' }), now = g.s.armies.find(a => a.id === me.id)!;
    expect(menOf(now)).toBe(menOf(me)); expect(now.left).toBe(s.armies.find(a => a.id === me.id)!.left);
    expect(apart(now.hex, s.battle!.hex)).toBeGreaterThanOrEqual(8); expect(apart(now.hex, s.battle!.hex)).toBeLessThanOrEqual(10); expect(api.withdrawing!(s)!.to).toEqual([]);
  });
  it('can also leave a stand it was ordered to make', () => {
    const { s, me } = caught('lahontan'), g = new Game(api, put(s, me.id, { stand: true })).do({ kind: 'withdraw' });
    expect(g.s.armies.find(a => a.id === me.id)!.stand).toBeUndefined();
  });
  it('is not the order of anybody when no battle waits, and nothing else can be ordered while one does', () => {
    expect(api.withdrawing!(fresh())).toBeNull(); expect(new Game(api, fresh()).no({ kind: 'withdraw' })).toBe('There is no battle to withdraw from.');
  });
  it('ends the same each time, also out of a save', () => {
    const { s } = caught('fresno'), a = new Game(api, s).do({ kind: 'withdraw' }), b = new Game(api, reload(s)).do({ kind: 'withdraw' }); expect(api.hash(a.s)).toBe(api.hash(b.s));
  });
});

describe('a city of his', () => {
  it('is given up with every man, the garrison and the armies in it', () => {
    for (const army of [false, true]) {
      const { s, me, foe } = stormed('fresno', army), o = api.withdrawing!(s)!, all = menIn(s), g = new Game(api, s).do({ kind: 'withdraw' });
      expect(o).toMatchObject({ way: 'giveUp', place: 'capital:fresno', ok: true }); expect(o.men).toBe(s.garrisons!['capital:fresno']!.reduce((n, u) => n + u.men, 0) + (army ? menOf(me) : 0)); expect(o.to.length).toBeGreaterThan(0);
      expect(g.s.regions.fresno).toBe('basin'); expect(g.s.garrisons?.['capital:fresno']).toBeUndefined(); expect(menIn(g.s)).toBe(all); expect(g.s.lost).toBe(s.lost);
      expect(g.s.armies.find(a => a.id === foe.id)!.hex).toBe(s.battle!.hex); expect(g.text).toContain('Tallas takes Fresno');
    }
  });
  it('cannot be given up by men who have nowhere else to go, and the reason is told', () => {
    const { s } = stormed('fresno', false), last: CampaignState = { ...s, armies: s.armies.filter(a => a.faction === 'basin'), regions: Object.fromEntries(Object.entries(s.regions).map(([r, f]) => [r, f === 'valley' && r !== 'fresno' ? 'cascadia' : f])) };
    const why = new Game(api, last).no({ kind: 'withdraw' }); expect(why).toBe('The garrison of Fresno has no other city of yours to go to. This battle has to be fought.'); expect(api.withdrawing!(last)!.ok).toBe(why);
  });
});

describe('an attack of his own', () => {
  it('is called off: the army stays where it is and marches no more', () => {
    const { s, me } = caught('fresno'), foe = s.battle!.attacker, turned = put(put({ ...s, battle: { ...s.battle!, attacker: me.id, defender: foe, hex: s.armies.find(a => a.id === foe)!.hex } }, me.id, { left: 900 }), foe, {});
    expect(api.withdrawing!(turned)).toMatchObject({ way: 'callOff', ok: true });
    const g = new Game(api, turned).do({ kind: 'withdraw' }), now = g.s.armies.find(a => a.id === me.id)!;
    expect(g.s.battle).toBeUndefined(); expect(now).toMatchObject({ hex: s.battle!.hex, left: 0 }); expect(menOf(now)).toBe(menOf(me)); expect(g.s.armies.find(a => a.id === foe)!.units).toEqual(s.armies.find(a => a.id === foe)!.units);
  });
});

describe('men for lost ranks', () => {
  const worn = (pools: Record<string, number>): { s: CampaignState; units: number[] } => {
    const s = fresh(), spot = hex(s, 'yuba'), unit = { ...main(s, 'valley').units.find(u => u.t === 'heavy')!, men: 1 }, units = [0, 1, 2, 3].map(i => ({ ...unit, id: s.nextId + i, name: `Legion ${i + 10}` }));
    return { s: { ...s, nextId: s.nextId + 4, armies: s.armies.map(a => (a.id === main(s, 'valley').id ? { ...a, hex: spot, units: [a.units[0]!, ...units] } : a)), economy: { ...s.economy!, treasury: { ...s.economy!.treasury, valley: { coin: 9000, grain: 500 } }, men: { ...Object.fromEntries(Object.keys(s.economy!.men).map(r => [r, 0])), ...pools } } }, units: units.map(u => u.id) };
  };
  const next = (s: CampaignState, r: string): string[] => (at(s).nextTo.get(r) ?? []).filter(x => s.regions[x] === 'valley');
  const near = next(fresh(), 'yuba'), far = [...new Set(near.flatMap(r => next(fresh(), r)))].filter(r => r !== 'yuba' && !near.includes(r));
  const fill = (x: { s: CampaignState; units: number[] }): Game => new Game(api, x.s).do({ kind: 'refill', place: 'capital:yuba', units: x.units });
  it('come from the region itself first, and then no other sends any', () => {
    const g = fill(worn({ yuba: 400, [near[0]!]: 100 })); expect(g.s.economy!.men.yuba).toBe(400 - 4 * 79); expect(g.s.economy!.men[near[0]!]).toBe(100); expect(g.s.economy!.sent).toBeUndefined();
  });
  it('then from the next regions, half of their men, and a quarter from those behind them', () => {
    const x = worn({ yuba: 10, [near[0]!]: 100, [far[0]!]: 100 }), from = api.city!(x.s, 'capital:yuba')!.refill!; expect(from.men).toBe(10 + 50 + 25); expect(from.from!.map(f => f.men)).toEqual([50, 25]);
    const g = fill(x); expect([g.s.economy!.men.yuba, g.s.economy!.men[near[0]!], g.s.economy!.men[far[0]!]]).toEqual([0, 50, 75]);
    expect(g.no({ kind: 'refill', place: 'capital:yuba', units: x.units })).toBe('Neither this region nor your others near it have men left for it.'); // not again and again in one turn
    const on = new Game(api, g.s).do({ kind: 'endTurn' }); expect(on.s.economy!.sent).toBeUndefined();
  });
  it('do not come through the land of others, nor out of a city with an enemy at its gate', () => {
    const x = worn({ yuba: 0, [far[0]!]: 100 }), cut: CampaignState = { ...x.s, regions: { ...x.s.regions, ...Object.fromEntries(near.map(r => [r, 'basin'])) } }; expect(new Game(api, cut).no({ kind: 'refill', place: 'capital:yuba', units: x.units })).toContain('men left');
    const y = worn({ yuba: 0, [near[0]!]: 100 }), shut = put(y.s, main(y.s, 'basin').id, { hex: open(y.s, hex(y.s, near[0]!)) }); expect(new Game(api, shut).no({ kind: 'refill', place: 'capital:yuba', units: y.units })).toContain('men left');
  });
});
