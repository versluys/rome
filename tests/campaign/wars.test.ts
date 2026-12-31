// The wars of the factions nobody plays (#326): they fight each other by the same rules as the player, their battles are settled
// inside the turn, a steward now and then goes for a weak neighbor, and the tin road outlives it.
import type { SideId } from '../../src/shared/campaign';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { offers } from '../../src/campaign/caravans';
import { mined } from '../../src/campaign/metal';
import { trades } from '../../src/campaign/partners';
import { friends, holderOf } from '../../src/campaign/places';
import { STEWARD_SPARES, STEWARD_WAR } from '../../src/campaign/rules';
import { FACTIONS, type CampaignArmy, type CampaignState, type CampaignUnit, type SaveFile } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { land } from './tin';
import { play } from './wars/play';
import { count, fed, Game, mainOnly, put, realWorld, reload, row, sent, small, warlike, type Small } from './world';

const foot = (id: number, n: number, t = 'warband'): CampaignUnit[] => Array.from({ length: Math.ceil(n / 80) }, (_, i) => ({ id: id + i, t, name: `Foot ${id + i}`, men: Math.min(80, n - i * 80) }));
const end = { kind: 'endTurn' } as const;
const strip = (a: number, b: number): string[] => row(b + 1).slice(a);
/** Two hexes nobody can march to, 8 and 3 from the middle of the lane, for the player to look from. */
const LOOKOUTS = ['42,8', '41,3'];
/** A lane: Aquilar's seat at 0,0, Tallas's at 30,0 with Groom at 40,0, Morivik's at 60,0 with Hood at 50,0. Almadena plays, far off at 99,0, or whoever is named. */
const scene = (player: FactionCode = 'southland', o: Partial<Small> = {}): Game => {
  const api = createCampaign(small({
    hexes: [...row(100), ...LOOKOUTS], seats: { valley: '0,0', basin: '30,0', cascadia: '60,0', southland: '99,0' }, rules: { allowance: 12 },
    more: [{ name: 'Groom', faction: 'basin', hex: '40,0', hexes: strip(31, 44), size: 3 }, { name: 'Hood', faction: 'cascadia', hex: '50,0', hexes: strip(45, 59), size: 3 }], ...o,
  })), s = { ...mainOnly(api.newGame({ seed: 5, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) })), turn: 1, nextId: 5000, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } };
  return new Game(api, fed(s));
};
const set = (g: Game, f: SideId, c: Partial<CampaignArmy>): Game => { g.s = put(g.s, g.army(f).id, c); return g; };
const drop = (g: Game, ...fs: SideId[]): Game => { g.s = { ...g.s, armies: g.s.armies.filter(a => !fs.includes(a.faction)) }; return g; };
const inside = (g: Game, place: string, units: CampaignUnit[]): Game => { g.s = { ...g.s, garrisons: { ...g.s.garrisons, [place]: units } }; return g; };
const GROOM = 'capital:r-Groom', HOOD = 'capital:r-Hood';

beforeEach(() => warlike('never'));

describe('a battle between two others', () => {
  /** Tallas goes for Morivik's men in its land. Its army has the lower id, so it marches first. */
  const met = (player: FactionCode): Game => set(set(drop(scene(player), 'valley'), 'basin', { hex: '37,0', units: foot(1000, 480) }), 'cascadia', { hex: '42,0', units: foot(1100, 400) });
  it('ends as the same battle does when the player is in it and has it settled, and stops nobody', () => {
    const his = met('cascadia').do(end), theirs = met('southland').do(end);
    expect(his.s.battle).toMatchObject({ attacker: his.army('basin').id, defender: his.army('cascadia').id });
    his.do(his.api.settling!(his.s)!.order);
    expect(theirs.s.battle).toBeUndefined();
    const shape = (g: Game) => ({ hex: g.army('basin').hex, men: g.s.armies.filter(a => a.faction !== 'southland').map(a => [a.id, a.units]), garrisons: g.s.garrisons, regions: g.s.regions, towns: g.s.towns });
    expect(shape(theirs)).toEqual(shape(his));
    // Whoever has lost and not marched yet has his turn after it, and goes home.
    expect([his.army('cascadia').hex, theirs.army('cascadia').hex]).toEqual(['52,0', '60,0']);
    expect([theirs.s.won, theirs.s.lost]).toEqual([0, 0]);
  });
  it('is not told when he does not see it, in one line without a number from afar, and with the losses from close by', () => {
    const told = (hex: string): string[] => { const g = met('southland'); set(g, 'southland', { hex, units: foot(1200, 80) }); g.do(end); return g.events.filter(e => e.kind === 'battle' || e.kind === 'met').map(e => e.text); };
    expect(told('90,0')).toEqual([]);
    const [rough, ...more] = told(LOOKOUTS[0]!), [full] = told(LOOKOUTS[1]!);
    expect(more).toEqual([]);
    expect(rough).toMatch(/^The (Morivik|Tallas) army of Captain \w+ beats( back)? the (Morivik|Tallas) army of Captain \w+ in the Groom region\.$/);
    expect(full).toMatch(/ They lose \d+ men and \d+ men\./);
  });
  it('one far smaller runs and is not fought, as from the player', () => {
    const g = met('southland');
    set(g, 'cascadia', { units: foot(1100, 60) }).do(end);
    expect(count(g.army('cascadia'))).toBe(60);
    expect(g.army('cascadia').hex).not.toBe('42,0');
  });
});

