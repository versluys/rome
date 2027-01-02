// War aims (#342): what a faction nobody plays wants, how its armies gather, go and give up, and the men it raises for it.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { aimOf, chanceAt, goalOf, holdsOn, setAims, worth } from '../../src/campaign/aims';
import { readLand } from '../../src/campaign/land';
import { News } from '../../src/campaign/news';
import { mined } from '../../src/campaign/metal';
import { friends, holderOf } from '../../src/campaign/places';
import { typeOf } from '../../src/campaign/armies';
import { AIM_HOPE, AIM_TURNS, ARMY_UNITS, STEWARD_SPARES, STEWARD_WAR, STEWARD_SMITHS } from '../../src/campaign/rules';
import { FACTIONS, type CampaignArmy, type CampaignState, type CampaignUnit, type SaveFile, type WarAim } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { land } from './tin';
import { count, fed, Game, mainOnly, put, realWorld, reload, row, small, warlike, type Small } from './world';

/** Units at full strength, or with so many men. */
/** A whole unit. */
const FULL = typeOf('warband').men;
const foot = (id: number, units: number, men = FULL, t = 'warband'): CampaignUnit[] => Array.from({ length: units }, (_, i) => ({ id: id + i, t, name: `Foot ${id + i}`, men }));
const strip = (a: number, b: number): string[] => row(b + 1).slice(a);
const end = { kind: 'endTurn' } as const;
const GROOM = 'capital:r-Groom', HOOD = 'capital:r-Hood', SEAT = 'capital:r-cascadia', ROGUE = 'capital:r-Rogue';
/**
 * A lane. Tallas: its seat at 20,0 and Groom at 40,0. Morivik: Hood at 50,0, its seat at 60,0 and Rogue at 75,0. Aquilar far to the left
 * and Almadena far to the right, one of whom plays, or whoever is named. Nobody has an army or a garrison but those a test puts there.
 */
const world = (o: Partial<Small> = {}): Small => ({
  hexes: row(130), seats: { valley: '0,0', basin: '20,0', cascadia: '60,0', southland: '129,0' }, rules: { allowance: 12 },
  more: [{ name: 'Groom', faction: 'basin', hex: '40,0', hexes: strip(31, 44), size: 3 }, { name: 'Hood', faction: 'cascadia', hex: '50,0', hexes: strip(45, 59), size: 3 }, { name: 'Rogue', faction: 'cascadia', hex: '75,0', hexes: strip(61, 85), size: 3 }], ...o,
});
/** Bread for everybody and no coin, so that nobody trains or makes up losses in a scene. */
const poor = (s: CampaignState): CampaignState => { const x = fed(s), t = x.economy!.treasury; return { ...x, economy: { ...x.economy!, treasury: Object.fromEntries(FACTIONS.map(f => [f, { ...t[f], coin: 0 }])) as unknown as typeof t } }; };
const scene = (player: FactionCode = 'southland', o: Partial<Small> = {}): Game => {
  const api = createCampaign(small(world(o))), s = mainOnly(api.newGame({ seed: 5, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) }));
  return new Game(api, poor({ ...s, armies: [], nextId: 9000, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } }));
};
const add = (g: Game, id: number, faction: FactionCode, hex: string, units: CampaignUnit[]): Game => { g.s = { ...g.s, armies: [...g.s.armies, { id, faction, name: 'army', hex, left: 0, units }].sort((a, b) => a.id - b.id) }; return g; };
const inside = (g: Game, place: string, units: CampaignUnit[]): Game => { if (units.length) g.s = { ...g.s, garrisons: { ...g.s.garrisons, [place]: units } }; return g; };
const aim = (g: Game, f: FactionCode = 'cascadia'): WarAim | undefined => g.s.aims?.[f];
const want = (g: Game, a: Partial<WarAim>, f: FactionCode = 'cascadia'): Game => { g.s = { ...g.s, aims: { ...g.s.aims, [f]: { place: GROOM, since: g.s.turn, stage: 'gather', muster: '50,0', armies: [], ...a } } }; return g; };
const run = (g: Game, turns: number, each?: () => void, bread: (s: CampaignState) => CampaignState = poor): Game => { for (let i = 0; i < turns; i++) { g.s = bread(g.s); g.do(end); while (g.s.battle) g.do(g.api.settling!(g.s)!.order); each?.(); } return g; };
const armies = (g: Game, f: FactionCode): CampaignArmy[] => g.s.armies.filter(a => a.faction === f);
const looks = (n: number): void => { STEWARD_WAR.looks = n; };

