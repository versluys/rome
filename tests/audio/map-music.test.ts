// Music on the campaign map (#340): two pieces in turn, all the time the map is open (Eric, Dec 27), under everything else.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../../src/audio/engine';
import { MAP_LIMITS, MAP_LOOPS } from '../../src/audio/map';
import { ALL_TUNES, BATTLE, CALM, GOOD, LAND_TUNES, MAP_SORTS, ORDER, TRAVEL, TUNES, TURN } from '../../src/audio/map-cues';
import { MapListener, type Books, type MapView } from '../../src/audio/map-listener';
import { AIR, byHeight, COVERED, gainFor, MUSIC, PLACE, SAID } from '../../src/audio/map-mix';
import { GIVE, HEARD, LEAD, MapMusic, OVER, STAYS, type Played } from '../../src/audio/map-music';
import { ASIDE, FEET, OUT, together } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { FakeContext, settle } from './fakes';

const page = vi.hoisted(() => ({ ctx: null as unknown, cues: {} as Record<string, string[]>, loaded: [] as string[], wake: () => undefined as void }));
vi.mock('../../src/audio/panel', () => ({ SoundPanel: class { move(): void { /* no page */ } away(): void { /* no page */ } ready(): void { /* no page */ } } }));
vi.mock('../../src/audio/manifest', async real => ({ ...await real<object>(), urlOf: (p: string) => p, loadManifest: async () => ({ listen: [], cues: page.cues }) }));
vi.mock('../../src/audio/device', async real => ({ ...await real<object>(), openContext: () => page.ctx, onGesture: (wake: () => void) => { page.wake = wake; }, followOverSilent: () => undefined }));

const CUES = Object.fromEntries([...Object.keys(MAP_SORTS), FEET].map(c => [c, [`${c}.mp3`]]));
/** Lets the promises behind a load go on, faster than settle(): these tests run for minutes of the map's time. */
const tick = () => new Promise(r => setImmediate(r));
const LONG = 43; // seconds of music, 3 of a call, 20 of a loop
const bytes = (p: string): ArrayBuffer => new ArrayBuffer(p.startsWith('music.') ? LONG * 10 : p.startsWith('map.') ? 200 : 30);
const books = (o: Partial<Books> = {}): Books => ({ seed: 1, turn: 2, player: 'basin', regions: {}, towns: {}, won: 0, lost: 0, ...o }) as Books;
type View = { -readonly [K in keyof MapView]: MapView[K] };
const world = (): View => ({ camera: { tx: 0, tz: 0, dist: 420 }, screen: () => [0, 0], cover: () => 'forest', land: () => 'valley', people: 'valley', river: () => Infinity, town: () => Infinity, season: () => 'spring', moving: () => [], showing: false, film: 0 });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

interface Rig { ctx: FakeContext; engine: SoundEngine; l: MapListener; m: MapMusic; w: View; settings: SoundSettings; begun: { cue: string; at: number }[]; asked: string[]; cover(on: boolean): void; run(seconds: number, each?: () => void): Promise<void>; until(ok: () => boolean, most?: number): Promise<number> }
async function rig(o: { played?: Played; cap?: number; missing?: readonly string[]; settings?: SoundSettings; ctx?: FakeContext } = {}): Promise<Rig> {
  const ctx = o.ctx ?? new FakeContext('size'), settings = o.settings ?? new SoundSettings(null), w = world(), asked: string[] = [], begun: Rig['begun'] = [];
  const engine = new SoundEngine(CUES, settings, o.cap ?? MAP_LIMITS.desktop, MAP_LOOPS, { open: () => ctx as unknown as AudioContext, lazy: true, music: ALL_TUNES, resolve: p => p, fetchBytes: p => { asked.push(p); return o.missing?.includes(p) ? Promise.reject(new Error('HTTP 404')) : Promise.resolve(bytes(p)); } });
  const begin = engine.beginTune.bind(engine); engine.beginTune = (c, g, over) => { const ok = begin(c, g, over); if (ok) begun.push({ cue: c, at: ctx.currentTime }); return ok; };
  engine.preload(); engine.wake(); await settle();
  let covered = false;
  const l = new MapListener(engine, w, books()), m = new MapMusic(engine, w, o.played ?? { next: 0 });
  const run = async (seconds: number, each: () => void = () => undefined): Promise<void> => { for (let k = 0; k < Math.round(seconds * 10); k++) { l.frame(0.1); m.frame(covered, 0.1); ctx.pass(0.1); each(); if (k % 5 === 0) await tick(); } };
  const until = async (ok: () => boolean, most = 200): Promise<number> => { const from = ctx.currentTime; while (!ok() && ctx.currentTime - from < most) await run(0.1); await settle(); expect(ok()).toBe(true); return ctx.currentTime - from; };
  return { ctx, engine, l, m, w, settings, begun, asked, cover: on => { covered = on; l.quiet(on); }, run, until };
}
const level = (r: Rig): number => Math.max(-99, ...ALL_TUNES.map(c => r.engine.heard()[c] ?? -99));

