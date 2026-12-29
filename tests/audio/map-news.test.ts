// The five smaller pieces of news on the map (#406): each from the event and the state, in their order, and never many.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../src/campaign';
import type { CampaignEvent, CampaignState } from '../../src/shared/campaign';
import { TYPES } from '../../src/data/units';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { SoundEngine } from '../../src/audio/engine';
import { MAP_LIMITS, MAP_LOOPS } from '../../src/audio/map';
import { BAD, BATTLE, BUILT, ELITE, ENVOY, GOOD, MAP_SORTS, MINOR, ORDER, SMITHS, STANDS, TURN } from '../../src/audio/map-cues';
import { MapListener, type Books, type Heard, type MapView } from '../../src/audio/map-listener';
import { gainFor, SAID } from '../../src/audio/map-mix';
import { minorOf } from '../../src/audio/map-news';
import { BIG, db, FEET, lufsOf, rankOf } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { realWorld } from '../campaign/world';
import { FakeContext, readOnly, settle } from './fakes';

const CUES = Object.fromEntries([...Object.keys(MAP_SORTS), FEET].map(c => [c, [`${c}.mp3`]]));
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); });

const ev = (o: Partial<CampaignEvent>): CampaignEvent => ({ text: '', ...o }) as CampaignEvent;
const train = (id: number, place: string, t: string, ready: number) => ({ id, place, t, name: t, ready });
const envoy = (id: number, o: object = {}) => ({ id, faction: 'valley', to: 'basin', name: 'envoy', hex: '0,0', goal: 'capital:a', way: [], brings: [{ t: 'truce', turns: 8 }], there: 3, ...o });
/** Turn 2 to 3. His: the capitals a and d, the town t, and the new town n. */
const base = { seed: 1, player: 'basin', regions: { a: 'basin', b: 'valley', c: 'valley', d: 'basin' }, won: 0, lost: 0 };
const WAS = { ...base, turn: 2, towns: { t: 'basin' }, economy: { training: [train(7, 'capital:a', 'ta_whistle', 3), train(8, 'capital:d', 'tc_bow', 3), train(9, 'capital:d', 'ta_whistle', 5)] } } as unknown as Books;
const NOW = { ...base, turn: 3, towns: { t: 'basin', n: 'basin', v: 'valley' }, economy: { training: [train(9, 'capital:d', 'ta_whistle', 5)] }, envoys: [envoy(20), envoy(21, { there: undefined }), envoy(22, { faction: 'basin', to: 'valley' }), envoy(23, { to: 'cascadia' }), envoy(24, { home: true })] } as unknown as Books;
const NEWS = {
  [ENVOY]: ev({ kind: 'treaty', treaty: 'offer', envoy: 20, faction: 'valley', on: 'basin' }), [ELITE]: ev({ kind: 'trained', place: 'capital:a' }), [STANDS]: ev({ kind: 'town', town: 'stands', place: 'town:n' }),
  [SMITHS]: ev({ kind: 'works', works: 'stands', building: 'forge', place: 'capital:a' }), [BUILT]: ev({ kind: 'works', works: 'stands', building: 'market', place: 'town:t' }),
};
const TAKEN = ev({ kind: 'taken', place: 'capital:c' }), LOST = ev({ kind: 'taken', place: 'capital:e' }), MET = ev({ kind: 'met' });
/** The same turn, in which he also took a city and lost one. */
const FOUGHT = { was: { ...WAS, regions: { ...WAS.regions, e: 'basin' } } as Books, now: { ...NOW, regions: { ...NOW.regions, c: 'basin', e: 'valley' } } as Books };

async function rig(o: { cues?: Record<string, string[]>; heard?: Heard; start?: Books } = {}) {
  const ctx = new FakeContext(2), w = { camera: { tx: 0, tz: 0, dist: 150 }, showing: false, film: 0, screen: () => null, cover: () => 'open', river: () => Infinity, town: () => Infinity, season: () => 'spring', moving: () => [] };
  const engine = new SoundEngine(o.cues ?? CUES, new SoundSettings(null), MAP_LIMITS.desktop, MAP_LOOPS, { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: () => Promise.resolve(new ArrayBuffer(8)), lazy: true });
  const played: string[] = [], at: number[] = [], play = engine.play.bind(engine); let clock = 0;
  engine.play = (c, x) => { const ok = play(c, x); if (ok) { played.push(c); at.push(clock); } return ok; };
  engine.wake(); await settle();
  const l = new MapListener(engine, w as unknown as MapView, o.start ?? WAS, o.heard);
  const run = async (seconds: number) => { for (let t = 0; t < seconds; t += 0.1) { l.frame(0.1); ctx.pass(0.1); clock += 0.1; } await settle(); };
  /** An order, and all its news told at once. */
  const turn = async (events: readonly CampaignEvent[], now = NOW, seconds = 16) => { l.ordered(events, now); events.forEach(e => l.told(e)); await run(seconds); };
  return { l, w, run, turn, played, at };
}
const small = (played: readonly string[]) => played.filter(c => (MINOR as readonly string[]).includes(c));