beforeEach(() => { warlike('middle'); looks(0); });

describe('choosing', () => {
  const real = createCampaign(realWorld()), fresh = (faction: FactionCode, seed = 1): CampaignState => real.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
  it('a capital is worth more than any town of its region, and what was his own more than the same place to another', () => {
    const s = fresh('southland');
    for (const p of land.places) if (p.kind === 'town') for (const f of FACTIONS) if (p.home !== f) expect(worth(land, s, f, land.placeById.get(`capital:${p.region}`)!), `${p.name} to ${f}`).toBeGreaterThanOrEqual(worth(land, s, f, p) + 100);
    const lost = { ...s, regions: Object.fromEntries(Object.keys(s.regions).map(r => [r, 'southland' as const])) };
    for (const p of land.places) if (p.kind === 'capital' && p.home === 'cascadia') expect(worth(land, lost, 'cascadia', p)).toBeGreaterThan(worth(land, lost, 'valley', p));
  });
  it('nothing is worth as much to a faction as its own seat when it is lost, not even its goal', () => {
    const s = fresh('southland');
    for (const f of FACTIONS) {
      const seat = land.places.find(p => p.seat && p.home === f)!, lost = { ...s, regions: { ...s.regions, [seat.key]: f === 'southland' ? 'valley' as const : 'southland' as const } }, mine = worth(land, lost, f, seat);
      for (const p of land.places) if (p !== seat && holderOf(lost, p) !== f) expect(worth(land, lost, f, p), `${p.name} to ${f}`).toBeLessThan(mine);
    }
  });
  it('Tallas alone has a goal of its own, the harbor in a mouth whose water reaches its land, and wants it more than anything else that was never its own', () => {
    const goal = goalOf(land, fresh('southland'), 'basin')!, mouth = land.water.passages.find(p => p.port === goal)!, s = fresh('southland');
    expect(mouth.port.home).not.toBe('basin');
    expect([...mouth.inside].some(h => land.placeById.get(`capital:${land.regionOf.get(h)}`)?.home === 'basin')).toBe(true);
    for (const f of FACTIONS) if (f !== 'basin') expect(goalOf(land, s, f)).toBeUndefined();
    const best = land.places.filter(p => p.home !== 'basin' && !p.seat).sort((a, b) => worth(land, s, 'basin', b) - worth(land, s, 'basin', a));
    // The capital of the region comes with the harbor's town, so both count for the goal.
    expect(best.slice(0, 2).map(p => p.region)).toEqual([goal.region, goal.region]);
    expect(best[0]!.kind).toBe('capital');
  });
  it('the goal is not forced: with Morivik strong around the mouth, Tallas wants something else', () => {
    looks(100);
    const s = fresh('southland'), region = goalOf(land, s, 'basin')!.region, host = land.placeById.get(`capital:${region}`)!;
    const g = new Game(real, { ...s, nextId: 9000, armies: s.armies.map(a => (a.id === s.armies.find(x => x.faction === 'cascadia')!.id ? { ...a, hex: host.hex, units: foot(8000, 20, 80, 'heavy') } : a)) });
    expect(g.do(end).s.aims?.basin).toBeDefined();
    expect(land.placeById.get(g.s.aims!.basin!.place)!.region).not.toBe(region);
  });
  const ready = (o: Partial<Small> = {}): Game => { looks(100); return add(scene('southland', o), 1, 'cascadia', '60,0', foot(100, 10)); };
  it('takes the far nearer of two alike, and leaves a place alone where the holder is too strong', () => {
    const more = [...world().more!, { name: 'Dayville', faction: 'basin' as const, hex: '24,0', size: 3 }];
    expect(aim(ready({ more }).do(end))?.place).toBe(GROOM);
    const g = inside(ready({ more }), GROOM, foot(200, 14, 80, 'heavy')).do(end);
    expect(aim(g)?.place).toBe('capital:r-Dayville');
  });
  it('wants nothing of a partner, of one who has lost much, or of one somebody else is after, but always what was its own', () => {
    expect(50).toBeLessThan(STEWARD_SPARES);
    const g = ready();
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-basin': 'southland' } };
    const place = aim(g.do(end))?.place;
    expect(place && holderOf(g.s, readLand(small(world())).placeById.get(place)!)).not.toBe('basin');
    // Aquilar's aim is on Tallas.
    const h = add(want(ready(), { place: GROOM, muster: '0,0', armies: [2] }, 'valley'), 2, 'valley', '0,0', foot(300, 10));
    h.do(end);
    expect(aim(h, 'valley')?.place).toBe(GROOM);
    expect(aim(h)).toBeUndefined();
    // Hood was Morivik's own, too strongly held for a single army to go at once.
    const k = add(want(ready(), { place: GROOM, muster: '0,0', armies: [2] }, 'valley'), 2, 'valley', '0,0', foot(300, 10));
    k.s = { ...k.s, regions: { ...k.s.regions, 'r-Hood': 'basin' } };
    inside(k, HOOD, foot(400, 7)).do(end);
    expect(aim(k)?.place).toBe(HOOD);
    for (const f of ['basin', 'southland'] as const) for (let seed = 1; seed < 6; seed++) {
      const r = new Game(real, fresh('valley', seed));
      run(r, 6, () => { const a = r.s.aims?.[f]; if (a) expect(friends(land, r.s, f, holderOf(r.s, land.placeById.get(a.place)!))).toBe(false); }, s => s);
    }
  });
  it('wants no place that a third has taken from the partner either, so Tallas never comes by tin mines', () => {
    looks(100);
    // Tallas's army stands in the first of those places, and nobody guards any of them.
    const s = fresh('valley'), mine = land.places.find(p => p.kind === 'capital' && p.home === 'southland' && mined(land, s, p, 'tin'))!, near = put(s, s.armies.find(a => a.faction === 'basin')!.id, { hex: mine.hex });
    const lost = { ...near, garrisons: {}, armies: near.armies.filter(a => a.faction === 'basin'), turn: 2, regions: Object.fromEntries(Object.entries(s.regions).map(([k, f]) => [k, f === 'southland' ? 'cascadia' as const : f])) };
    let aims = 0;
    for (let rng = 1; rng < 9; rng++) { const a = setAims(land, { ...lost, rng: rng * 7919 }, new News(land, lost)).aims?.basin; if (a) { aims++; expect(land.placeById.get(a.place)!.home).not.toBe('southland'); } }
    expect(aims).toBeGreaterThan(0);
  });
  it('now and then only, and never in winter', () => {
    const g = ready();
    g.s = { ...g.s, turn: 3 };
    expect(aim(g.do(end))).toBeUndefined();
    looks(0);
    expect(aim(run(ready(), 0))).toBeUndefined();
    const still = add(scene(), 1, 'cascadia', '60,0', foot(100, 10));
    expect(aim(run(still, 8))).toBeUndefined();
  });
});