describe('it plays all the time (Eric, Dec 27)', () => {
  it('begins as soon as the map is heard, and then one piece follows the other without a break', async () => {
    const r = await rig(); let quiet = 0; await r.until(() => !!r.engine.tune, 1);
    await r.run(420, () => { if (!r.engine.tune) quiet++; });
    expect(quiet).toBe(0); expect(r.begun.length).toBeGreaterThan(9); expect(r.begun.map(b => b.cue)).toEqual(r.begun.map((_, k) => TUNES[k % 2]));
    r.begun.slice(1).forEach((b, k) => { const over = r.begun[k]!.at + LONG - b.at; expect(over).toBeGreaterThan(OVER - 0.3); expect(over).toBeLessThanOrEqual(OVER + 0.01); }); // on the last notes, no sooner
  }, 30_000);
  it('waits for the first tap, and begins with it', async () => {
    const r = await rig(); void r.ctx.suspend(); for (let k = 0; k < 300; k++) r.m.frame(false, 0.1);
    expect(r.begun).toEqual([]); void r.ctx.resume(); await r.until(() => r.begun.length === 1, 1);
  });
  it('is there again at once when he comes back from a battle, with the other piece', async () => {
    const played: Played = { next: 0 }, cues: string[] = []; let ctx = new FakeContext('size');
    for (let k = 0; k < 4; k++) {
      const r = await rig({ played, ctx }); await r.until(() => r.begun.length === 1, 1);
      cues.push(r.begun[0]!.cue); await r.run(8); r.engine.close(); ctx.pass(k === 1 ? 5 : 300); ctx = r.ctx;
    }
    expect(cues).toEqual([CALM, TRAVEL, CALM, TRAVEL]);
  }, 30_000);
});

describe('it stays under everything else', () => {
  it('below the place near the ground, 7 dB or more below an order, a season and the news', () => {
    for (const km of [65, 150, 420]) expect(together([byHeight(PLACE, km), byHeight(AIR, km)])).toBeGreaterThan(MUSIC + 1);
    for (const cue of [ORDER, TURN.spring, TURN.winter, GOOD, BATTLE]) expect(SAID[cue]!).toBeGreaterThan(MUSIC + 7);
  });
  it('is heard as loud as the mix says', async () => { const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(1); expect(level(r)).toBeCloseTo(MUSIC, 1); });
  it('steps far back for a season or news, comes back, and an order does not move it', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(2);
    r.l.ordered([], books()); await r.run(0.4); expect(r.engine.moments.at(-1)!.cue).toBe(ORDER); expect(level(r)).toBeCloseTo(MUSIC, 1);
    for (const call of [() => r.l.ordered([], books({ turn: 3 })), () => r.l.told({ kind: 'met', text: '' } as never)]) {
      await r.run(6); call(); let low = 0, jump = 0, was = level(r);
      await r.run(2.4, () => { const v = level(r); low = Math.min(low, v); jump = Math.max(jump, was - v); was = v; });
      expect(low).toBeLessThan(MUSIC - ASIDE.by + 1); expect(jump).toBeLessThan(8); // down over some tenths of a second, not cut
      await r.run(4); expect(level(r)).toBeGreaterThan(MUSIC - 0.6); expect(r.begun).toHaveLength(1); // and it is still the same piece
    }
  });
  it('two calls in a row leave it down until the second is over', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); r.l.ordered([], books({ turn: 3 })); r.l.told({ kind: 'met', text: '' } as never);
    await r.run(1); let up = -99; await r.run(3, () => { up = Math.max(up, level(r)); }); expect(up).toBeLessThan(MUSIC - 10);
  });
  it('one that begins during a season or news begins far back, and comes up after it', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(LONG - OVER - 0.6); expect(r.begun).toHaveLength(1);
    r.l.ordered([], books({ turn: 3 })); await r.until(() => r.begun.length === 2, 2); expect(r.engine.calling).toBe(true); await r.run(0.3); expect(level(r)).toBeLessThan(MUSIC - 10);
    await r.run(7); expect(level(r)).toBeGreaterThan(MUSIC - 0.6);
  });
});

