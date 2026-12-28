import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine, type EngineDeps } from '../../src/audio/engine';
import { loopBuffer, loopChannels } from '../../src/audio/loop';
import { picksText } from '../../src/audio/listen/picks';
import { EMPTY, loadManifest, parseManifest, urlOf } from '../../src/audio/manifest';
import { SoundSettings } from '../../src/audio/settings';
import { startBattleSound } from '../../src/audio/battle';
import { FakeContext, settle } from './fakes';

let warn: ReturnType<typeof vi.spyOn>, error: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); error = vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { expect(error).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const bytes = () => Promise.resolve(new ArrayBuffer(8));
const make = (ctx: FakeContext | null, deps: EngineDeps = {}, settings = new SoundSettings(null)) =>
  new SoundEngine({ hit: ['good.mp3', 'gone.mp3'], roar: ['roar.mp3'] }, settings, 4, ['roar'], { open: () => ctx as unknown as AudioContext | null, resolve: p => p, fetchBytes: bytes, ...deps });
const hit = { gain: 0.5, pan: 0 };

describe('sound never breaks the game', () => {
  it('skips a missing file and plays the rest', async () => {
    const ctx = new FakeContext(), e = make(ctx, { resolve: p => (p === 'gone.mp3' ? undefined : p) });
    e.preload(); e.wake(); await settle();
    expect(e.play('hit', hit)).toBe(true); expect(warn).toHaveBeenCalledTimes(1); expect(e.skipped).toEqual(['gone.mp3']);
    expect(e.play('no such cue', hit)).toBe(false); expect(() => e.bed('no such cue', 1, 0)).not.toThrow();
  });
  it('stays silent when the server fails or no file can be decoded', async () => {
    for (const [ctx, deps] of [[new FakeContext(), { fetchBytes: () => Promise.reject(new Error('HTTP 404')) }], [new FakeContext(null), {}]] as const) {
      const e = make(ctx, deps), told = vi.fn(); e.onSkip = told; e.wake(); await settle();
      expect([...e.skipped].sort()).toEqual(['gone.mp3', 'good.mp3', 'roar.mp3']); expect(told).toHaveBeenCalledTimes(3);
      expect(e.play('hit', hit)).toBe(false); e.bed('roar', 1, 0); e.silence(); expect(ctx.started).toBe(0);
    }
  });
  it('stays silent when the browser has no sound or refuses it', async () => {
    const e = make(null); expect(e.state).toBe('waiting'); e.wake(); e.wake(); await settle();
    expect(e.state).toBe('none'); expect(e.play('hit', hit)).toBe(false); e.silence(); e.sleep(); e.resume();
    const broken = new FakeContext(); broken.createGain = () => { throw new Error('no'); };
    const b = make(broken); expect(() => b.wake()).not.toThrow(); expect(b.state).toBe('none');
  });
  it('waits for a tap: nothing plays before one', async () => {
    const ctx = new FakeContext(), e = make(ctx); e.preload(); await settle();
    expect(e.play('hit', hit)).toBe(false); expect(ctx.started).toBe(0);
    e.wake(); await settle(); expect(e.play('hit', hit)).toBe(true);
  });
  it('a battle view whose page breaks under sound still gets a frame() that does nothing', () => {
    vi.stubGlobal('document', undefined);
    const s = startBattleSound({} as never, {} as never);
    expect(() => s.frame(0.016)).not.toThrow();
  });
});

describe('engine', () => {
  it('gives the crowd a place when single sounds fill every one', async () => {
    const ctx = new FakeContext(), e = make(ctx); e.wake(); await settle();
    const got = [1, 2, 3, 4, 5].map(() => e.play('hit', hit));
    expect(got).toEqual([true, true, true, true, false]);
    e.bed('roar', 0.5, 0); expect(e.playing).toBe(4); ctx.pass(0.1); expect(ctx.live.size).toBe(4); expect(ctx.most).toBe(4);
    ctx.pass(2); expect(e.playing).toBe(1); // the crowd goes on
  });
  it('remembers volumes and mute, and survives a broken store', () => {
    const m = new Map<string, string>(), store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    const a = new SoundSettings(store); a.setLevel('music', 0.25); a.setMute(true);
    const b = new SoundSettings(store); expect(b.level('music')).toBe(0.25); expect(b.level('fx')).toBe(0.8); expect(b.mute).toBe(true);
    m.set('rome.sound', '{oops'); expect(new SoundSettings(store).mute).toBe(false);
    m.set('rome.sound', 'null'); expect(new SoundSettings(store).level('fx')).toBe(0.8);
    expect(() => new SoundSettings({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } }).setMute(true)).not.toThrow();
  });
  it('makes a loop that joins without a jump and drops the silence MP3 adds', () => {
    const rate = 1000, x = new Float32Array(3000);
    for (let i = 40; i < 2950; i++) x[i] = Math.sin(i / 9);
    const [out] = loopChannels([x], rate), jump = Math.abs(out![0]! - out![out!.length - 1]!);
    expect(jump).toBeLessThan(0.15); expect(out!.length).toBeLessThan(2911); expect(out!.length).toBeGreaterThan(2500);
    expect(Math.max(...out!.slice(0, 20).map(Math.abs))).toBeGreaterThan(0.5);
  });
});

