// One page has one sound button and one sound system, however often it goes from the map to a battle and back (#340).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapView } from '../../src/audio/map-listener';
import type { Books } from '../../src/audio/map-listener';
import { FakeContext, settle } from './fakes';

const page = vi.hoisted(() => ({ panels: 0, bars: [] as string[], contexts: [] as unknown[], loaded: [] as string[], cues: {} as Record<string, string[]>, wait: null as Promise<void> | null, wake: () => undefined as void }));
vi.mock('../../src/audio/panel', () => ({ SoundPanel: class { constructor() { page.panels++; } move(to: string): void { page.bars.push(to); } away(): void { page.bars.push('away'); } ready(): void { /* nothing to show */ } } }));
vi.mock('../../src/audio/manifest', async real => ({ ...await real<object>(), urlOf: (p: string) => p, loadManifest: async () => { await page.wait; return { listen: [], cues: page.cues }; } }));
vi.mock('../../src/audio/device', async real => ({ ...await real<object>(), openContext: () => { const c = new FakeContext(2); page.contexts.push(c); return c; }, onGesture: (wake: () => void) => { page.wake = wake; }, followOverSilent: () => undefined }));

const view: MapView = { camera: { tx: 0, tz: 0, dist: 150 }, screen: () => [0, 0], cover: () => 'forest', land: () => 'valley', people: 'valley', river: () => 0, town: () => Infinity, season: () => 'spring', moving: () => [{ kind: 'army', x: 0, z: 0 }], showing: false, film: 0 };
const books = { seed: 1, turn: 1, player: 'basin', regions: {}, towns: {}, won: 0, lost: 0 } as unknown as Books;
const S = { t: 1, time: 1, over: false, started: false, soldiers: [], units: [], dead: [], newStuck: [], proj: [], events: [] };
const session = { S, paused: true, speed: 1 } as never, camera = { position: { x: 0, y: 50, z: 0 }, getForwardRay: () => ({ direction: { x: 0, y: -1, z: 0 } }), getDirection: () => ({ x: 0, y: -1, z: 0 }) } as never;
interface Sound { of: string | null; playing: number; held: number; context?: string }
const now = (): Sound => (window as unknown as { __sound: Sound }).__sound;
const clicks: ((e: object) => void)[] = [];

beforeEach(async () => {
  vi.resetModules(); clicks.length = 0;
  const { MAP_SORTS } = await import('../../src/audio/map-cues'), { SORTS } = await import('../../src/audio/mix');
  Object.assign(page, { panels: 0, bars: [], contexts: [], loaded: [], wait: null, cues: Object.fromEntries([...Object.keys(MAP_SORTS), ...Object.keys(SORTS)].map(c => [c, [`${c}.mp3`]])) });
  vi.stubGlobal('window', { addEventListener: (k: string, f: (e: object) => void, o?: { signal?: AbortSignal }) => { if (k === 'click') { clicks.push(f); o?.signal?.addEventListener('abort', () => clicks.splice(clicks.indexOf(f), 1)); } } });
  vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } }); vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('fetch', async (p: string) => { page.loaded.push(p.replace('.mp3', '')); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('map to battle to map', () => {
  it('has one button and one sound system, and each holds only its own sounds', async () => {
    const { startMapSound, startBattleSound } = await import('../../src/audio'), { ofMap } = await import('../../src/audio/map-cues');
    let map = startMapSound(view, books); await wait(500);
    expect(now().of).toBe('map'); expect(now().playing).toBeGreaterThan(1); expect(now().context).toBe('running');
    expect(page.loaded.filter(c => !ofMap(c))).toEqual(['march.feet']);
    for (let k = 0; k < 3; k++) {
      map.close(); expect([now().of, now().playing, now().held]).toEqual([null, 0, 0]);
      page.loaded.length = 0; const b = startBattleSound(session, camera); await settle(); b.frame(0.02);
      expect(now().of).toBe('battle'); expect(page.loaded.length).toBeGreaterThan(5); expect(page.loaded.filter(ofMap)).toEqual([]);
      map = startMapSound(view, books); await wait(150); expect(now().of).toBe('map');
    }
    const ctx = page.contexts[0] as FakeContext; map.close(); ctx.pass(3); // the music takes 2.5 s to fade
    expect(ctx.live.size).toBe(0); expect([page.panels, page.contexts.length, clicks.length]).toEqual([1, 1, 0]);
  });
  it('a later battle that keeps its old sound object gets its sounds back', async () => {
    const { startMapSound, startBattleSound } = await import('../../src/audio');
    const b = startBattleSound(session, camera); await settle(); const map = startMapSound(view, books); await settle(); expect(now().of).toBe('map');
    map.close(); b.frame(0.02); await settle(); expect(now().of).toBe('battle'); expect(page.panels).toBe(1);
  });
  it('closed while it is loading, it leaves nothing behind', async () => {
    let go = (): void => undefined; page.wait = new Promise(r => { go = r; });
    const { startMapSound } = await import('../../src/audio'), map = startMapSound(view, books);
    map.close(); map.close(); go(); await wait(200);
    expect(page.loaded).toEqual([]); expect([now().of, now().playing, clicks.length]).toEqual([null, 0, 0]);
    map.ordered([], books); map.told({ kind: 'met' } as never); map.refused(); map.quiet(true); // and is harmless afterwards
  });
  it('also when it is closed while its files are being unpacked', async () => {
    const { startMapSound } = await import('../../src/audio'), map = startMapSound(view, books); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); map.close(); await wait(200);
    expect([now().held, now().playing]).toEqual([0, 0]); expect((page.contexts[0] as FakeContext).started).toBe(0);
  });
  it('an error in what the map lends ends sound and nothing else', async () => {
    const { startMapSound } = await import('../../src/audio'), map = startMapSound({ ...view, cover: () => { throw new Error('no ground'); } }, books); await wait(250);
    expect(now().of).toBeNull(); expect(() => map.refused()).not.toThrow(); expect(clicks.length).toBe(0);
  });
  it('stays quiet when the map opened under a panel', async () => {
    const { startMapSound } = await import('../../src/audio'), map = startMapSound(view, books); map.quiet(true); await wait(350); expect(now().playing).toBe(0); map.quiet(false); await wait(300); expect(now().playing).toBeGreaterThan(0); map.close();
  });
});