describe('volumes', () => {
  it('its slider moves it and nothing else, and the effects slider does not move it', async () => {
    const r = await rig(), bus = r.engine['bus'] as unknown as Record<string, { gain: { value: number } }> | null; await r.until(() => !!r.engine.tune); await r.run(3);
    const place = () => r.engine.heard()['map.forest']!, was = place(), fx = bus!.fx!.gain.value;
    r.settings.setLevel('music', 0.35); expect(level(r)).toBeCloseTo(MUSIC - 12, 1); expect(place()).toBe(was); expect(bus!.fx!.gain.value).toBe(fx);
    const low = level(r); r.settings.setLevel('fx', 0.1); expect(level(r)).toBe(low); expect(place()).toBeLessThan(was - 10); expect(bus!.music!.gain.value).toBeCloseTo(0.35 ** 2);
  });
  it('with the slider at the bottom or muted nothing is loaded and none begins, and then it does', async () => {
    for (const [off, on] of [[(s: SoundSettings) => s.setLevel('music', 0), (s: SoundSettings) => s.setLevel('music', 0.7)], [(s: SoundSettings) => s.setMute(true), (s: SoundSettings) => s.setMute(false)]] as const) {
      const settings = new SoundSettings(null); off(settings); const r = await rig({ settings }); await r.run(20);
      expect(r.begun).toEqual([]); expect(r.asked.filter(p => p.startsWith('music.'))).toEqual([]);
      on(settings); await r.until(() => r.begun.length === 1, 1);
      off(settings); expect(level(r)).toBe(-99); on(settings); expect(level(r)).toBeCloseTo(MUSIC, 1); expect(r.begun).toHaveLength(1); // mute does not start it anew
    }
  });
  it('takes no place from the effects on a phone', async () => {
    const r = await rig({ cap: MAP_LIMITS.phone }); await r.until(() => !!r.engine.tune);
    let n = 0; while (r.engine.play(ORDER, { gain: gainFor(ORDER, SAID[ORDER]!), pan: 0 })) n++;
    expect(r.engine.playing).toBe(MAP_LIMITS.phone); expect(n).toBeGreaterThan(5); expect(r.engine.tune).toBe(CALM);
  });
});

describe('what covers the map', () => {
  it('a city or the menu: it goes on softer, the next piece too, and comes back', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); r.cover(true); await r.run(3); expect(level(r)).toBeCloseTo(MUSIC - COVERED, 1);
    let quiet = 0; await r.run(LONG * 2, () => { if (!r.engine.tune) quiet++; }); expect(quiet).toBe(0); expect(r.begun.length).toBeGreaterThan(2); expect(level(r)).toBeCloseTo(MUSIC - COVERED, 1);
    const n = r.begun.length; r.cover(false); await r.run(3); expect(level(r)).toBeCloseTo(MUSIC, 1); expect(r.begun).toHaveLength(n);
  }, 20_000);
  it('begins also when a city is open already', async () => { const r = await rig(); r.cover(true); await r.until(() => !!r.engine.tune, 1); expect(level(r)).toBeCloseTo(MUSIC - COVERED, 1); });
  it('a battle at sea on show: it goes on, softer', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); r.w.film = 0.5; let quiet = 0;
    await r.run(LONG + 5, () => { if (!r.engine.tune) quiet++; }); expect(quiet).toBe(0); expect(r.begun).toHaveLength(2); expect(level(r)).toBeCloseTo(MUSIC - COVERED, 1);
    r.w.film = 0; await r.run(3); expect(level(r)).toBeCloseTo(MUSIC, 1);
  }, 20_000);
  it('a battle: it fades out over the next page, still under the mute, and then nothing is left', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(3); vi.useFakeTimers();
    const src = [...r.ctx.live].find(s => s.buffer?.duration === LONG)!, master = r.engine['master'] as unknown as { gain: { value: number }; disconnect(): void }, cut = vi.spyOn(master, 'disconnect');
    r.engine.close(); expect(src.until - r.ctx.currentTime).toBeCloseTo(OUT, 1); expect(r.engine.held).toBe(0);
    vi.advanceTimersByTime(1000); r.ctx.pass(1); expect(r.ctx.live.size).toBe(1); expect(cut).not.toHaveBeenCalled(); r.settings.setMute(true); expect(master.gain.value).toBe(0);
    r.ctx.pass(2); vi.advanceTimersByTime(2000); expect(r.ctx.live.size).toBe(0); expect(cut).toHaveBeenCalledTimes(1);
    r.settings.setMute(false); expect(master.gain.value).toBe(0); // it listens to nothing any more
  });
});

