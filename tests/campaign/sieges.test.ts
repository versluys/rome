// Sieges in the campaign (#373): camping before a wall of stone, what is built there, what ends it, the battle that comes of it, what the player hears, and how a steward does it.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { withBuilt } from '../../src/campaign/built';
import { readLand } from '../../src/campaign/land';
import { withRelation } from '../../src/campaign/peace';
import { garrisonSize } from '../../src/campaign/start';
import { SETTLE_HOLDS, SETTLE_SHUT, SIEGE } from '../../src/campaign/rules';
import { chances } from '../../src/campaign/settle';
import { FACTIONS, type CampaignState, type CampaignUnit } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours, stepCost } from '../../src/shared/march';
import { fed, Game, put, realWorld, reload, sent, warlike } from './world';

const world = realWorld(), api = createCampaign(world), land = readLand(world);
warlike('never');
const seatOf = (f: FactionCode) => land.places.find(p => p.seat && p.home === f)!;
const beside = (hex: string): string => neighbours(hex).filter(h => !land.placeAt.has(h) && Number.isFinite(stepCost(land.map, h, hex, { season: 'spring' })) && Number.isFinite(stepCost(land.map, hex, h, { season: 'spring' })))[0]!;
/** Another hex beside the seat of Morivik. */
const beside2 = (): string => neighbours(HIS.hex).filter(h => h !== SPOT && !land.placeAt.has(h) && Number.isFinite(stepCost(land.map, h, HIS.hex, { season: 'spring' })))[0]!;
const units = (t: string, men: number, n: number, id: number): CampaignUnit[] => Array.from({ length: n }, (_, i) => ({ id: id + i, t, name: `Unit ${id + i}`, men }));
const HIS = seatOf('cascadia'), MINE = seatOf('basin'), SPOT = beside(HIS.hex);
/** Everybody at war and nobody but the armies of two factions, Tallas (the player) and Morivik. `foe`: men behind the wall. The player's army stands beside the seat of Morivik. */
function scene(o: { foe?: number; at?: string; player?: FactionCode; foot?: string } = {}): Game {
  const s = api.newGame({ seed: 5, faction: o.player ?? 'basin' }), a = s.armies.find(x => x.faction === 'basin')!, b = s.armies.find(x => x.faction === 'cascadia')!;
  const next = { ...s, nextId: 20_000, armies: [a, b], garrisons: { ...s.garrisons, [HIS.id]: units('heavy', 60, o.foe ?? 2, 9000) } };
  // His own army is far from everything, or it would come home.
  return new Game(api, fed(put(put(next, b.id, { hex: land.places.find(p => p.home === 'cascadia' && p.kind === 'capital' && !p.seat)!.hex, units: units('archer', 1, 1, 9500) }), a.id, { hex: o.at ?? SPOT, ...(o.foot && { units: units(o.foot, 60, 6, 9600) }) })));
}
const id = (g: Game): number => g.army('basin').id;
const camp = (g: Game, builds: 'ram' | 'roof' = 'ram', place = HIS.id) => ({ kind: 'camp', army: id(g), place, builds }) as const;
const end = (g: Game): Game => { g.s = fed(g.s); return g.do({ kind: 'endTurn' }); };
const campNews = (g: Game): string[] => g.events.filter(e => e.kind === 'camp').map(e => e.text);