describe('gathering', () => {
  /** Morivik has three armies in three places. Groom needs two of them. */
  const three = (): Game => inside(add(add(add(scene(), 1, 'cascadia', '60,0', foot(100, 8)), 2, 'cascadia', '75,0', foot(200, 7)), 3, 'cascadia', '60,0', foot(300, 4)), GROOM, foot(400, 8));
  it('the armies it takes meet and become one before anybody attacks, and one stays at the seat', () => {
    const g = want(three(), { armies: [1] }), seen: string[] = [];
    run(g, 6, () => {
      const a = aim(g), men = armies(g, 'cascadia');
      if (a?.stage === 'attack') { expect(a.armies).toHaveLength(1); const x = men.find(y => y.id === a.armies[0]); if (x) seen.push(`${x.units.length}`); expect(men.some(y => y.hex === '60,0' && !a.armies.includes(y.id))).toBe(true); }
    });
    expect(seen[0]).toBe('15');
    expect(g.s.regions['r-Groom']).toBe('cascadia');
  });
  it('one army has at most twenty units, the best of them, and the rest stay behind as an army', () => {
    const g = want(add(add(add(scene(), 1, 'cascadia', '50,0', foot(100, 12)), 2, 'cascadia', '50,0', foot(200, 12, 40)), 3, 'cascadia', '60,0', foot(300, 4)), { armies: [1, 2] });
    inside(g, GROOM, foot(400, 13)).do(end);
    const [big, rest] = armies(g, 'cascadia').filter(a => a.id < 3);
    expect(big!.units).toHaveLength(ARMY_UNITS);
    expect(big!.units.filter(u => u.men === FULL)).toHaveLength(12);
    expect(rest!.units).toHaveLength(4);
  });
  it('men in the city who are not of its garrison come too', () => {
    const g = inside(want(add(add(scene(), 1, 'cascadia', '50,0', foot(100, 6)), 3, 'cascadia', '60,0', foot(300, 4)), { armies: [1] }), HOOD, foot(500, 3, 80));
    inside(g, GROOM, foot(400, 7)).do(end);
    expect(armies(g, 'cascadia')[0]!.units).toHaveLength(8);
    expect(g.s.garrisons![HOOD]).toHaveLength(1);
  });
  it('an army on its way to the meeting does not attack the place alone, and still defends its own land', () => {
    const g = inside(add(add(want(scene(), { place: HOOD, armies: [1], muster: '60,0' }), 1, 'cascadia', '62,0', foot(100, 10)), 3, 'cascadia', '60,0', foot(300, 2)), HOOD, foot(400, 3));
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-Hood': 'basin' } };
    const foe = add(new Game(g.api, g.s), 4, 'basin', '70,0', foot(500, 1));
    g.do(end);
    expect(g.s.regions['r-Hood']).toBe('basin');
    expect(aim(g)?.stage).toBe('gather');
    expect(armies(g, 'cascadia')[0]!.hex).toBe('60,0');
    expect(run(g, 1).s.regions['r-Hood']).toBe('cascadia'); // and from there it goes
    foe.do(end);
    expect(armies(foe, 'basin').every(a => a.hex !== '70,0')).toBe(true);
    expect(armies(foe, 'cascadia')[0]!.hex).toBe('70,0');
  });
  it('does not march on the meeting place when somebody has taken it in the same turn', () => {
    const more = [...world().more!, { name: 'Dayville', faction: 'basin' as const, hex: '24,0', size: 3 }];
    const g = add(add(add(scene('valley', { more }), 1, 'valley', '35,0', foot(200, 12)), 2, 'cascadia', '50,0', foot(100, 10)), 3, 'cascadia', '60,0', foot(300, 4));
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-Groom': 'cascadia' } };
    want(g, { place: 'capital:r-Dayville', armies: [2], muster: '40,0' }).do({ kind: 'march', army: 1, to: '40,0' }).do(end);
    expect(g.s.regions['r-Groom']).toBe('valley');
    expect(aim(g)).toMatchObject({ stage: 'gather', muster: '40,0' });
    expect(g.s.battle).toBeUndefined();
  });
  it('nobody leaves a seat open that an enemy could take: the guard comes first', () => {
    const near = (guard: string): Game => add(add(want(add(scene(), 1, 'cascadia', '60,0', foot(100, 10)), { armies: [1], muster: '60,0' }), 3, 'cascadia', guard, foot(300, 9)), 4, 'basin', '40,0', foot(400, 4));
    const g = near('75,0');
    g.do(end);
    expect(aim(g)?.stage).toBe('gather'); // the guard is still on its way
    expect(armies(g, 'cascadia')[0]!.hex).toBe('60,0');
    run(g, 1);
    expect(aim(g)?.stage).toBe('attack');
    expect(aim(near('60,0').do(end))?.stage).toBe('attack');
  });
});