describe('it follows the land (#403)', () => {
  const [ALM, TAL, MOR] = [LAND_TUNES.southland, LAND_TUNES.basin, LAND_TUNES.cascadia];
  it('begins with the land he looks at, and its two pieces take turns', async () => {
    const r = await rig(); r.w.land = () => 'basin'; await r.run(150);
    expect(r.begun.length).toBeGreaterThan(3); expect(r.begun.map(b => b.cue)).toEqual(r.begun.map((_, k) => TAL[k % 2]));
  }, 20_000);
  it('another land: a moment later its music takes over, without a gap, a jump or a third piece unpacked', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(12); r.w.land = () => 'cascadia'; const from = r.ctx.currentTime;
    let gap = 0, jump = 0, most = 0, was = level(r);
    await r.run(12, () => { if (!r.engine.tuneLeft) gap++; const v = level(r); if (r.engine.tune === CALM) jump = Math.max(jump, Math.abs(v - was)); was = v; most = Math.max(most, ALL_TUNES.filter(c => r.engine['ready'].has(c)).length); });
    expect(r.begun.map(b => b.cue)).toEqual([CALM, MOR[1]]); expect(r.begun[1]!.at - from).toBeGreaterThan(STAYS); expect(r.begun[1]!.at - from).toBeLessThan(STAYS + GIVE + 0.5);
    expect([gap, most]).toEqual([0, 2]); expect(jump).toBeLessThan(1); expect(r.engine['ready'].has(CALM)).toBe(false); expect(level(r)).toBeCloseTo(MUSIC, 1);
  });
  it('a glance across the border, a border in the middle of the screen, and the sea change nothing', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(8);
    r.w.land = () => 'southland'; await r.run(STAYS - 0.5); r.w.land = () => 'valley'; await r.run(3);
    let k = 0; r.w.land = x => (x + (k++ % 2 ? 1 : -1) > 0 ? 'southland' : 'valley'); await r.run(8);
    r.w.land = () => null; await r.run(8); expect(r.begun).toHaveLength(1); expect(r.engine.tune).toBe(CALM);
  });
  it('hurrying over all four lands: no piece is cut before it has been heard, never three at once', async () => {
    const r = await rig(), lands = ['southland', 'valley', 'cascadia', 'basin'] as const; let k = 0, most = 0; r.w.land = () => lands[Math.floor(k / 25) % 4]!;
    await r.run(120, () => { k++; most = Math.max(most, ALL_TUNES.filter(c => r.engine['ready'].has(c)).length); });
    r.begun.slice(1).forEach((b, i) => expect(b.at - r.begun[i]!.at).toBeGreaterThanOrEqual(HEARD)); expect(most).toBeLessThanOrEqual(2);
  }, 20_000);
  it('with no land in view it begins with his own people, and a land without files has the valley\'s', async () => {
    const r = await rig(); r.w.land = () => null; const m = new MapMusic(r.engine, r.w, { next: 0 }, 'southland');
    for (let k = 0; k < 20 && !r.engine.tune; k++) { m.frame(false, 0.1); await tick(); } expect(r.engine.tune).toBe(ALM[0]);
    const q = await rig({ missing: TAL.map(c => `${c}.mp3`) }); q.w.land = () => 'basin'; await q.run(60); expect(TUNES).toContain(q.engine.tune);
  });
});

