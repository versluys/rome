// Music on the campaign map (#340): two pieces in turn with silence between, under everything else, one unpacked at most.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../../src/audio/engine';
import { MAP_LIMITS, MAP_LOOPS } from '../../src/audio/map';
import { BATTLE, CALM, GOOD, MAP_SORTS, ORDER, TRAVEL, TUNES, TURN } from '../../src/audio/map-cues';
import { MapListener, type Books, type MapView } from '../../src/audio/map-listener';
import { AIR, byHeight, COVERED, gainFor, MUSIC, PLACE, SAID } from '../../src/audio/map-mix';
import { AFTER_CALL, FIRST, MapMusic, REST, type Played } from '../../src/audio/map-music';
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
const world = (): View => ({ camera: { tx: 0, tz: 0, dist: 420 }, screen: () => [0, 0], cover: () => 'forest', river: () => Infinity, town: () => Infinity, season: () => 'spring', moving: () => [], showing: false, film: 0 });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

interface Rig { ctx: FakeContext; engine: SoundEngine; l: MapListener; m: MapMusic; w: View; settings: SoundSettings; begun: { cue: string; at: number }[]; asked: string[]; cover(on: boolean): void; run(seconds: number, each?: () => void): Promise<void>; until(ok: () => boolean, most?: number): Promise<number> }
async function rig(o: { played?: Played; cap?: number; missing?: readonly string[]; settings?: SoundSettings; ctx?: FakeContext } = {}): Promise<Rig> {
  const ctx = o.ctx ?? new FakeContext('size'), settings = o.settings ?? new SoundSettings(null), w = world(), asked: string[] = [], begun: Rig['begun'] = [];
  const engine = new SoundEngine(CUES, settings, o.cap ?? MAP_LIMITS.desktop, MAP_LOOPS, { open: () => ctx as unknown as AudioContext, lazy: true, music: TUNES, resolve: p => p, fetchBytes: p => { asked.push(p); return o.missing?.includes(p) ? Promise.reject(new Error('HTTP 404')) : Promise.resolve(bytes(p)); } });
  const begin = engine.beginTune.bind(engine); engine.beginTune = (c, g) => { const ok = begin(c, g); if (ok) begun.push({ cue: c, at: ctx.currentTime }); return ok; };
  engine.preload(); engine.wake(); await settle();
  let covered = false;
  const l = new MapListener(engine, w, books()), m = new MapMusic(engine, w, o.played ?? { next: 0, free: 0 }, () => ctx.currentTime);
  const run = async (seconds: number, each: () => void = () => undefined): Promise<void> => { for (let k = 0; k < Math.round(seconds * 10); k++) { l.frame(0.1); m.frame(0.1, covered, l.waiting); ctx.pass(0.1); each(); if (k % 5 === 0) await tick(); } };
  const until = async (ok: () => boolean, most = 200): Promise<number> => { const from = ctx.currentTime; while (!ok() && ctx.currentTime - from < most) await run(0.1); await settle(); expect(ok()).toBe(true); return ctx.currentTime - from; };
  return { ctx, engine, l, m, w, settings, begun, asked, cover: on => { covered = on; l.quiet(on); }, run, until };
}
const level = (r: Rig): number => Math.max(-99, ...TUNES.map(c => r.engine.heard()[c] ?? -99));