describe('attacking', () => {
  const at = (g: Game, defenders: number): Game => inside(add(add(want(g, { armies: [1], muster: '50,0' }), 1, 'cascadia', '50,0', foot(100, 10)), 3, 'cascadia', '60,0', foot(300, 4)), GROOM, foot(400, defenders));
  it('goes when the rule that settles battles makes it sure enough, and not before, the player\'s places like others\'', () => {
    const l = readLand(small(world()));
    for (const player of ['southland', 'basin'] as const) for (let n = 1; n <= 10; n++) {
      const g = at(scene(player), n), chance = chanceAt(l, g.s, g.s.armies[0]!.units, l.placeById.get(GROOM)!);
      g.do(end);
      expect(aim(g)?.stage === 'attack', `${player}, ${n} units, ${chance} in a hundred`).toBe(chance >= STEWARD_WAR.sure);
    }
  });
  it('looks again before each march: an army beaten in the same turn before its own march turns home', () => {
    const g = inside(add(add(add(want(scene('valley', { hexes: [0, 1, 2, 3, 4].flatMap(r => row(130, r)), rules: { allowance: 20 } }), { stage: 'attack', armies: [2], muster: '60,0' }), 1, 'valley', '44,4', foot(200, 14)), 2, 'cascadia', '44,0', foot(100, 10)), 3, 'cascadia', '60,0', foot(300, 4)), GROOM, foot(400, 3));
    g.do({ kind: 'march', army: 1, to: '44,0' }).do(end);
    expect(g.s.battle).toMatchObject({ attacker: 1, defender: 2 }); // the player's army marches first
    g.fight(0, [0.9, 0.2]);
    const left = armies(g, 'cascadia').find(a => a.id === 2)!;
    expect(count(left)).toBe(10 * Math.floor(FULL * 0.2)); // it has not fought again
    expect(+left.hex.split(',')[0]!).toBeGreaterThan(44);
    expect(aim(g)).toBeUndefined();
  });
  it('asks again when the place has changed hands before its march: whether it can win there, and whether it may want it from the new holder', () => {
    const own = ['2,0', '4,0', '6,0', '8,0'].map((hex, i) => ({ name: `Farm${i}`, faction: 'valley' as const, hex, size: 3 }));
    const after = (men: number, lost: boolean): Game => {
      const g = add(add(add(want(scene('valley', { more: [...world().more!, ...own] }), { stage: 'attack', armies: [2] }), 1, 'valley', '35,0', foot(200, men)), 2, 'cascadia', '50,0', foot(100, 10)), 3, 'cascadia', '60,0', foot(300, 4));
      if (lost) g.s = { ...g.s, regions: { ...g.s.regions, ...Object.fromEntries(own.map(o => [`r-${o.name}`, 'southland' as const])) } };
      g.do({ kind: 'march', army: 1, to: '40,0' }).do(end);
      expect(g.s.regions['r-Groom']).toBe('valley');
      return g;
    };
    expect(after(2, false).s.battle).toMatchObject({ attacker: 2, defender: 1 });
    for (const g of [after(12, false), after(2, true)]) { expect(g.s.battle).toBeUndefined(); expect(aim(g)).toBeUndefined(); }
  });
  it('comes to the player as a battle to fight, and is told as one, with not a word of what it is after before that', () => {
    const g = at(scene('basin'), 2);
    set(g, '75,0');
    run(g, 0);
    const words: string[] = [];
    for (let i = 0; i < 6 && !g.s.battle; i++) { g.s = poor(g.s); g.do(end); if (!g.s.battle) words.push(g.text); }
    expect(g.s.battle).toMatchObject({ attacker: 1, defender: 0, place: GROOM });
    expect(g.text).toContain('attacks the garrison of Groom.');
    expect(words.join(' ')).not.toMatch(/\baims?\b|\bwar\b|wants|means to/i);
  });
  /** The army that goes stands farther off, so that it takes more than a turn. */
  function set(g: Game, hex: string): void { g.s = put(want(g, { armies: [1], muster: hex }).s, 1, { hex }); }
  it('does not set out in winter', () => {
    const g = at(scene(), 1);
    g.s = { ...g.s, turn: 3 };
    want(g, { armies: [1], muster: '50,0' }).do(end);
    expect(aim(g)?.stage).toBe('gather');
    expect(aim(g.do(end))?.stage).toBe('attack');
  });
  it('takes the place it wants and none it passes, and the aim is over then', () => {
    const more = [...world().more!, { name: 'Dayville', faction: 'basin' as const, hex: '46,0', size: 3 }], g = run(at(scene('southland', { more }), 0), 1);
    expect([g.s.regions['r-Groom'], g.s.regions['r-Dayville']]).toEqual(['cascadia', 'basin']);
    expect(aim(run(g, 1))).toBeUndefined();
  });
});