describe('files and memory', () => {
  it('a missing piece gives its turn away, with one warning', async () => {
    const r = await rig({ missing: ['music.calm.mp3'] }); await r.run(260);
    expect(r.begun.length).toBeGreaterThan(5); expect(r.engine.tune).toBe(TRAVEL); expect(new Set(r.begun.map(b => b.cue))).toEqual(new Set([TRAVEL])); expect(warn).toHaveBeenCalledTimes(1);
  }, 20_000);
  it('with both missing the map goes on without music, with one warning each', async () => {
    const r = await rig({ missing: ['music.calm.mp3', 'music.travel.mp3'] }); await r.run(200);
    expect(r.begun).toEqual([]); expect(warn).toHaveBeenCalledTimes(2); expect(r.engine.heard()['map.forest']).toBeDefined();
  }, 20_000);
  it('one piece is unpacked at a time, and the next one only for its last seconds', async () => {
    const r = await rig(), held = () => TUNES.filter(c => r.engine['ready'].has(c)).length, kept = () => [...r.engine['decoded'].keys()].filter(f => f.startsWith('music.')).length; let both = 0, most = 0;
    expect(r.asked.filter(p => p.startsWith('music.'))).toEqual([]); // not even fetched when the map opens
    await r.run(300, () => { most = Math.max(most, held(), kept()); if (held() > 1 || kept() > 1) both++; });
    expect(most).toBe(2); expect(both / 10 / r.begun.length).toBeLessThan(LEAD + 1); expect(r.asked.filter(p => p.startsWith('music.'))).toHaveLength(2);
  }, 30_000);
  it('a piece that waits is let go when the music is turned off, also in the middle of loading, and the one that plays stays', async () => {
    const r = await rig(); await r.until(() => r.engine['ready'].has(TRAVEL)); expect(r.engine.tune).toBe(CALM);
    r.settings.setMute(true); await r.run(0.2); expect([r.engine['ready'].has(TRAVEL), r.engine['decoded'].has('music.travel.mp3'), r.engine['ready'].has(CALM)]).toEqual([false, false, true]);
    const e = r.engine; e.has(TRAVEL, true); e.letGo(); await settle(); expect(e['ready'].has(TRAVEL)).toBe(false);
  });
  it('a battle that opens on the last notes of a piece takes both off', async () => {
    const r = await rig(); await r.until(() => r.begun.length === 2); const music = [...r.ctx.live].filter(s => s.buffer?.duration === LONG); expect(music).toHaveLength(2);
    vi.useFakeTimers(); r.engine.close(); r.ctx.pass(OUT + 0.1); expect(r.ctx.live.size).toBe(0);
  });
});

describe('the whole way, as the map calls it', () => {
  it('startMapSound alone gives the map its music, and a battle in between does not lose its place', async () => {
    vi.resetModules(); const ctx = new FakeContext('size'); Object.assign(page, { ctx, cues: CUES, loaded: [] });
    vi.stubGlobal('window', { addEventListener: () => undefined }); vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } }); vi.stubGlobal('location', { search: '' });
    vi.stubGlobal('fetch', async (p: string) => { page.loaded.push(p); return { ok: true, arrayBuffer: async () => bytes(p) }; });
    vi.useFakeTimers(); const { startMapSound } = await import('../../src/audio/map'), tune = (): string | null => (window as unknown as { __sound: { tune: string | null } }).__sound.tune;
    const go = async (seconds: number, ok: () => boolean = () => false): Promise<void> => { for (let k = 0; k < seconds * 10 && !ok(); k++) { await vi.advanceTimersByTimeAsync(100); ctx.pass(0.1); } };
    const w = world(); let map = startMapSound(w, books()); await go(12, () => !!tune()); expect(tune()).toBe(CALM);
    map.quiet(true); await go(5); expect(tune()).toBe(CALM); map.quiet(false);
    map.close(); await go(120); expect(ctx.live.size).toBe(0);
    map = startMapSound(w, books()); await go(12, () => !!tune()); expect(tune()).toBe(TRAVEL); map.close(); await go(4); expect(ctx.live.size).toBe(0);
  });
});
