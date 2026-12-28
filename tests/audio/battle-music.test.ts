// The music of a battle follows the fight (#404). The engine is the real one, only the browser under it is a stand-in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BattleStateView } from '../../src/render/sim-view';
import { BATTLE_ASIDE, BATTLE_LOOPS, BATTLE_MUSIC, HEARD, HIGH, PAUSED, type Mood } from '../../src/audio/battle-cues';
import { AHEAD, BAR, BattleMusic, CALM, CROSS, HOLD_FOR, REST, ROUNDS, type Look } from '../../src/audio/battle-music';
import { setOf, sideOf, type Field } from '../../src/audio/battle-state';
import { LIMITS } from '../../src/audio/battle';
import { SoundEngine } from '../../src/audio/engine';
import { HIT, LOOPS, NEAR, SORTS } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { FakeContext, settle } from './fakes';

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => vi.restoreAllMocks());

const CUES = Object.fromEntries([...BATTLE_MUSIC, ...Object.keys(SORTS)].map(c => [c, [`${c}.mp3`]]));
/** Seconds of the files: loops are a quarter of a second longer than they play. */
const long = (p: string): number => (/\.(wait|fight)\.mp3$/.test(p) ? 40.3 : p.includes('.close.') ? 30.3 : /\.(won|lost)\.mp3$/.test(p) ? 10 : 2);
const tick = () => new Promise(r => setImmediate(r));
const FAR: Field = { gap: Infinity, fighting: 0, share: 0, men: [600, 600] }, CLOSE: Field = { ...FAR, gap: 80 }, RAID: Field = { ...CLOSE, gap: 120, share: 0.05, fighting: 60 }, FIGHT: Field = { ...FAR, gap: 1, share: 0.15, fighting: 170 };
type Battle = { over: boolean; winner: -1 | 0 | 1; started: boolean; armies: { name: string }[] };
const battle = (a = 'River Republic', b = 'Highland Clans'): Battle => ({ over: false, winner: -1, started: true, armies: [{ name: a }, { name: b }] });

async function rig(o: { missing?: RegExp; settings?: SoundSettings; slow?: boolean; cap?: number } = {}) {
  const ctx = new FakeContext('size'), settings = o.settings ?? new SoundSettings(null), asked: string[] = [], begun: { cue: string; at: number; wait: number }[] = [];
  const engine = new SoundEngine(CUES, settings, o.cap ?? LIMITS.desktop.cap, [...LOOPS, ...BATTLE_LOOPS], { open: () => ctx as unknown as AudioContext, music: BATTLE_MUSIC, resolve: p => p,
    fetchBytes: p => { asked.push(p); return o.missing?.test(p) ? Promise.reject(new Error('HTTP 404')) : Promise.resolve(new ArrayBuffer(Math.round(long(p) * 10))); } });
  const begin = engine.beginTune.bind(engine); engine.beginTune = (c, g, over, wait = 0, rounds) => { const ok = begin(c, g, over, wait, rounds); if (ok) begun.push({ cue: c.replace('battle.', ''), at: ctx.currentTime + wait, wait }); return ok; };
  engine.preload(); engine.wake(); await settle();
  const m = new BattleMusic(engine), look: { -readonly [K in keyof Look]: Look[K] } = { me: 0, field: FAR, y: 51, paused: false, away: false };
  const r = {
    ctx, settings, engine, m, look, asked, begun, S: battle(),
    held: () => BATTLE_MUSIC.filter(c => engine['ready'].has(c)).length,
    level: () => Math.max(-99, ...Object.entries(engine.heard()).filter(([c]) => c.startsWith('battle.')).map(([, l]) => l)),
    async run(seconds: number, each: () => void = () => undefined, fps = 30): Promise<void> { for (let k = 0; k < Math.round(seconds * fps); k++) { m.frame(r.S as unknown as BattleStateView, look, 1 / fps); ctx.pass(1 / fps); each(); if (k % 10 === 0) await tick(); } },
    async until(ok: () => boolean, most = 60): Promise<number> { const from = ctx.currentTime; while (!ok() && ctx.currentTime - from < most) await r.run(1 / 30); expect(ok()).toBe(true); return ctx.currentTime - from; },
  };
  return r;
}
const cues = (r: { begun: { cue: string }[] }): string[] => r.begun.map(b => b.cue);

