// The battle's music and officer as the page has them: startBattleSound alone, with the calls src/render/ makes today.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BATTLE_MUSIC, HOLD, VOICES } from '../../src/audio/battle-cues';
import type { MapView } from '../../src/audio/map-listener';
import type { Books } from '../../src/audio/map-listener';
import { SORTS } from '../../src/audio/mix';
import { FakeContext } from './fakes';

const page = vi.hoisted(() => ({ ctx: null as unknown, cues: {} as Record<string, string[]>, loaded: [] as string[] }));
vi.mock('../../src/audio/panel', () => ({ SoundPanel: class { move(): void { /* no page */ } away(): void { /* no page */ } ready(): void { /* no page */ } } }));
vi.mock('../../src/audio/manifest', async real => ({ ...await real<object>(), urlOf: (p: string) => p, loadManifest: async () => ({ listen: [], cues: page.cues }) }));
vi.mock('../../src/audio/device', async real => ({ ...await real<object>(), openContext: () => page.ctx, onGesture: () => undefined, followOverSilent: () => undefined }));

type Man = { alive: boolean; state: string; x: number; z: number; vx: number; vz: number; lunge: number; surge: number; mcd: number };
const unit = (side: 0 | 1, x: number, z: number) => { const u = { name: `${side} at ${x}`, side, T: { cls: 'inf', walk: 2.1, sp: 1.15, rk: 1.35 }, state: 'ready', waverT: 0, engaged: false, order: { kind: 'hold' }, n: 40, mx: x, mz: z, a: side ? Math.PI : 0, files: 20, curFiles: 20, soldiers: [] as Man[] }; for (let i = 0; i < 40; i++) u.soldiers.push({ alive: true, state: 'form', x: x + i % 20, z, vx: 0, vz: 0, lunge: 0, surge: 0, mcd: 1 }); return u; };
const field = () => { const units = [unit(0, -30, -110), unit(0, 0, -110), unit(1, -30, 110), unit(1, 0, 110)]; return { t: 0, started: false, over: false, winner: -1, units, soldiers: units.flatMap(u => u.soldiers), dead: [], newStuck: [], proj: [], events: [], orderLog: [] as object[], aiSides: [false, true], armies: [{ name: 'Aquilar' }, { name: 'Morivik' }] }; };
const camera = { cam: { target: { x: 0, y: 1, z: -95 }, radius: 115, alpha: -Math.PI / 2, beta: 1.12 } };
interface Sound { of: string | null; tune: string | null; now: { music?: string | null; me?: number; voices?: { cue: string }[] } }
const now = (): Sound => (window as unknown as { __sound: Sound }).__sound;

let ctx: FakeContext;
beforeEach(() => {
  vi.resetModules(); ctx = new FakeContext('size'); Object.assign(page, { ctx, loaded: [], cues: Object.fromEntries([...Object.keys(SORTS), ...BATTLE_MUSIC, ...VOICES].map(c => [c, [`${c}.mp3`]])) });
  vi.stubGlobal('window', { addEventListener: () => undefined }); vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } }); vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('fetch', async (p: string) => { page.loaded.push(p); return { ok: true, arrayBuffer: async () => new ArrayBuffer(p.startsWith('battle.') ? 403 : 20) }; });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined); vi.useFakeTimers();
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function open() {
  const { startBattleSound } = await import('../../src/audio'), s = { S: field(), speed: 1, replaying: false, atLiveEnd: true }, b = startBattleSound(s as never, camera as never);
  /** Time passes on the page. drawn: the battle draws its frames. */
  const go = async (seconds: number, drawn = true): Promise<void> => { for (let k = 0; k < seconds * 20; k++) { if (drawn) { if (s.S.started && s.speed) s.S.t += 0.05 * s.speed; b.frame(0.05); } await vi.advanceTimersByTimeAsync(50); ctx.pass(0.05); } };
  return { s, b, go };
}

describe('a battle on the page', () => {
  it('has music from its first card on, goes with the fight, and tells QA what is on', async () => {
    const { s, go } = await open(); await go(2); expect(now().tune).toBe('battle.aquilar.wait'); expect(now().now).toMatchObject({ music: 'battle.aquilar.wait', me: 0, voices: [] });
    s.S.started = true; for (const u of s.S.units) for (const m of u.soldiers) m.z = Math.sign(m.z) * 40; for (const u of s.S.units) u.mz = Math.sign(u.mz) * 40; await go(14); expect(now().tune).toBe('battle.aquilar.close');
    for (const u of s.S.units) { u.engaged = true; u.mz = Math.sign(u.mz); u.soldiers.forEach((m, i) => { m.z = u.mz; if (i < 10) m.state = 'fight'; }); } await go(14); expect(now().tune).toBe('battle.aquilar.fight');
    s.S.units[0]!.waverT = 0.5; await go(2); expect(now().now.voices!.map(v => v.cue)).toEqual([HOLD]);
    s.speed = 0; await go(5); expect(now().tune).toBe('battle.aquilar.fight'); s.speed = 1; // a pause
    Object.assign(s.S, { over: true, winner: 0 }); await go(1); expect(now().tune).toBe('battle.aquilar.won');
  });
  it('fades out when the page draws the battle no longer, is back with the next frame, and leaves nothing to the map', async () => {
    const { b, go } = await open(); await go(5); expect(now().tune).not.toBeNull(); b.frame(0); await go(6, false); expect(now().tune).toBeNull(); expect([...ctx.live].filter(x => x.loop && x.buffer!.duration > 30)).toEqual([]);
    await go(2); expect(now().tune).toBe('battle.aquilar.wait');
    const { startMapSound } = await import('../../src/audio'), view = { camera: { tx: 0, tz: 0, dist: 150 }, screen: () => [0, 0], cover: () => 'forest', land: () => null, people: 'basin', river: () => 0, town: () => Infinity, season: () => 'spring', moving: () => [], showing: false, film: 0 } as unknown as MapView;
    page.loaded.length = 0; const map = startMapSound(view, { seed: 1, turn: 1, player: 'basin', regions: {}, towns: {}, won: 0, lost: 0 } as unknown as Books); await go(4, false);
    expect(now().of).toBe('map'); expect(page.loaded.filter(p => /^(battle|voice)\./.test(p))).toEqual([]); expect([...ctx.live].filter(x => x.buffer!.duration > 30)).toEqual([]); map.close();
  });
  it('a page in the background does not lose its place: the browser halts the sound itself', async () => {
    const { go } = await open(); await go(5); const n = ctx.started; (document as unknown as { hidden: boolean }).hidden = true; await go(8, false); expect(now().tune).toBe('battle.aquilar.wait'); (document as unknown as { hidden: boolean }).hidden = false; await go(1); expect(ctx.started).toBe(n);
  });
  it('without the new files, as today, the battle has its other sounds and no warning', async () => {
    page.cues = Object.fromEntries(Object.keys(SORTS).map(c => [c, [`${c}.mp3`]])); const { s, go } = await open(); s.S.started = true; await go(5); s.S.units[0]!.engaged = true; s.S.units[0]!.waverT = 0.5; await go(3);
    expect(now().tune).toBeNull(); expect(now().now.voices).toEqual([]); expect(ctx.started).toBeGreaterThan(0); expect(console.warn).not.toHaveBeenCalled();
  });
});
