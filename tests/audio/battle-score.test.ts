// Whole battles with their music and their officer (#404, #405): the sim ends the same with and without, the music
// changes when the battle does, and at the player's ear the battle stands above the music from wherever he looks.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIM } from '../../src/sim';
import { viewOf, type BattleStateView, type UnitView } from '../../src/render/sim-view';
import { Replayer, recordBattle } from '../../src/render/replay';
import { earOf, LIMITS, Score, type SessionLike } from '../../src/audio/battle';
import { ANSWER, BATTLE_LOOPS, BATTLE_MUSIC, VOICES, WAR_CRY } from '../../src/audio/battle-cues';
import { BattleListener } from '../../src/audio/battle-listener';
import { readField } from '../../src/audio/battle-state';
import { SoundEngine } from '../../src/audio/engine';
import { BREAK, CROWD, HIT, LOOPS, ROAR, SORTS, type Ear } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { BETWEEN } from '../../src/audio/voices';
import { FakeContext, readOnly, settle } from './fakes';

const CUES = Object.fromEntries([...Object.keys(SORTS), ...BATTLE_MUSIC, ...VOICES].map(c => [c, [`${c}.mp3`]]));
const LONG: Record<string, number> = { [HIT]: 1.6, [BREAK]: 3, [ROAR]: 3, 'voice.crowd': 5, 'voice.cry': 1.8, 'voice.hold': 1.5, 'voice.flank': 1.8, 'voice.charge': 2.2, 'voice.pursue': 2.9 };
const long = (c: string): number => LONG[c] ?? (/\.(wait|fight)$/.test(c) ? 40.25 : c.endsWith('.close') ? 30.25 : /\.(won|lost)$/.test(c) ? 10 : (LOOPS as readonly string[]).includes(c) ? 16 : 0.7);
const tick = () => new Promise(r => setImmediate(r));

async function rig(limits: { readonly cap: number; readonly blows: number }) {
  const ctx = new FakeContext('size'), engine = new SoundEngine(CUES, new SoundSettings(null), limits.cap, [...LOOPS, ...BATTLE_LOOPS], { open: () => ctx as unknown as AudioContext, music: BATTLE_MUSIC, resolve: p => p, fetchBytes: p => Promise.resolve(new ArrayBuffer(Math.round(10 * long(p.replace('.mp3', ''))))) });
  engine.wake(); await settle();
  return { ctx, engine, listener: new BattleListener(engine, limits.blows), score: new Score(engine) };
}
const begin = (seed: number, auto = true): BattleStateView => { const S = viewOf(SIM.init({ seed })); SIM.setAI(0, auto); SIM.setAI(1, true); SIM.start(); return S; };
const session = (S: BattleStateView, o: Partial<SessionLike> = {}): SessionLike => ({ S, speed: 1, replaying: false, atLiveEnd: true, ...o });

const drone = (x: number, z: number, radius: number): Ear => earOf({ cam: { target: { x, z }, radius, alpha: -Math.PI / 2, beta: 1.12 } });
const middle = (us: readonly UnitView[]): [number, number] => { let n = 0, x = 0, z = 0; for (const u of us) { n += u.n; x += u.mx * u.n; z += u.mz * u.n; } return n ? [x / n, z / n] : [0, 0]; };
const OPENING = drone(0, -95, 115);
const closeUp = (S: BattleStateView): Ear => { const f = S.units.filter(u => u.engaged); return drone(...middle(f.length ? f : S.units.filter(u => u.side === 0 && u.n > 0)), 35); };
const inside = (S: BattleStateView): Ear => { const u = S.units.find(o => o.T.key === 'heavy' && o.state === 'ready' && o.n > 0) ?? S.units.find(o => o.n > 0)!, m = u.soldiers.find(s => s.alive); return { x: m?.x ?? 0, y: 1.1, z: (m?.z ?? 0) - 1, fx: 0, fz: 1, h: 2 }; };
const VIEWS: Record<string, readonly [(S: BattleStateView) => Ear, { readonly cap: number; readonly blows: number }]> = {
  opening: [() => OPENING, LIMITS.desktop], 'close up': [closeUp, LIMITS.desktop], 'first person': [inside, LIMITS.desktop], highest: [() => drone(0, -95, 520), LIMITS.desktop],
  'phone, opening': [() => OPENING, LIMITS.phone], 'phone, first person': [inside, LIMITS.phone],
};
const mid = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? NaN, low = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[Math.floor(l.length / 10)] ?? NaN, n1 = (v: number): string => v.toFixed(1);
/** Seconds between two frames of the battles below. */
const DT = 2 * SIM.DT;
const isMusic = (c: string): boolean => c.startsWith('battle.');

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => vi.restoreAllMocks());