describe('what was theirs', () => {
  it('they take back from whoever holds it, and say so in one line', () => {
    const g = drop(scene(), 'valley', 'basin');
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-Hood': 'basin' } };
    set(g, 'cascadia', { units: foot(1000, 480) }).do(end);
    expect(g.s.regions['r-Hood']).toBe('cascadia');
    expect(g.events.filter(e => e.kind === 'taken').map(e => e.text)).toEqual(['Morivik takes Hood from Tallas.']);
    expect(g.events.find(e => e.kind === 'taken')).not.toHaveProperty('army');
  });
  it('nobody loses a place to an army that only passes: it takes what it set out for', () => {
    // Groom stands empty on the way to Tallas's seat, which Morivik is after.
    const g = drop(scene('southland', { rules: { allowance: 40 } }), 'valley', 'basin');
    set(g, 'cascadia', { hex: '60,0', units: foot(1000, 800) });
    g.s = sent(g.s, g.army('cascadia').id, 'capital:r-basin');
    g.do(end);
    expect([g.s.regions['r-basin'], g.s.regions['r-Groom']]).toEqual(['cascadia', 'basin']);
  });
  it('a town he has not found that changes hands is not told', () => {
    const g = drop(scene('southland', { towns: [{ id: 'alamo', name: 'Alamo', hex: '46,0', region: 'r-Hood' }] }), 'valley', 'basin');
    g.s = { ...g.s, towns: { alamo: 'basin' } };
    set(g, 'cascadia', { hex: '50,0', units: foot(1000, 480) }).do(end);
    expect(g.s.towns['alamo']).toBe('cascadia');
    expect(g.text).not.toMatch(/Alamo|takes/);
  });
});

describe('a war of their own', () => {
  const ready = (looks = 100): Game => { STEWARD_WAR.looks = looks; return set(drop(scene(), 'valley', 'basin'), 'cascadia', { units: foot(1000, 800) }); };
  const run = (g: Game, turns: number): Game => { for (let i = 0; i < turns; i++) { g.s = fed(g.s); g.do(end); } return g; };
  it('is for a weak place next door, and leaves a garrison there of the size such a place has', () => {
    const g = run(inside(ready(), GROOM, foot(1500, 60)), 3);
    expect(g.s.regions['r-Groom']).toBe('cascadia');
    expect(g.s.garrisons![GROOM]).toHaveLength(1);
  });
  it('is never started when he does not look for one, against a strong garrison, or with a strong army beside it', () => {
    expect(run(ready(0), 6).s.regions['r-Groom']).toBe('basin');
    expect(run(inside(ready(), GROOM, foot(1500, 800, 'heavy')), 3).s.regions['r-Groom']).toBe('basin');
    const g = ready();
    g.s = { ...g.s, armies: [...g.s.armies, { ...g.army('cascadia'), id: 4000, faction: 'basin', name: 'Tallas army', hex: '33,0', units: foot(4001, 960, 'heavy') }] };
    expect(run(g, 1).army('cascadia').goal ?? g.army('cascadia').hex).toBe('60,0');
  });
  it('does not begin in winter', () => {
    const g = ready();
    g.s = { ...g.s, turn: 3 };
    expect(g.do(end).army('cascadia')).toMatchObject({ hex: '60,0' });
    expect(g.army('cascadia').goal).toBeUndefined();
  });
  it('spares a faction that has lost much of its land', () => {
    // Tallas began with two regions; with one left it has fewer than the share that is spared.
    expect(50).toBeLessThan(STEWARD_SPARES);
    const g = ready();
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-basin': 'valley' } };
    expect(run(g, 4).s.regions['r-Groom']).toBe('basin');
  });
  it('can be on the player too, and comes to him as a battle to fight', () => {
    STEWARD_WAR.looks = 100;
    const g = inside(set(drop(scene('basin'), 'valley'), 'cascadia', { units: foot(1000, 800) }), GROOM, foot(1500, 60));
    set(g, 'basin', { hex: '2,0', units: foot(1100, 80) });
    for (let i = 0; i < 4 && !g.s.battle; i++) g.do(end);
    expect(g.s.battle).toMatchObject({ defender: 0, place: GROOM });
    expect(g.text).toContain('attacks the garrison of Groom.');
  });
});

