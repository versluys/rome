// The sound of the campaign map (#340): it only listens, it holds back, and it lets go of what it no longer needs.
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../src/campaign';
import type { CampaignEvent, CampaignState } from '../../src/shared/campaign';
import { seasonOf } from '../../src/shared/campaign';
import { SoundEngine } from '../../src/audio/engine';
import { MAP_LIMITS, MAP_LOOPS } from '../../src/audio/map';
import { BAD, BATTLE, GOOD, MAP_SORTS, OARS, ORDER, PLACES, REFUSED, TAP, TURN, WAGONS } from '../../src/audio/map-cues';
import { MapListener, verdict, type Books, type Cover, type Heard, type MapView, type Mover } from '../../src/audio/map-listener';
import { gainFor, SAID } from '../../src/audio/map-mix';
import { db, FEET, lufsOf, SORTS } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { realWorld } from '../campaign/world';
import { FakeContext, readOnly, settle } from './fakes';

const CUES = Object.fromEntries([...Object.keys(MAP_SORTS), FEET].map(c => [c, [`${c}.mp3`]]));
const PLACE_SET = new Set<string>(PLACES);
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); });

const books = (o: Partial<Books> = {}): Books => ({ seed: 1, turn: 2, player: 'basin', regions: { a: 'basin', b: 'valley', c: 'valley' }, towns: { t: 'basin' }, won: 0, lost: 0, ...o }) as Books;
type World = { -readonly [K in keyof MapView]: MapView[K] } & { camera: { tx: number; tz: number; dist: number }; list: { kind: Mover; x: number; z: number }[]; lie: Cover };
/** A plain of one kind, with nothing on it. The screen is as wide as the camera is far. */
const world = (o: Partial<World> = {}): World => {
  const w: World = { people: 'valley', camera: { tx: 0, tz: 0, dist: 150 }, list: [], lie: 'open', screen: (x, z) => [(2 * (x - w.camera.tx)) / w.camera.dist, (2 * (w.camera.tz - z)) / w.camera.dist], cover: () => w.lie, land: () => 'valley', river: () => Infinity, town: () => Infinity, season: () => 'spring', moving: () => w.list, showing: false, film: 0, ...o };
  return w;
};
async function rig(w: World = world(), o: { cues?: Record<string, string[]>; cap?: number; start?: Books; heard?: Heard; seconds?: number } = {}) {
  const ctx = new FakeContext(o.seconds ?? 2), asked: string[] = [];
  const engine = new SoundEngine(o.cues ?? CUES, new SoundSettings(null), o.cap ?? MAP_LIMITS.desktop, MAP_LOOPS, { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: p => { asked.push(p); return Promise.resolve(new ArrayBuffer(8)); }, lazy: true });
  const played: string[] = [], play = engine.play.bind(engine);
  engine.play = (c, x) => { const ok = play(c, x); if (ok) played.push(c); return ok; };
  engine.wake(); await settle();
  const l = new MapListener(engine, w, o.start ?? books(), o.heard);
  const run = async (seconds: number, each: () => void = () => undefined) => { for (let t = 0; t < seconds; t += 0.1) { l.frame(0.1); ctx.pass(0.1); each(); if (Math.round(t * 10) % 5 === 0) await settle(); } };
  const loops = () => Object.keys(engine.heard()).filter(c => MAP_LOOPS.includes(c));
  return { ctx, engine, l, run, played, asked, loops, w };
}
const ev = (o: Partial<CampaignEvent>): CampaignEvent => ({ text: '', ...o }) as CampaignEvent;

describe('sound changes no campaign', () => {
  const api = createCampaign(realWorld()), TURNS = 5;
  const play = async (loud: boolean): Promise<string[]> => {
    let s: CampaignState = api.newGame({ seed: 11, faction: 'basin' });
    const w = world({ season: () => seasonOf(s.turn) }), r = loud ? await rig(w, { start: readOnly(s) }) : null, hashes: string[] = [];
    for (let n = 0; hashes.length < TURNS && n < 60; n++) {
      const offer = s.battle ? api.settling!(s) : null, a = api.apply(s, offer ? offer.order : { kind: 'endTurn' });
      if (!a.ok) throw new Error(a.reason);
      const ended = a.state.turn > s.turn;
      s = a.state;
      if (r) { r.l.ordered(readOnly(a.events), readOnly(s)); for (const e of a.events) r.l.told(readOnly(e)); r.l.tapped(); await r.run(3); }
      if (ended) hashes.push(createHash('sha256').update(JSON.stringify(s)).digest('hex'));
    }
    if (r) expect(r.played.filter(c => c.startsWith('turn.')).length).toBe(TURNS);
    return hashes;
  };
  it('several turns end the same with sound on and off', async () => { const a = await play(false); expect(a.length).toBe(TURNS); expect(await play(true)).toEqual(a); }, 120_000);
});