describe('at the player\'s ear', () => {
  type Got = { r: Awaited<ReturnType<typeof rig>>; clash: number[]; music: number[]; gap: number[]; moments: Record<string, number[]>; loud: Record<string, number[]>; tunes: string[]; voices: string[]; stepped: number; fight: number; /** The officer over the clash and all else that is smaller, dB. */ over: number[] };
  const got: Record<string, Got> = {}; const waiting: { cue: string; lufs: number; at: number; g: Got }[] = [];
  const truth: string[] = [];
  beforeAll(async () => {
    for (const seed of [12]) { // one that the Republic loses in about five minutes; with the charge on foot seed 7 goes on for ten, and the Republic wins it (#326)
      for (const [v, [, limits]] of Object.entries(VIEWS)) { const r = await rig(limits); got[v] = { ...(got[v] ?? { clash: [], music: [], gap: [], moments: {}, loud: {}, tunes: [], voices: [], stepped: 0, fight: 0, over: [] }), r }; }
      const S = begin(seed); let over = 0; const seen: Record<string, string> = {};
      for (let f = 0; over < 13 * 30 && f < 700 * 30; f++) {
        if (S.over) { over++; if (over === 1) truth.push(`seed ${seed}: over at ${S.t.toFixed(0)} s, side ${S.winner} won`); }
        SIM.step(SIM.DT);
        if (f % 2) continue; // 15 frames a second, as a slow phone draws it
        for (const [v, [at]] of Object.entries(VIEWS)) {
          const g = got[v]!, { r } = g, ear = at(S), last = r.engine.moments.at(-1);
          r.listener.frame(S, ear, DT, true); r.score.frame(session(S), ear, DT); r.ctx.pass(DT);
          const now = r.score.music.now ?? 'none'; if (now !== seen[v]) { seen[v] = now; g.tunes.push(`${S.t.toFixed(0)} s ${now}`); }
          for (const m of r.engine.moments.slice(last ? r.engine.moments.indexOf(last) + 1 : 0)) { waiting.push({ cue: m.cue, lufs: m.lufs, at: m.at + 0.35, g }); if (VOICES.includes(m.cue)) { g.voices.push(`${S.t.toFixed(0)} s ${m.cue}`); g.over.push(m.over); } }
          for (let i = waiting.length - 1; i >= 0; i--) { const w = waiting[i]!; if (w.g !== g || r.ctx.currentTime < w.at) continue; waiting.splice(i, 1); const m = Object.entries(r.engine.heard()).find(([c]) => isMusic(c)); (g.loud[w.cue] ??= []).push(w.lufs); if (m) (g.moments[w.cue] ??= []).push(w.lufs - m[1]); }
          if (f % 16 === 0 && r.engine.tune?.endsWith('.fight') && !S.over) {
            const h = r.engine.heard(), m = h[r.engine.tune]!, c = h[CROWD] ?? -99; g.fight++; if (r.engine.calling) g.stepped++; else if (S.t > 40) { g.clash.push(c); g.music.push(m); g.gap.push(c - m); }
          }
        }
        S.dead.length = 0; S.newStuck.length = 0;
        if (f % 10 === 0) await tick();
      }
    }
  }, 240_000);

  it('the clash, a charge, a break and the officer stand clearly above the music', () => {
    const lines: string[] = [];
    for (const [v, g] of Object.entries(got)) {
      lines.push(`${v.padEnd(20)} clash ${n1(mid(g.clash))}, music in a fight ${n1(mid(g.music))}, apart ${n1(mid(g.gap))} usual, ${n1(low(g.gap))} in the quietest tenth; stepped back ${(100 * g.stepped / g.fight).toFixed(0)}% of the fight; the officer over the battle ${n1(mid(g.over))} usual, ${n1(Math.min(...g.over))} least`);
      lines.push(`${''.padEnd(20)} heard / above the music: ${Object.keys(g.loud).map(c => `${c} ${n1(mid(g.loud[c]!))} / ${n1(mid(g.moments[c] ?? []))} (${n1(Math.min(...g.moments[c] ?? []))} least)`).join(', ')}`);
    }
    console.info(`[sound] ${truth.join('; ')}\n${lines.join('\n')}\n${got.opening!.tunes.join(', ')}\n${got.opening!.voices.join(', ')}`);
    for (const [v, g] of Object.entries(got)) {
      expect(mid(g.gap), v).toBeGreaterThan(5); expect(low(g.gap), v).toBeGreaterThan(1.5); // 6 is clearly louder
      for (const c of [HIT, BREAK, ROAR]) expect(mid(g.moments[c]!), `${v} ${c}`).toBeGreaterThan(6);
      for (const c of VOICES) for (const m of g.moments[c] ?? []) expect(m, `${v} ${c}`).toBeGreaterThan(12);
      expect(mid(g.over), `${v}, the officer over the battle`).toBeGreaterThan(7); expect(Math.min(...g.over), v).toBeGreaterThan(4); // blows at arm's length in first person are the nearest to him
    }
  });
  it('the music goes with the battle: it waits, draws near, locks, and ends as the battle does', () => {
    for (const g of Object.values(got)) {
      const moods = g.tunes.filter(t => !t.includes('silent')).map(t => t.replace(/.*\./, '')); expect(moods.slice(0, 3)).toEqual(['wait', 'close', 'fight']); expect(moods.filter(m => m === 'lost').length).toBe(1); // the Republic loses this one
      expect(g.tunes.every(t => t.includes('aquilar'))).toBe(true);
    }
  });
  it('the officer speaks, seldom, and from every view the same matters', () => {
    // Which of the army's cries it is differs from battle to battle.
    const all = Object.values(got).map(g => g.voices.map(v => v.replace(/^\d+ s /, '').replace(/\.aquilar-\w$/, ''))); for (const a of all) expect(a).toEqual(all[0]);
    expect(all[0]!.filter(c => c === WAR_CRY)).toHaveLength(1); expect(all[0]!.filter(c => c === ANSWER)).toHaveLength(1); expect(all[0]!.length).toBeGreaterThan(4); expect(all[0]!.length).toBeLessThan(230 / BETWEEN / 2);
  });
});