describe('it follows the fight', () => {
  it('waits, draws near, locks, and is won: each once, and nothing after the end', async () => {
    const r = await rig(); await r.run(30); r.look.field = CLOSE; await r.run(20); r.look.field = FIGHT; await r.run(60);
    Object.assign(r.S, { over: true, winner: 0 }); await r.run(60);
    expect(cues(r)).toEqual(['aquilar.wait', 'aquilar.close', 'aquilar.fight', 'aquilar.won']); expect(r.engine.tune).toBeNull(); expect(r.ctx.live.size).toBe(0);
  });
  it('is lost for the one who loses, whichever side he leads, and a draw has no music', async () => {
    for (const [me, winner, last] of [[0, 1, 'aquilar.lost'], [1, 0, 'morivik.lost'], [1, 1, 'morivik.won'], [0, -1, undefined]] as const) {
      const r = await rig(); r.look.me = me; r.look.field = FIGHT; await r.run(15); const n = r.begun.length; Object.assign(r.S, { over: true, winner }); await r.run(15);
      expect(r.begun[n]?.cue).toBe(last); expect(r.engine.tune).toBeNull();
    }
  });
  it('changes on a bar line of the piece that is on, to the sample, and that one fades over a second', async () => {
    for (const fps of [60, 24, 12]) {
      const r = await rig(); await r.run(17.3, undefined, fps); const one = r.begun[0]!, old = [...r.ctx.live].find(s => s.loop)!; r.look.field = CLOSE; await r.run(4, undefined, fps);
      const two = r.begun[1]!, bar = (40.3 - 0.25) / 16, bars = (two.at - one.at) / bar;
      expect(two.cue).toBe('aquilar.close'); expect(Math.abs(bars - Math.round(bars))).toBeLessThan(0.002); expect(bar).toBeCloseTo(BAR, 1);
      expect(two.at - one.at).toBeGreaterThan(17.2); expect(two.at - one.at).toBeLessThan(17.3 + BAR + 0.3); expect(old.until - two.at).toBeCloseTo(CROSS, 3); expect(two.wait).toBeLessThanOrEqual(Math.max(AHEAD, 2 / fps));
    }
  });
  it('does not flicker: a mood holds for ten seconds, whatever the field does', async () => {
    const r = await rig(); let k = 0; await r.run(120, () => { r.look.field = k++ < 1800 ? [FAR, CLOSE][Math.floor(k / 20) % 2]! : [FIGHT, CLOSE][Math.floor(k / 20) % 2]!; });
    expect(r.begun.length).toBeGreaterThan(4); expect(cues(r).slice(-1)).toEqual(['aquilar.fight']); // a fight that comes and goes is one fight
    for (let i = 1; i < r.begun.length; i++) expect(r.begun[i]!.at - r.begun[i - 1]!.at).toBeGreaterThan(HOLD_FOR - 0.2);
  });
  it('but the end comes at once, also in the first second of a mood', async () => {
    const r = await rig(); await r.run(12); r.look.field = FIGHT; await r.until(() => r.begun.length === 2, 4); const at = r.ctx.currentTime;
    Object.assign(r.S, { over: true, winner: 0 }); await r.until(() => r.begun.length === 3, 3); expect(cues(r).at(-1)).toBe('aquilar.won'); expect(r.begun.at(-1)!.at - at).toBeLessThan(1.7);
    const s = await rig(); s.look.field = FIGHT; await s.run(40); s.look.field = { ...FIGHT, men: [700, 60] }; await s.run(3); Object.assign(s.S, { over: true, winner: 0 }); const end = s.ctx.currentTime; await s.run(1);
    expect(s.begun.at(-1)!.cue).toBe('aquilar.won'); expect(s.begun.at(-1)!.at - end).toBeLessThan(0.05); // it was unpacked already
  });
  it('a few skirmishers or riders are no fight, and a lull after one does not leave its music running', async () => {
    const r = await rig(); r.look.field = RAID; await r.run(40); expect(cues(r)).toEqual(['aquilar.wait']);
    r.look.field = FIGHT; await r.run(20); expect(cues(r).at(-1)).toBe('aquilar.fight');
    r.look.field = { ...CLOSE, gap: 40 }; const t = await r.until(() => cues(r).at(-1) === 'aquilar.close', 20); expect(t).toBeGreaterThan(CALM - 0.1); expect(t).toBeLessThan(CALM + BAR + 0.5);
    r.look.field = FAR; await r.until(() => cues(r).at(-1) === 'aquilar.wait', 20);
  });
  it('is uneasy before the battle has begun, however near they stand', async () => { const r = await rig(); r.S.started = false; r.look.field = CLOSE; await r.run(20); expect(cues(r)).toEqual(['aquilar.wait']); });
});