describe('giving up', () => {
  const out = (units: number, a: Partial<WarAim> = {}): Game => add(add(want(scene(), { stage: 'attack', armies: [1], muster: '60,0', ...a }), 1, 'cascadia', '55,0', foot(100, units)), 3, 'cascadia', '60,0', foot(300, 4));
  it('drops an aim that has become hopeless and goes home', () => {
    const g = inside(out(8), GROOM, foot(400, 14, 80, 'heavy')).do(end);
    expect(aim(g)).toBeUndefined();
    expect(armies(g, 'cascadia')[0]!.hex).toBe('60,0');
    const h = inside(add(add(want(scene(), { armies: [1] }), 1, 'cascadia', '50,0', foot(100, 4)), 3, 'cascadia', '60,0', foot(300, 3)), GROOM, foot(400, 14, 80, 'heavy'));
    expect(chanceAt(readLand(small(world())), h.s, h.s.armies.flatMap(a => a.units), readLand(small(world())).placeById.get(GROOM)!)).toBeLessThan(AIM_HOPE);
    expect(aim(h.do(end))).toBeUndefined();
  });
  it('drops one that has taken too long, and not a turn before', () => {
    // Even odds: neither hopeless nor sure enough to go.
    const even = (since: number): Game => { const g = inside(add(add(scene(), 1, 'cascadia', '50,0', foot(100, 10)), 3, 'cascadia', '60,0', foot(300, 1)), GROOM, foot(400, 8)); g.s = { ...g.s, turn: 20 }; return want(g, { armies: [1], since }).do(end); };
    expect(aim(even(21 - AIM_TURNS + 1))).toMatchObject({ stage: 'gather', place: GROOM });
    expect(aim(even(21 - AIM_TURNS))).toBeUndefined();
  });
  it('drops one when somebody it cannot beat bars the only way, and does not wait there', () => {
    const g = add(out(8), 5, 'valley', '45,0', foot(600, 14, 80, 'heavy')).do(end);
    expect(aim(g)).toBeUndefined();
    expect(armies(g, 'cascadia')[0]!.hex).toBe('60,0');
    expect(aim(add(out(8), 5, 'valley', '45,0', foot(600, 1)).do(end))).toBeDefined();
  });
  it('turns back when the seat is in danger from somebody whom those who stayed cannot stop', () => {
    const g = add(out(8), 4, 'southland', '68,0', foot(500, 9));
    expect(aim(g.do(end))).toBeUndefined();
    expect(+armies(g, 'cascadia')[0]!.hex.split(',')[0]!).toBeGreaterThan(55); // it was at 55, on its way to 40
    expect(aim(add(out(8), 4, 'southland', '68,0', foot(500, 2)).do(end))).toMatchObject({ stage: 'attack', armies: [1] });
  });
  it('an aim whose place is not on the map, whose armies are gone or whose meeting place is lost is put right or dropped', () => {
    expect(aim(out(8, { place: 'capital:nowhere' }).do(end))).toBeUndefined();
    expect(aim(out(8, { armies: [77] }).do(end))).toBeUndefined();
    const g = out(8, { stage: 'gather', armies: [77], muster: '3,3' }).do(end);
    expect(aim(g)?.armies ?? [1]).toEqual([1]);
    expect(aim(g)?.muster).not.toBe('3,3');
    // The player's faction never has one.
    expect(aim(want(scene(), {}, 'southland').do(end), 'southland')).toBeUndefined();
  });
});