describe('the place', () => {
  it.each([['forest', 'map.forest', 'spring'], ['sea', 'map.shore', 'summer'], ['sea', 'map.storm', 'winter'], ['bay', 'map.shore', 'winter'], ['open', 'map.wind', 'summer'], ['open', 'map.winter', 'winter'], ['snow', 'map.winter', 'summer']] as const)('over %s it is %s in %s', async (lie, cue, season) => {
    const r = await rig(world({ lie, season: () => season })); await r.run(5);
    expect(r.loops()).toContain(cue);
  });
  it('is never more than two loops, however he drags the map about, and all of them come and go', async () => {
    const lies: Cover[] = ['forest', 'sea', 'open', 'dry', 'snow', 'bay'], w = world(), r = await rig(w), seen = new Set<string>();
    w.river = x => Math.abs(x % 90); w.town = x => Math.abs((x + 40) % 130); w.cover = x => lies[Math.abs(Math.floor(x / 35)) % lies.length]!;
    let most = 0;
    for (let k = 0; k < 60; k++) { w.camera.tx += 23; w.camera.dist = k % 9 ? 150 : 1400; await r.run(0.3 + (k % 5) * 0.5, () => { const now = [...r.engine['beds'].keys()].filter(c => PLACE_SET.has(c)); now.forEach(c => seen.add(c)); most = Math.max(most, now.length); }); }
    expect(most).toBe(2); expect(seen.size).toBeGreaterThan(3);
  }, 30_000);
  it('fades from one to the next over more than a second, with no jump and no hole', async () => {
    const w = world({ lie: 'forest' }), r = await rig(w); await r.run(6);
    const levels = () => PLACES.map(c => r.engine.levelOf(c)), top = Math.max(...levels()); let was = levels(), jump = 0, least = 9;
    for (const [lie, near] of [['sea', Infinity], ['forest', 0], ['sea', Infinity]] as const) {
      w.lie = lie; w.river = w.town = () => near;
      await r.run(9, () => { const now = levels(); now.forEach((v, i) => { jump = Math.max(jump, Math.abs(v - was[i]!)); }); least = Math.min(least, Math.max(...now)); was = now; });
    }
    expect(r.engine.levelOf('map.forest')).toBe(0); expect(r.engine.levelOf('map.shore')).toBeGreaterThan(0);
    expect(jump / top).toBeLessThan(0.16); // a tenth of a second is at most a sixteenth of the way
    expect(least / top).toBeGreaterThan(0.3);
  });
  it('from high up there is only wind, and it is softer', async () => {
    const w = world({ lie: 'forest', river: () => 0, town: () => 0 }), r = await rig(w); await r.run(5);
    expect(r.loops().length).toBe(2);
    w.lie = 'open'; w.river = w.town = () => Infinity; await r.run(6); const low = r.engine.heard()['map.wind']!;
    Object.assign(w, { lie: 'forest', river: () => 0, town: () => 0 }); w.camera.dist = 1500; await r.run(7);
    expect(r.loops()).toEqual(['map.wind']); expect(r.engine.heard()['map.wind']!).toBeLessThan(low - 2);
  });
  it('winter sounds like winter in a city by a river too', async () => {
    const at = async (season: 'summer' | 'winter') => { const r = await rig(world({ town: () => 0, river: () => 0, season: () => season })); await r.run(5); return r.loops().sort(); };
    expect(await at('summer')).toEqual(['map.river', 'map.town']); expect(await at('winter')).toEqual(['map.town', 'map.winter']);
  });
  it('a cue without a file is silent and takes nobody the place', async () => {
    const { 'map.forest': _, ...cues } = CUES, r = await rig(world({ lie: 'forest' }), { cues }); await r.run(5);
    expect(r.loops()).toEqual(['map.wind']);
    const none = await rig(world(), { cues: {} }); none.l.tapped(); none.l.refused(); none.l.ordered([], books({ turn: 3 })); await none.run(3); expect(none.ctx.started).toBe(0);
  });
});