describe('not wearing thin', () => {
  it('three rounds of a loop, then some twenty seconds of silence, and it comes back', async () => {
    const r = await rig(); r.look.field = FIGHT; await r.run(1); let quiet = 0; const starts: number[] = []; let was = false;
    await r.run(300, () => { const on = r.ctx.live.size > 0; if (!on) quiet++; if (on && !was) starts.push(r.ctx.currentTime); was = on; });
    expect(new Set(cues(r))).toEqual(new Set(['aquilar.fight'])); expect(starts.length).toBe(3);
    const round = 40.05, gap = r.begun[1]!.at - r.begun[0]!.at - ROUNDS * round; expect(gap).toBeGreaterThan(REST - 0.5); expect(gap).toBeLessThan(REST + 0.5); expect(quiet / 30).toBeGreaterThan(2 * REST - 1);
  });
  it('a new mood breaks the silence', async () => {
    const r = await rig(); await r.until(() => r.begun.length > 0, 2); await r.run(125); expect(r.engine.tune).toBeNull(); expect(r.m.now).toContain('silent'); r.look.field = CLOSE; await r.until(() => r.begun.length === 2, 1); expect(cues(r).at(-1)).toBe('aquilar.close');
  });
});

describe('whose music', () => {
  const S = (a: string, b: string) => battle(a, b) as unknown as BattleStateView;
  it('his own set, or else the enemy\'s, or else Aquilar\'s', () => {
    expect(setOf(S('River Republic', 'Highland Clans'), 0)).toBe('aquilar'); expect(setOf(S('River Republic', 'Highland Clans'), 1)).toBe('morivik');
    expect(setOf(S('Aquilar', 'Morivik'), 1)).toBe('morivik'); expect(setOf(S('Tallas', 'Morivik'), 0)).toBe('morivik'); expect(setOf(S('Aquilar', 'Almadena'), 1)).toBe('aquilar');
    expect(setOf(S('Tallas', 'Almadena'), 0)).toBe('aquilar'); expect(setOf({} as BattleStateView, 0)).toBe('aquilar');
  });
  it('his side is the one the page names first to the sim, and before that the one he looks from', () => {
    const log = (...o: [string, unknown[]][]) => ({ orderLog: o.map(([kind, args]) => ({ tick: 0, kind, args })) }) as unknown as BattleStateView;
    expect(sideOf(log(['setAI', [1, true]], ['setAI', [0, true]], ['start', []]), true)).toBe(1); expect(sideOf(log(['orderPlace', [{ unit: 3 }, 0, 0]], ['setAI', [0, false]]), false)).toBe(0);
    expect(sideOf(log(), true)).toBe(0); expect(sideOf(log(), false)).toBe(1);
  });
});

describe('volume', () => {
  it('is heard as loud as the mix says in each mood, softer in a pause and from high up', async () => {
    const r = await rig(); for (const [f, mood] of [[FAR, 'wait'], [CLOSE, 'close'], [FIGHT, 'fight']] as [Field, Mood][]) { r.look.field = f; await r.run(16); expect(r.level()).toBeCloseTo(HEARD[mood], 1); }
    r.look.paused = true; await r.run(3); expect(r.level()).toBeCloseTo(HEARD.fight - PAUSED, 1); expect(r.engine.tune).toBe('battle.aquilar.fight'); r.look.paused = false; await r.run(1); expect(r.level()).toBeCloseTo(HEARD.fight, 1);
    r.look.y = 227; await r.run(1); expect(r.level()).toBeCloseTo(HEARD.fight - HIGH.less, 1); r.look.field = FAR; await r.run(15); expect(r.level()).toBeCloseTo(HEARD.wait, 1);
  });
  it('steps back for a charge and comes back', async () => {
    const r = await rig(); r.look.field = FIGHT; await r.run(5); expect(r.engine.play(HIT, { gain: 1, pan: 0 })).toBe(true); let low = 0; await r.run(1.5, () => { low = Math.min(low, r.level()); });
    expect(low).toBeLessThan(HEARD.fight - BATTLE_ASIDE + 0.5); await r.run(5); expect(r.level()).toBeGreaterThan(HEARD.fight - 0.3);
    expect(r.engine.play(NEAR, { gain: 1, pan: 0 })).toBe(true); await r.run(0.3); expect(r.level()).toBeGreaterThan(HEARD.fight - 0.3);
  });
  it('muted or with its slider down nothing is loaded and none begins, and then it does', async () => {
    const settings = new SoundSettings(null); settings.setLevel('music', 0); const r = await rig({ settings }); await r.run(10); expect(r.begun).toEqual([]); expect(r.asked.filter(p => p.startsWith('battle.'))).toEqual([]);
    settings.setLevel('music', 0.7); await r.run(2); expect(cues(r)).toEqual(['aquilar.wait']); settings.setMute(true); r.look.field = FIGHT; await r.run(20); expect(r.begun).toHaveLength(1); expect(r.engine.tune).toBeNull();
    settings.setMute(false); await r.run(2); expect(cues(r).at(-1)).toBe('aquilar.fight');
  });
  it('takes no place from the effects on a phone', async () => {
    const r = await rig({ cap: LIMITS.phone.cap }); await r.run(3); let n = 0; while (r.engine.play(NEAR, { gain: 1, pan: 0 })) n++; expect(n).toBe(LIMITS.phone.cap); expect(r.engine.tune).toBe('battle.aquilar.wait');
  });
});