describe('what it has won', () => {
  const l = readLand(small(world())), won = (g: Game): Game => { g.s = { ...g.s, regions: { ...g.s.regions, 'r-Groom': 'cascadia' } }; return inside(add(g, 1, 'cascadia', '40,0', foot(100, 8)), GROOM, foot(400, 1)); };
  const holds = (g: Game): boolean => holdsOn(l, g.s, g.s.armies.find(a => a.id === 1)!);
  it('an army holds as long as an enemy near would take the place from the garrison and somebody else guards the seat', () => {
    const guard = (g: Game): Game => add(g, 3, 'cascadia', '60,0', foot(300, 4)), foe = (g: Game, hex: string): Game => add(g, 2, 'basin', hex, foot(500, 6));
    expect(holds(foe(guard(won(scene())), '33,0'))).toBe(true);
    expect(holds(guard(won(scene())))).toBe(false);
    expect(holds(foe(guard(won(scene())), '20,0'))).toBe(false);
    expect(holds(foe(won(scene()), '33,0'))).toBe(false);
    // With nobody near it goes home.
    expect(armies(run(guard(won(scene())), 3), 'cascadia').every(a => a.hex === '60,0' || a.hex === '50,0')).toBe(true);
  });
});

describe('raising men for it', () => {
  const api = createCampaign(realWorld());
  it('trains more with an aim than without, out of the same coin, grain, men and bronze', () => {
    STEWARD_SMITHS.on = false; // so that coin goes into men and nothing else
    const field = (s: CampaignState, f: FactionCode): number => s.armies.filter(a => a.faction === f).reduce((n, a) => n + a.units.length, 0) + s.economy!.training.filter(t => holderOf(s, land.placeById.get(t.place)!) === f).length + land.places.filter(p => holderOf(s, p) === f).reduce((n, p) => n + (s.garrisons?.[p.id]?.length ?? 0), 0);
    const after = (f: FactionCode, with_: boolean): { units: number; coin: number } => {
      const s0 = api.newGame({ seed: 1, faction: 'southland' }), far = land.places.find(p => p.seat && p.home === 'valley')!, g = new Game(api, s0);
      for (let i = 0; i < 10; i++) {
        // Out of reach of its armies by strength, so that it goes on gathering: only the raising is looked at.
        g.s = with_ ? { ...g.s, aims: { [f]: { place: far.id, since: g.s.turn, stage: 'gather', muster: land.posts[f][0]!.hex, armies: [s0.armies.find(a => a.faction === f)!.id] } } } : (({ aims: _, ...rest }) => rest)(g.s);
        g.do(end);
        expect(g.s.economy!.treasury[f]!.coin).toBeGreaterThanOrEqual(0);
      }
      return { units: field(g.s, f), coin: g.s.economy!.treasury[f]!.coin };
    };
    for (const f of ['basin', 'cascadia'] as const) { const plain = after(f, false), war = after(f, true); expect(war.units, f).toBeGreaterThan(plain.units); expect(war.coin, f).toBeLessThan(plain.coin); }
    STEWARD_SMITHS.on = true;
  }, 60_000);
});