describe('what moves', () => {
  it('is heard from its side of the screen, and only while the map shows it', async () => {
    for (const [kind, cue] of [['army', FEET], ['fleet', OARS], ['caravan', WAGONS]] as const) {
      const w = world(), r = await rig(w); await r.run(2); expect(r.loops()).not.toContain(cue);
      expect(r.asked).not.toContain(undefined);
      w.list = [{ kind, x: 50, z: 0 }]; await r.run(2);
      expect(r.loops()).toContain(cue); expect(r.engine['beds'].get(cue)!.p).toBeGreaterThan(0.3);
      w.list = [{ kind, x: 500, z: 0 }]; await r.run(3); expect(r.loops()).not.toContain(cue); // off the screen
      w.list = []; await r.run(2); expect(r.engine['beds'].has(cue)).toBe(false);
    }
  });
  it('is one loop for a hundred of them, and at most 2 dB louder than one', async () => {
    const w = world({ list: [{ kind: 'caravan', x: 0, z: 0 }] }), r = await rig(w); await r.run(3); const one = r.engine.heard()[WAGONS]!;
    w.list = Array.from({ length: 100 }, () => ({ kind: 'caravan' as const, x: 0, z: 0 })); await r.run(3);
    expect(r.engine.heard()[WAGONS]! - one).toBeCloseTo(2, 0); expect(r.loops().filter(c => c === WAGONS)).toHaveLength(1);
  });
});

describe('single sounds', () => {
  it('the end of a battle is no order of his, on land or at sea', async () => {
    for (const kind of ['battle', 'seaBattle'] as const) { const r = await rig(world(), { start: books({ [kind]: {} as never }) }); r.l.ordered([], books()); await r.run(1); expect(r.played).toEqual([]); r.l.ordered([], books()); await r.run(1); expect(r.played).toEqual([ORDER]); }
  });
  it('a drumming finger never stacks, and an order is answered once', async () => {
    const r = await rig(); for (let k = 0; k < 40; k++) { r.l.tapped(); r.l.tapped(); r.l.frame(0.05); r.ctx.pass(0.05); }
    expect(r.played.length).toBeLessThanOrEqual(12);
    r.played.length = 0; r.l.ordered([], books()); r.l.tapped(); await r.run(1); expect(r.played).toEqual([ORDER]);
    r.l.refused(); r.l.tapped(); r.l.refused(); expect(r.played).toEqual([ORDER, REFUSED]);
  });
  it('the end of a turn plays the season that begins', async () => {
    const r = await rig(world({ season: () => 'summer' })); r.l.ordered([], books({ turn: 3 })); r.l.tapped(); await r.run(1); expect(r.played).toEqual([TURN.summer]);
  });
  it('ten pieces of news play one good and one bad sound, one after the other, also when the map opens anew', async () => {
    const heard: Heard = { turn: '', good: false, bad: false }, now = books({ turn: 3, regions: { a: 'valley', b: 'basin', c: 'basin' }, towns: { t: 'valley' } });
    const news = ['capital:a', 'capital:b', 'capital:c', 'town:t'].map(place => ev({ kind: 'taken', place: place as never })), r = await rig(world(), { heard });
    r.l.ordered(news, now); for (let k = 0; k < 3; k++) news.forEach(e => r.l.told(e));
    r.l.frame(0.1); expect(r.played).toEqual([TURN.spring]); await r.run(8); expect(r.played).toEqual([TURN.spring, BAD, GOOD]);
    const again = await rig(world(), { heard, start: books() }); again.l.ordered(news, now); news.forEach(e => again.l.told(e)); await again.run(6); expect(again.played).toEqual([TURN.spring]);
    again.l.ordered(news, books({ turn: 4 })); await again.run(3); again.l.told(ev({ kind: 'taken', place: 'capital:a' as never })); await again.run(3);
    expect(again.played).toEqual([TURN.spring, TURN.spring, GOOD]); // the next turn has its own
  });
  it('knows good news from bad by what he holds, and leaves out what is not his', () => {
    const was = books({ won: 1, lost: 1, fleets: [{ id: 5, faction: 'basin', ships: [1, 2] }, { id: 6, faction: 'valley', ships: [1] }] as never });
    const at = (place: string, r: Record<string, string>) => verdict(ev({ kind: 'taken', place: place as never }), was, { ...was, regions: { ...was.regions, ...r } } as Books);
    expect(at('capital:b', { b: 'basin' })).toBe('good'); expect(at('capital:a', { a: 'valley' })).toBe('bad'); expect(at('capital:b', { b: 'cascadia' })).toBeNull();
    const battle = ev({ kind: 'battle' }); expect(verdict(battle, was, { ...was, won: 2 })).toBe('good'); expect(verdict(battle, was, { ...was, lost: 2 })).toBe('bad'); expect(verdict(battle, was, was)).toBeNull();
    const less = { ...was, fleets: [{ id: 5, faction: 'basin', ships: [1] }] as never };
    expect(verdict(ev({ kind: 'ships', fleet: 5 }), was, less)).toBe('bad'); expect(verdict(ev({ kind: 'ships', fleet: 6 }), was, less)).toBeNull(); expect(verdict(ev({ kind: 'ships', fleet: 5 }), was, was)).toBeNull();
    const sea = (winner: number, mine: number) => verdict(ev({ kind: 'seaBattle', sea: { winner, sides: [{ faction: 'basin', sunk: mine }, { faction: 'valley', sunk: 1 }] } as never }), was, was);
    expect([sea(0, 0), sea(1, 0), sea(-1, 0), sea(-1, 1)]).toEqual(['good', 'bad', null, 'bad']);
    expect(verdict(ev({ kind: 'caravan' }), was, was)).toBeNull();
  });
  it('a battle at sea: horns when it is shown, the result when it is over', async () => {
    const w = world(), r = await rig(w), e = ev({ kind: 'seaBattle', sea: { winner: 0, sides: [{ faction: 'basin', sunk: 0 }, { faction: 'valley', sunk: 2 }] } as never });
    Object.assign(w, { showing: true }); r.l.ordered([e], books()); await r.run(1); Object.assign(w, { film: 1 }); await r.run(5); expect(r.played).toEqual([ORDER, BATTLE]);
    Object.assign(w, { film: 0 }); await r.run(1); expect(r.played).toEqual([ORDER, BATTLE, GOOD]); await r.run(5); expect(r.played.length).toBe(3);
  });
});