describe('files and memory', () => {
  it('at most two pieces are unpacked, and only those that are wanted', async () => {
    const r = await rig(); let most = 0; const see = () => { most = Math.max(most, r.held()); };
    expect(r.asked.filter(p => p.startsWith('battle.'))).toEqual([]);
    for (const f of [FAR, CLOSE, FIGHT, FAR, FIGHT, { ...FIGHT, men: [40, 700] as const }]) { r.look.field = f; await r.run(25, see); }
    Object.assign(r.S, { over: true, winner: 1 }); await r.run(15, see);
    expect(most).toBe(2); expect(r.held()).toBe(0); expect([...r.engine['decoded'].keys()].filter(f => f.startsWith('battle.'))).toEqual([]);
    expect(r.asked.filter(p => p.startsWith('battle.')).every(p => p.startsWith('battle.aquilar.'))).toBe(true); expect(r.asked.some(p => p.includes('.won.'))).toBe(false);
  });
  it('a missing mood is silent, with one warning, and the next one plays', async () => {
    const r = await rig({ missing: /close/ }); await r.run(12); r.look.field = CLOSE; await r.run(15); expect(r.engine.tune).toBeNull(); expect(r.ctx.live.size).toBe(0);
    r.look.field = FIGHT; await r.run(5); expect(cues(r)).toEqual(['aquilar.wait', 'aquilar.fight']); expect(warn).toHaveBeenCalledTimes(1);
  });
  it('with no file at all the battle goes on without music', async () => {
    const r = await rig({ missing: /^battle/ }); for (const f of [FAR, CLOSE, FIGHT]) { r.look.field = f; await r.run(15); } Object.assign(r.S, { over: true, winner: 0 }); await r.run(10); expect(r.begun).toEqual([]);
  });
});

describe('replay and restart', () => {
  it('a new battle or a replay begins anew, and a replay ends with the same music', async () => {
    const r = await rig(); r.look.field = FIGHT; await r.run(20); Object.assign(r.S, { over: true, winner: 0 }); await r.run(3);
    r.S = battle(); r.look.field = FAR; await r.run(2); expect(cues(r).at(-1)).toBe('aquilar.wait'); r.look.field = FIGHT; await r.run(15); Object.assign(r.S, { over: true, winner: 0 }); await r.run(3); expect(cues(r).slice(-2)).toEqual(['aquilar.fight', 'aquilar.won']);
  });
  it('a replay left early runs on unheard, and its end is not told again', async () => {
    const r = await rig(); r.look.field = FIGHT; await r.run(15); r.look.away = true; await r.run(4); expect(r.ctx.live.size).toBe(0); Object.assign(r.S, { over: true, winner: 0 }); await r.run(1); r.look.away = false; await r.run(10); expect(cues(r)).toEqual(['aquilar.fight']);
  });
  it('a battle nobody draws any longer falls silent, and is heard again with the next frame', async () => {
    const r = await rig(); await r.run(5); r.m.leave(); r.ctx.pass(3); expect(r.ctx.live.size).toBe(0); await r.run(2); expect(cues(r)).toEqual(['aquilar.wait', 'aquilar.wait']);
  });
});