describe('camping before a wall of stone', () => {
  it('takes the march of this turn and is ready when the next begins', () => {
    const g = scene();
    expect(api.camps!(g.s, id(g), HIS.id)!.map(x => [x.builds, x.turns, x.ok])).toEqual([['ram', 1, true], ['roof', 1, true]]);
    g.do(camp(g));
    expect(g.army('basin')).toMatchObject({ hex: SPOT, left: 0, camp: { place: HIS.id, builds: 'ram', ready: g.s.turn + SIEGE.turns.ram } });
    expect(g.no(camp(g))).toMatch(/is building that already\.$/);
    end(g);
    expect(campNews(g)).toEqual([expect.stringMatching(/^No grain gets into /), expect.stringMatching(/^The ram before .* is ready\. The .* can attack with it\.$/)]);
    expect(g.army('basin').camp).toBeDefined();
    expect(g.no(camp(g))).toMatch(/^The ram before .* is ready\.$/);
  });

  it('the battle has the shut gate and what was built, and before that only axes', () => {
    for (const [builds, has] of [['ram', { ram: true }], ['roof', { roof: true }]] as const) {
      const g = scene().do(camp(scene(), builds));
      expect(end(g).do({ kind: 'march', army: id(g), to: HIS.hex }).s.battle).toMatchObject({ place: HIS.id, siege: { gate: SIEGE.gate, ...has } });
    }
    const g = scene();
    expect(g.do({ kind: 'march', army: id(g), to: HIS.hex }).s.battle!.siege).toEqual({ gate: SIEGE.gate });
  });

  it('without a wall there is nothing to build, and the gate stands open as ever', () => {
    const g = scene(), bare = { ...g.s, economy: withBuilt(g.s, HIS, {}).economy! };
    expect(api.camps!(bare, id(g), HIS.id)).toBeNull();
    expect(new Game(api, bare).no(camp(g))).toBe(`${HIS.name} has no wall of stone. Its gate stands open.`);
    expect(new Game(api, bare).do({ kind: 'march', army: id(g), to: HIS.hex }).s.battle).not.toHaveProperty('siege');
    expect(api.camps!(g.s, id(g), MINE.id)).toBeNull();
  });

  it('is refused in words: too far away, at peace, without foot, with no march left', () => {
    const far = scene({ at: MINE.hex }), at = scene();
    expect(far.no(camp(far))).toMatch(/has to stand beside/);
    expect(new Game(api, put(at.s, id(at), { left: 0 })).no(camp(at))).toMatch(/has no march left\. It can begin next turn\.$/);
    const horse = scene({ foot: 'archer' });
    expect(horse.no(camp(horse))).toMatch(/^Only foot soldiers can do that work/);
    const peace = withRelation(at.s, 'basin', 'cascadia', { stance: 'peace', since: 1 });
    expect(new Game(api, peace).no(camp(at))).toBe('You are at peace with Morivik. Declare war first.');
    expect(api.camps!(peace, id(at), HIS.id)!.every(x => typeof x.ok === 'string')).toBe(true);
    expect(at.no(camp(at, 'ram', 'capital:nowhere'))).toBe('There is no such place.');
  });

  it('another engine begins anew', () => {
    const g = end(scene().do(camp(scene())));
    g.do(camp(g, 'roof'));
    expect(g.army('basin').camp).toEqual({ place: HIS.id, builds: 'roof', ready: g.s.turn + 1 });
  });

  it('a march ends it and leaves the engine behind, and so do peace and a wall that is gone', () => {
    const away = neighbours(SPOT).find(h => h !== HIS.hex && !land.placeAt.has(h) && Number.isFinite(stepCost(land.map, SPOT, h, { season: 'summer' })))!;
    const ready = (): Game => end(scene().do(camp(scene())));
    const g = ready();
    g.do({ kind: 'march', army: id(g), to: away });
    expect(g.army('basin')).not.toHaveProperty('camp');
    expect(campNews(g)).toEqual([expect.stringMatching(/ leaves its ram before .* behind\.$/)]);
    for (const change of [(s: CampaignState) => withRelation(s, 'basin', 'cascadia', { stance: 'peace', since: 1 }), (s: CampaignState) => ({ ...s, economy: withBuilt(s, HIS, {}).economy! })]) {
      const x = ready();
      x.s = change(x.s);
      expect(end(x).army('basin')).not.toHaveProperty('camp');
    }
  });

  it('a battle ends it, won or lost, and a city that is taken loses its wall', () => {
    const lost = end(scene().do(camp(scene())));
    lost.do({ kind: 'march', army: id(lost), to: HIS.hex }).fight(1, [0.5, 0.9]);
    expect(lost.army('basin')).not.toHaveProperty('camp');
    const won = end(scene().do(camp(scene())));
    won.do({ kind: 'march', army: id(won), to: HIS.hex }).fight(0, [0.8, 0.1]);
    expect(won.army('basin').hex).toBe(HIS.hex);
    expect(won.army('basin')).not.toHaveProperty('camp');
    expect(api.places(won.s).get(HIS.id)).not.toHaveProperty('walled');
    expect(campNews(won)).toEqual([]);
  });

  it('an empty city is simply taken, wall or not', () => {
    const g = scene(), { [HIS.id]: _, ...others } = g.s.garrisons!;
    g.s = { ...g.s, garrisons: others };
    g.do({ kind: 'march', army: id(g), to: HIS.hex });
    expect(g.s.battle).toBeUndefined();
    expect(g.s.regions[HIS.region]).toBe('basin');
  });

  it('a loaded save goes on the same', () => {
    const g = scene(), a = g.do(camp(g)), b = new Game(createCampaign(world), reload(a.s));
    expect(api.hash(end(a).s)).toBe(api.hash(end(b).s));
  });
});