describe('the tin road', () => {
  const api = createCampaign(realWorld()), fresh = (faction: FactionCode, seed = 1): CampaignState => api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
  it('makes friends of Tallas and Almadena, and of no others', () => {
    const pairs = FACTIONS.flatMap((a, i) => FACTIONS.slice(i + 1).filter(b => trades(land, fresh('valley'), a, b)).map(b => [a, b]));
    expect(pairs).toEqual([['basin', 'southland']]);
    expect(friends(land, fresh('valley'), 'basin', 'southland')).toBe(true);
    // The player decides for himself.
    for (const f of ['basin', 'southland'] as const) expect(friends(land, fresh(f), 'basin', 'southland')).toBe(false);
  });
  it('a steward sells no metal of a mine he took: Tallas has tin from nobody but Almadena', () => {
    const s = fresh('cascadia'), mines = land.places.filter(p => p.home === 'southland' && p.kind === 'capital' && mined(land, s, p, 'tin')), stores = Object.fromEntries(mines.map(p => [p.id, { tin: 40 }]));
    const taken = { ...s, regions: { ...s.regions, ...Object.fromEntries(land.places.filter(p => p.kind === 'capital' && p.home === 'southland').map(p => [p.key, 'valley' as const])) }, economy: { ...s.economy!, stores } };
    expect(offers(land, { ...s, economy: { ...s.economy!, stores } }, 'basin', 'tin', 4).map(d => d.from)).toEqual(['southland']);
    expect(offers(land, taken, 'basin', 'tin', 4)).toEqual([]);
    // Nor what lies in store in a place of his own without such a mine (#342).
    const own = land.places.find(p => p.home === 'valley' && p.kind === 'capital' && !mined(land, s, p, 'tin'))!;
    expect(offers(land, { ...s, economy: { ...s.economy!, stores: { [own.id]: { tin: 40 } } } }, 'basin', 'tin', 4)).toEqual([]);
  });
  it('lives through ten years of wars, at every setting, and nobody is wiped out', () => {
    for (const level of ['quiet', 'middle', 'fierce'] as const) for (const [player, seed] of [['valley', 1], ['cascadia', 2]] as const) {
      const r = play(level, player, 'idle', seed), last = r.land.at(-1)!;
      console.log(`${level}, ${player} idle, seed ${seed}: land ${FACTIONS.map(f => last[f]).join(', ')}; ${r.others} battles between others, ${r.taken} places taken; attacked ${r.attacked} times; tin ${r.tin}, a road open in ${r.open} of 40 turns; the longest turn ${Math.round(r.worst)} ms`);
      expect(r.stray).toBe(0);
      expect(r.tin).toBeGreaterThan(0);
      expect(r.open).toBeGreaterThan(20);
      expect(r.taken).toBeGreaterThan(0);
      for (const f of FACTIONS) expect(last[f]).toBeGreaterThanOrEqual(5);
      expect(r.worst).toBeLessThan(500);
    }
  }, 60_000);
  it('Tallas and Almadena never take a place from each other', () => {
    warlike('fierce');
    const g = new Game(api, fresh('valley', 3));
    for (let i = 0; i < 24; i++) {
      const was = g.s;
      g.do(end);
      while (g.s.battle) g.do(api.settling!(g.s)!.order);
      for (const p of land.places) expect([holderOf(was, p), holderOf(g.s, p)].sort().join()).not.toBe('basin,southland');
    }
  }, 30_000);
});

describe('it repeats', () => {
  const api = createCampaign(realWorld());
  const on = (s: CampaignState, again: boolean, turns: number): CampaignState => { const g = new Game(api, s); for (let i = 0; i < turns; i++) { if (again) g.s = reload(g.s); g.do(end); while (g.s.battle) g.do(api.settling!(g.s)!.order); } return g.s; };
  it('the same seed gives the same wars, saved and loaded every turn or not', () => {
    warlike('fierce');
    for (const faction of ['basin', 'cascadia'] as const) { const s = api.newGame({ seed: 7, faction }); expect(api.hash(on(s, true, 16))).toBe(api.hash(on(s, false, 16))); }
  }, 60_000);
  it('an old save loads and its stewards go to war like any other', () => {
    warlike('middle');
    const { state } = JSON.parse(readFileSync('tests/saves/old/format-1.json', 'utf8')) as SaveFile;
    const start = state.battle ? new Game(api, state).do(api.settling!(state)!.order).s : state, s = on(start, false, 40);
    expect(s.turn).toBe(start.turn + 40);
    expect(api.hash(on(start, true, 40))).toBe(api.hash(s));
  }, 60_000);
});