describe('it repeats', () => {
  const api = createCampaign(realWorld());
  const on = (s: CampaignState, again: boolean, turns: number): { s: CampaignState; aims: number } => { let aims = 0; const g = new Game(api, s); run(g, turns, () => { if (g.s.aims) aims++; if (again) g.s = reload(g.s); }, s => s); return { s: g.s, aims }; };
  it('the same seed gives the same aims, saved and loaded in the middle of them or not, and another seed gives others', () => {
    warlike('middle');
    const s = api.newGame({ seed: 7, faction: 'cascadia' }), one = on(s, false, 16), two = on(s, true, 16);
    expect(one.aims).toBeGreaterThan(5);
    expect(api.hash(two.s)).toBe(api.hash(one.s));
    expect(api.hash(on(api.newGame({ seed: 8, faction: 'cascadia' }), false, 16).s)).not.toBe(api.hash(one.s));
  }, 60_000);
  it('an old save has none, loads, and its factions choose when their turn comes', () => {
    warlike('fierce');
    const { state } = JSON.parse(readFileSync('tests/saves/old/format-1.json', 'utf8')) as SaveFile;
    expect(state).not.toHaveProperty('aims');
    const start = state.battle ? new Game(api, state).do(api.settling!(state)!.order).s : state, done = on(start, false, 12);
    expect(done.aims).toBeGreaterThan(0);
    for (const a of done.s.armies) if (a.faction === done.s.player) expect(aimOf(done.s, a)).toBeUndefined();
  }, 60_000);
  it('the player reads nothing of an aim in the news of ten years, and no answer of the engine has one in it', () => {
    warlike('fierce');
    const g = new Game(api, api.newGame({ seed: 3, faction: 'southland' })), words: string[] = [];
    let aims = 0;
    run(g, 40, () => { words.push(g.text); if (g.s.aims) aims++; }, s => s);
    expect(aims).toBeGreaterThan(10);
    expect(words.join(' ')).not.toMatch(/\baims?\b|gather|muster/i);
    const views = [api.realm(g.s), [...api.sight(g.s)], [...api.places(g.s).values()], api.summary(g.s)];
    expect(JSON.stringify(views)).not.toMatch(/"(aims?|muster|stage)"/);
  }, 60_000);
});