describe('hunger behind the wall', () => {
  const inside = (g: Game): number => (g.s.garrisons![HIS.id] ?? []).reduce((n, u) => n + u.men, 0);
  it('costs those inside a share of their men each season of a camp, and the one who sees it hears of it', () => {
    const g = scene({ foe: 5 }), had = inside(g), left = (n: number): number => n - Math.floor((n * SIEGE.hunger + 50) / 100);
    end(g);
    expect(inside(g)).toBe(had);
    end(g.do(camp(g)));
    expect(inside(g)).toBe(5 * left(60));
    expect(campNews(g)[0]).toBe(`No grain gets into ${HIS.name}. Hunger costs those inside ${had - inside(g)} men.`);
    end(g);
    expect(inside(g)).toBe(5 * left(left(60)));
  });
  it('counts once for two camps, spares the last man, and takes from an army inside too', () => {
    const g = scene(), a = g.army('basin'), b = g.army('cascadia'), two = beside2();
    g.s = put({ ...g.s, garrisons: { ...g.s.garrisons, [HIS.id]: units('heavy', 1, 1, 9000) }, armies: [...g.s.armies, { ...a, id: 15_000, hex: two, units: units('heavy', 60, 6, 15_100) }] }, b.id, { hex: HIS.hex, units: units('heavy', 80, 1, 9500) });
    for (const army of [a.id, 15_000]) g.do({ kind: 'camp', army, place: HIS.id, builds: 'ram' });
    end(g);
    expect(inside(g)).toBe(1);
    expect(g.army('cascadia').units[0]!.men).toBe(80 - Math.floor((80 * SIEGE.hunger + 50) / 100));
  });
  it('a player whose city it is hears it too, and nobody else', () => {
    const g = scene({ player: 'cascadia' }), s = put(g.s, id(g), { camp: { place: HIS.id, builds: 'ram', ready: g.s.turn + 1 } });
    expect(end(new Game(api, s)).text).toMatch(new RegExp(`No grain gets into ${HIS.name}\\. Hunger costs those inside \\d+ men\\.`));
    expect(end(new Game(api, { ...s, player: 'southland' })).text).not.toContain('Hunger');
  });
});

describe('settling a battle at a shut gate', () => {
  it('is hardest with axes, and harder than at an open gate in every way', () => {
    const [mine, his] = [units('heavy', 100, 10, 1), units('heavy', 100, 6, 100)], chance = (how: 'gate' | 'ram' | 'roof' | 'axes') => chances(mine, his, how).ratio;
    for (const how of ['ram', 'roof', 'axes'] as const) { expect(chance(how)).toBeLessThan(chance('gate')); expect(SETTLE_SHUT[how].holds).toBeGreaterThan(SETTLE_HOLDS.gate); }
    expect(chance('axes')).toBeLessThan(Math.min(chance('ram'), chance('roof')));
  });
  it('the offer goes by what the army has built', () => {
    const at = (builds?: 'ram') => { const g = scene({ foe: 8 }); if (builds) end(g.do(camp(g, builds))); else end(g); return api.settling!(g.do({ kind: 'march', army: id(g), to: HIS.hex }).s)!; };
    expect(at('ram').odds!).toBeGreaterThanOrEqual(at().odds!);
  });
});

describe('a steward before a wall of stone', () => {
  /** Tallas is the computer's now, and out for the seat of Morivik, whom the player leads. */
  const steward = (foe = 1): Game => { const g = scene({ player: 'cascadia', foe }); return new Game(api, sent(g.s, id(g), HIS.id)); };
  it('camps first and attacks the turn after, and the player hears of the camp', () => {
    const g = end(steward());
    expect(g.s.battle).toBeUndefined();
    expect(g.army('basin')).toMatchObject({ camp: { place: HIS.id, builds: 'ram', ready: g.s.turn + 1 } });
    expect(neighbours(HIS.hex)).toContain(g.army('basin').hex);
    expect(campNews(g)).toEqual([expect.stringMatching(new RegExp(`camps before ${HIS.name}( and builds a ram)?\\.$`))]);
    end(g);
    expect(g.s.battle).toMatchObject({ attacker: id(g), place: HIS.id, siege: { gate: SIEGE.gate, ram: true } });
  });
  it('comes up to the city from farther away, stops beside it and does not attack with axes', () => {
    const g = steward(), from = neighbours(SPOT).filter(h => !neighbours(HIS.hex).includes(h) && h !== HIS.hex && !land.placeAt.has(h) && Number.isFinite(stepCost(land.map, h, SPOT, { season: 'summer' })))[0]!;
    g.s = put(g.s, id(g), { hex: from });
    for (let i = 0; i < 4 && !g.s.battle; i++) end(g);
    expect(g.s.battle).toMatchObject({ place: HIS.id, siege: { ram: true } });
  });
  it('walks into an empty one at once', () => {
    const g = steward(), { [HIS.id]: _, ...others } = g.s.garrisons!;
    g.s = { ...g.s, garrisons: others };
    end(g);
    expect(g.s.regions[HIS.region]).toBe('basin');
  });
  it('the player hears nothing of a camp before the city of another', () => {
    const g = steward();
    g.s = { ...g.s, player: 'valley', heir: 'tavian' };
    end(g);
    expect(g.army('basin').camp).toBeDefined();
    expect(campNews(g)).toEqual([]);
  });
  it('none of the four has a seat with fewer men behind the wall than a garrison at the start', () => {
    const s = api.newGame({ seed: 1, faction: 'basin' });
    for (const f of FACTIONS) expect((s.garrisons![seatOf(f).id] ?? []).length).toBeGreaterThanOrEqual(garrisonSize(seatOf(f)));
  });
});