describe('it only listens', () => {
  it('the same seed and orders end on the same hash with the music and the officer on and off, and nothing is written', async () => {
    const run = async (r: Awaited<ReturnType<typeof rig>> | null): Promise<string> => {
      const S = begin(7, false), guarded = readOnly(S);
      for (let f = 0; f < 100 * 30; f++) { if (f === 900) SIM.orderMove(S.units.filter(u => u.side === 0).slice(1, 4), -20, -30, true); SIM.step(SIM.DT); if (r) { r.listener.frame(guarded, OPENING, SIM.DT, true); r.score.frame(session(guarded), OPENING, SIM.DT); r.ctx.pass(SIM.DT); if (f % 30 === 0) await tick(); } S.dead.length = 0; S.newStuck.length = 0; }
      return SIM.hash();
    };
    const off = await run(null), r = await rig(LIMITS.desktop), on = await run(r); expect(r.engine.tune).not.toBeNull(); expect(r.score.officer.said.length).toBeGreaterThan(0); expect(on).toBe(off);
    console.info(`[sound] hash with music and voices ${on}, without ${off}; now ${r.score.line}`);
  }, 60_000);
  it('a replay has the same music and the same lines at the same moments', async () => {
    const S = begin(3); while (S.t < 85) SIM.step(SIM.DT); const rec = recordBattle({ seed: 3 });
    const play = async (): Promise<string[]> => { const r = await rig(LIMITS.desktop), rep = new Replayer(rec), out: string[] = []; let was = ''; while (rep.step()) { r.score.frame(session(rep.S, { replaying: true, atLiveEnd: false }), OPENING, SIM.DT); r.ctx.pass(SIM.DT); const now = `${r.engine.tune} ${r.score.officer.said.length}`; if (now !== was) out.push(`${rep.S.tick} ${was = now}`); if (rep.S.tick % 10 === 0) await tick(); } return out; };
    const first = await play(); expect(first.length).toBeGreaterThan(3); expect(await play()).toEqual(first);
  }, 60_000);
  it('a look at the battle costs little', () => {
    const S = begin(3); while (S.t < 82) SIM.step(SIM.DT); const t = performance.now(); for (let i = 0; i < 200; i++) readField(S); const ms = (performance.now() - t) / 200; console.info(`[sound] a look at the lines ${ms.toFixed(3)} ms, four a second`); expect(ms).toBeLessThan(3);
  });
});