describe('loops by format', () => {
  /** A clean loop: a whole number of waves, so the last sample runs on into the first. */
  const clean = () => {
    const data = Float32Array.from({ length: 4000 }, (_, i) => 0.5 * Math.sin((i / 4000) * 2 * Math.PI * 8));
    return { numberOfChannels: 1, length: 4000, sampleRate: 1000, duration: 4, getChannelData: () => data } as unknown as AudioBuffer;
  };
  const ctx = new FakeContext() as unknown as BaseAudioContext;
  it('leaves a FLAC loop exactly as it was made', () => {
    const buf = clean(), before = buf.getChannelData(0).slice();
    for (const f of ['cues/clash-crowd.flac', 'cues/CROWD.FLAC']) expect(loopBuffer(ctx, buf, f)).toBe(buf);
    expect(buf.getChannelData(0)).toEqual(before);
  });
  it('still trims and joins MP3 and M4A loops', () => {
    for (const f of ['a.mp3', 'a.m4a']) { const buf = clean(), out = loopBuffer(ctx, buf, f); expect(out).not.toBe(buf); expect(out.length).toBeLessThan(buf.length); }
  });
  it('the engine loops a FLAC crowd at its full length and an MP3 crowd folded', async () => {
    for (const [file, whole] of [['roar.flac', true], ['roar.mp3', false]] as const) {
      const ctx = new FakeContext(4), e = new SoundEngine({ roar: [file] }, new SoundSettings(null), 4, ['roar'], { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: bytes });
      e.wake(); await settle(); e.bed('roar', 0.5, 0);
      expect([...ctx.live].map(s => s.buffer!.duration === 4)).toEqual([whole]);
    }
  });
});

describe('manifest', () => {
  const good = { version: 1, listen: [{ id: 'clash', title: 'Clash', about: 'x', versions: [{ id: 'a', label: 'A', how: 'h', file: 'listen/a.mp3', loop: false }, { id: 'b' }] }, { id: 'empty', versions: [] }, 5], cues: { 'clash.near': ['cues/a.mp3', 7], none: [] } };
  it('keeps what is usable', () => {
    const m = parseManifest(good);
    expect(m.listen.map(g => [g.id, g.versions.map(v => v.id)])).toEqual([['clash', ['a']]]); expect(m.cues).toEqual({ 'clash.near': ['cues/a.mp3'] });
    for (const bad of [null, 3, 'x', [], { version: 2, cues: good.cues }]) expect(parseManifest(bad)).toEqual(EMPTY);
  });
  it('finds files by their path in the manifest, and none that are not there', () => {
    expect(urlOf('cues/a.mp3', { '../../assets/audio/cues/a.mp3': '/assets/a-1.mp3' })).toBe('/assets/a-1.mp3'); expect(urlOf('cues/nothing.mp3')).toBeUndefined();
  });
  it('loads as an empty list when the file cannot be read', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    expect(await loadManifest()).toEqual(EMPTY);
  });
});

it('writes the picks as plain text', () => {
  const g = parseManifest({ version: 1, listen: [{ id: 'c', title: 'Clash', versions: [{ id: 'a', file: 'a' }, { id: 'b', file: 'b' }] }, { id: 'm', title: 'Music', versions: [{ id: 'a', file: 'a' }] }, { id: 'v', title: 'Cry', versions: [{ id: 'a', file: 'a' }] }] }).listen;
  expect(picksText(g, { c: 'b', m: 'none' }, { c: ' less wood,\nmore iron ', m: '  ' }, [{ id: 'x', short: 'Silent switch on', answer: 'no' }, { id: 'y', short: 'Silent switch off' }], 'local', 'Safari')).toBe(
    'Sound picks\n- Clash: B\n  Note: less wood, more iron\n- Music: none of these\n- Cry: not picked\nPhone check\n- Silent switch on: not heard\n- Silent switch off: not tried\nBuild: local\nBrowser: Safari');
});