describe('what each is decided from', () => {
  const of = (o: Partial<CampaignEvent>, now = NOW, was = WAS) => minorOf(ev(o), was, now);
  it('the five, each from its own event', () => { for (const [cue, e] of Object.entries(NEWS)) expect(minorOf(e, WAS, NOW)).toBe(cue); });
  it('an elite is known by who was in training there and is due, not by any word', () => {
    expect(of({ kind: 'trained', place: 'capital:d', text: 'The elite are ready. They wait there for a general.' })).toBeNull(); // the bowmen; the elite there needs two turns more
    expect(of({ kind: 'trained', place: 'capital:a' }, { ...NOW, regions: { ...NOW.regions, a: 'valley' } } as Books)).toBeNull(); // the city fell in the same turn
    expect(of({ kind: 'trained', place: 'capital:a' }, NOW, { ...WAS, economy: undefined } as unknown as Books)).toBeNull(); // an old save that does not know
  });
  it('the elites are those of the unit list, all of them and nobody else', () => {
    for (const [t, u] of Object.entries(TYPES)) expect(of({ kind: 'trained', place: 'capital:a' }, NOW, { ...WAS, economy: { training: [train(7, 'capital:a', t, 3)] } } as unknown as Books), t).toBe('elite' in u ? ELITE : null);
  });
  it('an envoy only while one of another faction waits for his answer', () => {
    for (const id of [21, 22, 23, 24, 99]) expect(of({ kind: 'treaty', treaty: 'offer', envoy: id }), `${id}`).toBeNull();
    for (const treaty of ['envoy', 'yes', 'no', 'declared', 'begun', 'broken', 'over', 'unpaid'] as const) expect(of({ kind: 'treaty', treaty, envoy: 20, faction: 'valley', on: 'basin' }), treaty).toBeNull();
  });
  it('a town when it stands, not when it is begun or lost', () => { for (const town of ['begun', 'lost'] as const) expect(of({ kind: 'town', town, place: 'town:n' })).toBeNull(); });
  it('smiths for a foundry, a forge and the first of a good; buildings for the rest and for growth; a sack for neither', () => {
    for (const building of ['foundry', 'forge'] as const) expect(of({ kind: 'works', works: 'stands', building, place: 'capital:a' })).toBe(SMITHS);
    expect(of({ kind: 'works', works: 'first', good: 'arms', place: 'capital:a' })).toBe(SMITHS);
    for (const building of ['barracks', 'range', 'stables', 'market', 'granary', 'shipyard', 'wall'] as const) expect(of({ kind: 'works', works: 'stands', building, place: 'capital:a' })).toBe(BUILT);
    expect(of({ kind: 'works', works: 'grown', place: 'capital:a' })).toBe(BUILT); expect(of({ kind: 'works', works: 'lost', place: 'capital:a' })).toBeNull();
  });
  it('nothing of another faction, however the event got here', () => {
    expect(of({ kind: 'town', town: 'stands', place: 'town:v', text: 'Your new town stands.' })).toBeNull();
    for (const works of ['stands', 'grown', 'first'] as const) for (const building of ['forge', 'market'] as const) expect(of({ kind: 'works', works, building, place: 'capital:b' })).toBeNull();
    const theirs = { ...WAS, economy: { training: [train(7, 'capital:b', 'rr_bolts', 3)] } } as unknown as Books; expect(of({ kind: 'trained', place: 'capital:b' }, NOW, theirs)).toBeNull();
    for (const kind of ['town', 'works', 'trained', 'treaty'] as const) expect(of({ kind })).toBeNull(); // nothing said about where
  });
});