describe('two pieces take turns', () => {
  it('the first some seconds after the map is heard, then a long silence, then the other, and so on', async () => {
    const r = await rig(), ends: number[] = []; let was: string | null = null;
    await r.run(420, () => { if (was && !r.engine.tune) ends.push(r.ctx.currentTime); was = r.engine.tune; });
    expect(r.begun.length).toBeGreaterThan(3); expect(r.begun.map(b => b.cue)).toEqual(r.begun.map((_, k) => TUNES[k % 2]));
    expect(r.begun[0]!.at).toBeGreaterThanOrEqual(FIRST[0] - 0.1); expect(r.begun[0]!.at).toBeLessThan(FIRST[1] + 1);
    r.begun.slice(1).forEach((b, k) => { const gap = b.at - ends[k]!; expect(gap).toBeGreaterThanOrEqual(REST[0] - 0.2); expect(gap).toBeLessThan(REST[1] + 1); });
  }, 30_000);
  it('waits for the first tap, and counts only from there', async () => {
    const r = await rig(); void r.ctx.suspend(); for (let k = 0; k < 300; k++) r.m.frame(0.1, false, false);
    expect(r.begun).toEqual([]); void r.ctx.resume(); await r.run(FIRST[0] - 0.5); expect(r.begun).toEqual([]); await r.until(() => r.begun.length === 1, FIRST[1] + 1);
  });
  it('the map that closes for a battle does not begin the same piece again, nor at once', async () => {
    const played: Played = { next: 0, free: 0 }, cues: string[] = []; let ctx = new FakeContext('size');
    for (let k = 0; k < 4; k++) {
      const r = await rig({ played, ctx }), took = await r.until(() => r.begun.length === 1), away = k === 1 ? 5 : 300;
      expect(took).toBeGreaterThan(k === 2 ? REST[0] - away - 1 : FIRST[0] - 0.2); // after a battle settled at once the silence goes on
      if (k !== 2) expect(took).toBeLessThan(FIRST[1] + 1);
      cues.push(r.begun[0]!.cue); await r.run(8); r.m.close(); r.engine.close(); ctx.pass(away); ctx = r.ctx;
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
  it('does not begin during a season or news, nor right after', async () => {
    const r = await rig(); let turn = 3, end = 0; for (let k = 0; k < 6; k++) { r.l.ordered([], books({ turn: turn++ })); await r.run(3, () => { if (r.engine.calling) end = r.ctx.currentTime; }); }
    expect(r.begun).toEqual([]); await r.until(() => r.begun.length === 1, 12); expect(r.begun[0]!.at - end).toBeGreaterThanOrEqual(AFTER_CALL - 0.2);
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
      on(settings); await r.until(() => r.begun.length === 1, FIRST[1] + 1);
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
  it('a city or the menu: it goes on softer, comes back, and none begins there', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); r.cover(true); await r.run(3); expect(level(r)).toBeCloseTo(MUSIC - COVERED, 1);
    r.cover(false); await r.run(3); expect(level(r)).toBeCloseTo(MUSIC, 1); expect(r.begun).toHaveLength(1);
    r.cover(true); await r.run(LONG + REST[1] + 20); expect(r.begun).toHaveLength(1); expect(r.engine.tune).toBeNull();
    r.cover(false); await r.until(() => r.begun.length === 2, 8); expect(r.begun[1]!.cue).toBe(TRAVEL);
  }, 20_000);
  it('a battle at sea on show: it fades out over seconds, and the other piece comes later', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); r.w.film = 0.5; const src = [...r.ctx.live].find(s => s.buffer?.duration === LONG)!, from = r.ctx.currentTime;
    await r.run(0.1); expect(r.engine.tune).toBeNull(); expect(src.until - from).toBeCloseTo(OUT, 1); await r.run(60); expect(r.begun).toHaveLength(1);
    r.w.film = 0; await r.until(() => r.begun.length === 2, REST[1]); expect(r.begun[1]!.cue).toBe(TRAVEL);
  }, 20_000);
  it('a battle: it fades out over the next page, still under the mute, and then nothing is left', async () => {
    const r = await rig(); await r.until(() => !!r.engine.tune); await r.run(3); vi.useFakeTimers();
    const src = [...r.ctx.live].find(s => s.buffer?.duration === LONG)!, master = r.engine['master'] as unknown as { gain: { value: number }; disconnect(): void }, cut = vi.spyOn(master, 'disconnect');
    r.m.close(); r.engine.close(); expect(src.until - r.ctx.currentTime).toBeCloseTo(OUT, 1); expect(r.engine.held).toBe(0);
    vi.advanceTimersByTime(1000); r.ctx.pass(1); expect(r.ctx.live.size).toBe(1); expect(cut).not.toHaveBeenCalled(); r.settings.setMute(true); expect(master.gain.value).toBe(0);
    r.ctx.pass(2); vi.advanceTimersByTime(2000); expect(r.ctx.live.size).toBe(0); expect(cut).toHaveBeenCalledTimes(1);
    r.settings.setMute(false); expect(master.gain.value).toBe(0); // it listens to nothing any more
  });
});

describe('files and memory', () => {
  it('a missing piece gives its turn away, with one warning', async () => {
    const r = await rig({ missing: ['music.calm.mp3'] }); await r.run(260);
    expect(r.begun.length).toBeGreaterThan(1); expect(new Set(r.begun.map(b => b.cue))).toEqual(new Set([TRAVEL])); expect(warn).toHaveBeenCalledTimes(1);
  }, 20_000);
  it('with both missing the map goes on without music, with one warning each', async () => {
    const r = await rig({ missing: ['music.calm.mp3', 'music.travel.mp3'] }); await r.run(200);
    expect(r.begun).toEqual([]); expect(warn).toHaveBeenCalledTimes(2); expect(r.engine.heard()['map.forest']).toBeDefined();
  }, 20_000);
  it('one piece at most is unpacked, only shortly before it plays, and let go when it is over', async () => {
    const r = await rig(), held = () => TUNES.filter(c => r.engine['ready'].has(c)), kept = () => [...r.engine['decoded'].keys()].filter(f => f.startsWith('music.')); let early = 0, most = 0;
    expect(r.asked.filter(p => p.startsWith('music.'))).toEqual([]); // not even fetched when the map opens
    await r.run(300, () => { most = Math.max(most, held().length, kept().length); if (held().length && !r.engine.tune) early++; });
    expect(most).toBe(1); expect(early / 10 / r.begun.length).toBeLessThan(6); expect(r.asked.filter(p => p === 'music.calm.mp3')).toHaveLength(1);
    await r.until(() => !!r.engine.tune); await r.until(() => !r.engine.tune); await r.run(0.2); expect([held(), kept()]).toEqual([[], []]);
  }, 30_000);
  it('is let go when the map is covered before it began, also in the middle of loading', async () => {
    const r = await rig(); await r.until(() => r.engine['ready'].has(CALM)); r.cover(true); await r.run(0.2); expect(r.engine['ready'].has(CALM)).toBe(false); expect(r.engine['decoded'].has('music.calm.mp3')).toBe(false);
    const e = r.engine; e.has(TRAVEL, true); e.letGo(); await settle(); expect(e['ready'].has(TRAVEL)).toBe(false);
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