describe('limits', () => {
  it('everything at once stays under the cap, on a phone at most 8', async () => {
    expect(MAP_LIMITS.phone).toBeLessThanOrEqual(8); expect(MAP_LIMITS.desktop).toBeLessThan(26);
    const w = world({ lie: 'forest', river: () => 0, list: (['army', 'fleet', 'caravan'] as const).map(kind => ({ kind, x: 0, z: 0 })) }), r = await rig(w, { cap: MAP_LIMITS.phone, seconds: 4 });
    let turn = 3; await r.run(10, () => { r.l.tapped(); r.l.refused(); r.l.ordered([], books({ turn: turn++ })); r.l.told(ev({ kind: 'met' })); });
    expect(r.ctx.most).toBeLessThanOrEqual(8); expect(r.engine.peak).toBeLessThanOrEqual(8);
  });
  it('the order in the mix: news, season, order, what moves, the place', () => {
    const at = (c: string) => lufsOf(c) + db(gainFor(c, SAID[c]!)), said = [BATTLE, GOOD, TURN.spring, ORDER, REFUSED, TAP].map(at);
    expect(said).toEqual([...said].sort((a, b) => b - a));
  });
  it('covered by a panel, the map is silent and its buttons are not', async () => {
    const w = world({ list: [{ kind: 'army', x: 0, z: 0 }] }), r = await rig(w); await r.run(3); expect(r.loops().length).toBeGreaterThan(1);
    r.l.quiet(true); r.ctx.pass(0.3); await r.run(1); expect(r.loops()).toEqual([]); expect(r.engine.playing).toBe(0);
    r.l.told(ev({ kind: 'met' })); r.l.tapped(); await r.run(1); expect(r.played).toEqual([TAP]);
    r.l.quiet(false); await r.run(3); expect(r.loops().length).toBeGreaterThan(1);
  });
  it('a loop is unpacked only when it is wanted, and let go when it is not', async () => {
    const w = world({ lie: 'forest' }), r = await rig(w); expect(r.engine['ready'].has('map.forest')).toBe(false);
    await r.run(3); expect([...r.engine['ready'].keys()].filter(c => MAP_LOOPS.includes(c)).sort()).toEqual(['map.forest', 'map.wind']);
    w.lie = 'sea'; await r.run(30); expect(r.engine['ready'].has('map.forest')).toBe(false);
    w.lie = 'forest'; await r.run(4); expect(r.loops()).toContain('map.forest'); expect(r.asked.filter(p => p === 'map.forest.mp3')).toHaveLength(1); // it was not loaded a second time
  });
  it('no cue belongs to both the map and the battle but marching feet', () => { for (const c of Object.keys(MAP_SORTS)) expect(SORTS[c], c).toBeUndefined(); expect(SORTS[FEET]).toBeDefined(); });
});