describe('when they are heard', () => {
  it('each by itself, after the season', async () => { for (const [cue, e] of Object.entries(NEWS)) { const r = await rig(); await r.turn([e], NOW, 5); expect(r.played).toEqual([TURN.spring, cue]); } });
  it('of all five only the first two, in the order envoy, elite, town, smiths, built, whatever order he is told in', async () => {
    const all = Object.values(NEWS);
    for (const events of [all, [...all].reverse(), [...all, ...all, ...all]]) { const r = await rig(); await r.turn(events); expect(small(r.played)).toEqual([ENVOY, ELITE]); }
    for (let k = 0; k < 4; k++) { const r = await rig(); await r.turn(all.slice(k).reverse()); expect(small(r.played)).toEqual(MINOR.slice(k, k + 2)); }
  });
  it('after a battle, good news and bad news, even when those are told last', async () => {
    const r = await rig({ start: FOUGHT.was }); await r.turn([NEWS[STANDS], NEWS[ENVOY], MET, TAKEN, LOST], FOUGHT.now);
    expect(r.played).toEqual([TURN.spring, BATTLE, GOOD, BAD, ENVOY, STANDS]);
    r.at.slice(1).forEach((t, k) => expect(t - r.at[k]!).toBeGreaterThan(1.5)); // each has its turn
  });
  it('waits while the map still has bigger news to tell, and no longer than that', async () => {
    const r = await rig({ start: FOUGHT.was }), { l, w } = r; w.showing = true; l.ordered([NEWS[BUILT], TAKEN, ev({ kind: 'marched' })], FOUGHT.now);
    l.told(NEWS[BUILT]); await r.run(20); expect(r.played).toEqual([TURN.spring]);
    l.told(TAKEN); await r.run(6); expect(r.played).toEqual([TURN.spring, GOOD, BUILT]); // the march is still on
  });
  it('waits for a more important one that he has not been told of yet', async () => {
    const r = await rig(), { l, w } = r; w.showing = true; l.ordered([NEWS[BUILT], NEWS[SMITHS], NEWS[ELITE]], NOW); l.told(NEWS[BUILT]); l.told(NEWS[SMITHS]); await r.run(4); expect(small(r.played)).toEqual([]);
    l.told(NEWS[ELITE]); await r.run(6); expect(small(r.played)).toEqual([ELITE, SMITHS]);
  });
  it('never before he is told, and news that was never told is not waited for once all is shown', async () => {
    const r = await rig({ start: FOUGHT.was }), { l, w } = r; w.showing = true; l.ordered([NEWS[STANDS], NEWS[ENVOY], TAKEN], FOUGHT.now); await r.run(5); expect(r.played).toEqual([TURN.spring]);
    l.told(NEWS[STANDS]); w.showing = false; await r.run(5); expect(r.played).toEqual([TURN.spring, STANDS]);
  });
  it('waits for a battle at sea to be over, and for its result', async () => {
    const sea = ev({ kind: 'seaBattle', sea: { winner: 0, sides: [{ faction: 'basin', sunk: 0 }, { faction: 'valley', sunk: 2 }] } as never }), r = await rig(), { l, w } = r;
    w.showing = true; l.ordered([NEWS[STANDS], sea], NOW); l.told(NEWS[STANDS]); await r.run(3); w.film = 1; await r.run(5); expect(r.played).toEqual([TURN.spring, BATTLE]);
    w.film = 0; w.showing = false; await r.run(6); expect(r.played).toEqual([TURN.spring, BATTLE, GOOD, STANDS]);
  });
  it('bigger news of the next order goes before one that still waits', async () => {
    const r = await rig(); r.l.ordered([NEWS[STANDS], NEWS[BUILT]], NOW); r.l.told(NEWS[STANDS]); r.l.told(NEWS[BUILT]); await r.run(2.2); expect(small(r.played)).toEqual([STANDS]);
    r.l.ordered([MET], NOW); r.l.told(MET); await r.run(8); expect(r.played.filter(c => c !== ORDER)).toEqual([TURN.spring, STANDS, BATTLE, BUILT]);
  });
});

describe('it stays calm', () => {
  it('sixty pieces of news in one turn make six sounds after the season at most', async () => {
    const all = Object.values(NEWS), r = await rig({ start: FOUGHT.was }), events = Array.from({ length: 10 }, () => [...all, TAKEN]).flat(); await r.turn([...events, LOST, MET], FOUGHT.now, 30);
    expect(r.played).toHaveLength(6); expect(r.played[0]).toBe(TURN.spring); expect(r.played.slice(1, 4).sort()).toEqual([BAD, BATTLE, GOOD]); expect(r.played.slice(4)).toEqual([ENVOY, ELITE]);
  });
  it('two a turn also when the map opens anew after a battle, and the next turn has its own', async () => {
    const heard: Heard = { turn: '', good: false, bad: false }, one = await rig({ heard }); await one.turn([NEWS[STANDS]]); expect(small(one.played)).toEqual([STANDS]);
    const two = await rig({ heard }); await two.turn([NEWS[STANDS], NEWS[BUILT], NEWS[SMITHS]]); expect(small(two.played)).toEqual([SMITHS]);
    const three = await rig({ heard }); await three.turn(Object.values(NEWS)); expect(small(three.played)).toEqual([]);
    await three.turn([NEWS[STANDS]], { ...NOW, turn: 4 } as Books); expect(small(three.played)).toEqual([STANDS]);
  });
  it('under the menu or a city it is silent, and is not caught up on', async () => {
    const r = await rig(); r.l.quiet(true); r.l.ordered([NEWS[STANDS]], NOW); r.l.told(NEWS[STANDS]); await r.run(2); r.l.quiet(false); await r.run(4); expect(small(r.played)).toEqual([]);
    const q = await rig(); q.w.showing = true; q.l.ordered([NEWS[STANDS], MET], NOW); q.l.told(NEWS[STANDS]); await q.run(1); q.l.quiet(true); q.l.quiet(false); q.w.showing = false; await q.run(4); expect(small(q.played)).toEqual([]);
  });
  it('a missing file is silent, throws nothing, and leaves its place to the next', async () => {
    const without = (...gone: string[]) => Object.fromEntries(Object.entries(CUES).filter(([c]) => !gone.includes(c)));
    const none = await rig({ cues: without(...MINOR) }); await none.turn(Object.values(NEWS)); expect(none.played).toEqual([TURN.spring]);
    const some = await rig({ cues: without(ENVOY) }); await some.turn(Object.values(NEWS)); expect(small(some.played)).toEqual([ELITE, STANDS]);
    const empty = await rig({ cues: {} }); await empty.turn(Object.values(NEWS)); expect(empty.played).toEqual([]);
  });
  it('is softer than good and bad news and louder than an order, and the music makes room for it', () => {
    const at = (c: string) => lufsOf(c) + db(gainFor(c, SAID[c]!));
    for (const c of MINOR) { expect(at(c)).toBeLessThan(at(GOOD)); expect(at(c)).toBeGreaterThan(at(ORDER)); expect(rankOf(c)).toBeGreaterThanOrEqual(BIG); expect(rankOf(c)).toBeLessThan(rankOf(GOOD)); }
  });
});

describe('with the real rules', () => {
  const api = createCampaign(realWorld()), me: FactionCode = 'cascadia', them: FactionCode = 'basin';
  it('a turn that brings all five says so in its events and its state, and sound changes neither', async () => {
    const s = api.newGame({ seed: 11, faction: me, peace: true }), [a, b] = [...api.places(s).values()].filter(p => p.faction === me && p.kind === 'capital'), harbor = api.sites!(s)[0]!.id, ready = s.turn + 1, e = s.economy!;
    // An envoy one step from the city, from whichever side it can be reached.
    let got: { was: CampaignState; now: CampaignState; events: readonly CampaignEvent[] } | null = null;
    for (const hex of neighbours(a!.hex)) {
      const was: CampaignState = { ...s, nextId: s.nextId + 5, founded: { [harbor]: { by: me, ready } },
        economy: { ...e, training: [...e.training, { id: s.nextId, place: a!.id, t: 'hc_mourned', name: 'The first', ready }], works: { [a!.id]: { building: 'forge', level: 1, ready }, [b!.id]: { building: 'market', level: 1, ready } } },
        envoys: [{ id: s.nextId + 1, faction: them, name: 'envoy', hex, goal: a!.id, to: me, way: [a!.hex], brings: [{ t: 'truce', turns: 8 }] }] };
      let r; try { r = api.apply(was, { kind: 'endTurn' }); } catch { continue; } // a hex of the sea
      if (r.ok && r.events.some(x => x.treaty === 'offer')) { got = { was, now: r.state, events: r.events }; break; }
    }
    expect(got).not.toBeNull();
    const cues = got!.events.map(x => minorOf(readOnly(x), readOnly(got!.was), readOnly(got!.now))).filter(Boolean);
    expect([...new Set(cues)].sort()).toEqual([...MINOR].sort());
    const before = JSON.stringify(got!.now), r = await rig({ start: readOnly(got!.was) }); await r.turn(got!.events.map(x => readOnly(x)), readOnly(got!.now)); expect(small(r.played)).toEqual([ENVOY, ELITE]); expect(JSON.stringify(got!.now)).toBe(before);
  }, 60_000);
});
