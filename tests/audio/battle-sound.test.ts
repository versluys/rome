// Sound only listens (CLAUDE.md, "Sound (Phase 6)"). These play whole battles with the engine attached.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIM } from '../../src/sim';
import { Replayer, recordBattle } from '../../src/render/replay';
import { viewOf, type BattleStateView } from '../../src/render/sim-view';
import { earOf, isLive, LIMITS } from '../../src/audio/battle';
import { BattleListener, CROWD, crowdGain, crowdShare, NEAR, blowGain, type Ear } from '../../src/audio/battle-listener';
import { SoundEngine, type SoundOut } from '../../src/audio/engine';
import { SoundSettings } from '../../src/audio/settings';
import { FakeContext, readOnly, settle } from './fakes';

const CUES = { [NEAR]: ['a.mp3', 'b.mp3', 'c.mp3'], [CROWD]: ['crowd.mp3'] };
const ORDERS = ['orderMove', 'orderAttack', 'setAI', 'start', 'init', 'step', 'captainRally'] as const;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => vi.restoreAllMocks());

async function rig(limits: { readonly cap: number; readonly blows: number }, seconds = 1.2) {
  const ctx = new FakeContext(seconds);
  const engine = new SoundEngine(CUES, new SoundSettings(null), limits.cap, [CROWD], { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: () => Promise.resolve(new ArrayBuffer(8)) });
  engine.wake(); await settle();
  return { ctx, engine, listener: new BattleListener(engine, limits.blows) };
}

function begin(seed: number): BattleStateView { const S = viewOf(SIM.init({ seed })); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start(); return S; }

/** Stand beside a fighting man, or over the field while nobody fights. */
function inTheFight(S: BattleStateView): Ear {
  const m = S.soldiers.find(s => s.alive && s.state === 'fight');
  return m ? { x: m.x + 2, y: 1.7, z: m.z, fx: 0, fz: 1 } : { x: 0, y: 60, z: -90, fx: 0, fz: 1 };
}

/** Plays a battle as the view does: some ticks, then one sound frame, then the view empties its lists. */
function play(S: BattleStateView, ticks: number, perFrame: number, frame: ((s: BattleStateView, ear: Ear) => void) | null): void {
  for (let t = 0; t < ticks && !S.over; t += perFrame) {
    for (let k = 0; k < perFrame; k++) SIM.step(SIM.DT);
    const n = [S.dead.length, S.newStuck.length];
    frame?.(S, inTheFight(S));
    expect([S.dead.length, S.newStuck.length]).toEqual(n);
    S.dead.length = 0; S.newStuck.length = 0;
  }
}

describe('sound changes no battle', () => {
  const TICKS = 150 * 30;
  it('the same seed and orders end on the same hash with sound on and off', async () => {
    const orders = (S: BattleStateView, half: number) => { if (half === 1) { SIM.setAI(0, false); SIM.orderMove(S.units.filter(u => u.side === 0).slice(1, 4), -20, -30, true); } };
    const run = (frame: Parameters<typeof play>[3]): string => { const S = begin(7); for (const h of [0, 1]) { orders(S, h); play(S, TICKS / 2, 2, frame); } return SIM.hash(); };
    const off = run(null), { ctx, listener } = await rig(LIMITS.desktop);
    const on = run((S, ear) => { listener.frame(S, ear, 1 / 30, true); ctx.pass(1 / 30); });
    expect(ctx.started).toBeGreaterThan(50); // it did play
    expect(on).toBe(off);
    console.info(`[sound] hash with sound ${on}, without ${off}; ${ctx.started} sounds started`);
  });

  it('writes nothing to the battle state, empties no list and gives no order', async () => {
    const S = begin(11), { ctx, listener } = await rig(LIMITS.desktop);
    while (S.t < 70) SIM.step(SIM.DT);
    const guarded = readOnly(S), spies = ORDERS.map(o => vi.spyOn(SIM, o as 'start'));
    expect(() => { (guarded.dead as unknown[]).length = 0; }).toThrow(); // the guard works
    const log = S.orderLog.length;
    for (let i = 0; i < 300; i++) {
      for (const s of spies) s.mockRestore();
      SIM.step(SIM.DT);
      const watch = ORDERS.map(o => vi.spyOn(SIM, o as 'start'));
      listener.frame(guarded, inTheFight(S), 1 / 30, true); ctx.pass(1 / 30);
      for (const w of watch) { expect(w).not.toHaveBeenCalled(); w.mockRestore(); }
    }
    expect(ctx.started).toBeGreaterThan(0);
    expect(S.dead.length).toBeGreaterThan(0); // never emptied, because the view did not run
    expect(S.orderLog.length).toBeGreaterThanOrEqual(log);
  });

  it('src/audio imports nothing from the sim and only types from the view', () => {
    const dir = join(__dirname, '../../src/audio');
    for (const f of readdirSync(dir, { recursive: true }) as string[]) {
      if (!f.endsWith('.ts')) continue;
      for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
        if (/from '.*\/sim'/.test(line)) throw new Error(`${f}: ${line}`);
        if (/from '.*\/(render|shared|data|ui)\//.test(line)) expect(line, f).toMatch(/^import type /);
      }
    }
  });
});

describe('sounds at once', () => {
  for (const speed of [1, 4]) {
    it(`stay within the cap through a full battle at ${speed}x, and speed adds no blows`, async () => {
      // 2.4 s recordings, twice as long as a clash should be, to press on the cap
      const rigs = await Promise.all(Object.entries(LIMITS).map(async ([name, limits]) => ({ name, limits, ms: 0, worst: 0, ...await rig(limits, 2.4) })));
      const S = begin(3);
      let frames = 0;
      play(S, 900 * 30, speed, (s, ear) => {
        frames++;
        for (const r of rigs) {
          const t0 = performance.now(); r.listener.frame(s, ear, 1 / 30, true); const t = performance.now() - t0;
          r.ms += t; r.worst = Math.max(r.worst, t); r.ctx.pass(1 / 30);
        }
      });
      expect(S.over).toBe(true);
      for (const { name, limits, ms, worst, ctx, engine } of rigs) {
        console.info(`[sound] ${name} ${speed}x: at most ${ctx.most} of ${limits.cap} at once, ${ctx.started} started in ${(frames / 30).toFixed(0)} s, update ${(ms / frames).toFixed(4)} ms average, ${worst.toFixed(2)} ms worst`);
        expect(ctx.most).toBeLessThanOrEqual(limits.cap); expect(engine.peak).toBe(ctx.most);
        expect(ctx.most).toBeGreaterThan(limits.cap / 3); // it was a real test of the cap
        expect(ctx.started / (frames / 30)).toBeLessThanOrEqual(limits.blows + 1);
        expect(ms / frames).toBeLessThan(0.5);
      }
    });
  }
});

describe('pause, restart and replay', () => {
  /** A battle in the middle of the fight, sounding. */
  async function fighting() {
    const S = begin(3), r = await rig(LIMITS.desktop);
    while (S.t < 75) SIM.step(SIM.DT);
    play(S, 150, 1, (s, ear) => { r.listener.frame(s, ear, 1 / 30, true); r.ctx.pass(1 / 30); });
    expect(r.ctx.audible()).toBeGreaterThan(1);
    return { S, ...r };
  }

  it('a pause silences the battle, and going on does not start with a burst', async () => {
    const { S, ctx, listener } = await fighting();
    listener.frame(S, inTheFight(S), 1 / 30, false);
    expect(ctx.audible()).toBe(0);
    ctx.pass(0.2); expect(ctx.live.size).toBe(1); // only the crowd loop is left, at zero
    const n = ctx.started;
    for (let i = 0; i < 60; i++) { listener.frame(S, inTheFight(S), 1 / 30, false); ctx.pass(1 / 30); }
    listener.frame(S, inTheFight(S), 1 / 30, true);
    expect(ctx.started).toBe(n);
  });

  it('a restart and a replay stop what was sounding, and the replay sounds like the battle', async () => {
    const { ctx, listener } = await fighting();
    const next = viewOf(SIM.init({ seed: 4 }));
    listener.frame(next, inTheFight(next), 1 / 30, false);
    ctx.pass(0.2); expect(ctx.audible()).toBe(0); expect(ctx.live.size).toBe(1);

    const S = begin(3); while (S.t < 90) SIM.step(SIM.DT);
    const blows = (view: BattleStateView, step: () => boolean) => { const out: string[] = []; const l = new BattleListener({ play: (c, o) => { out.push(`${c} ${o.gain.toFixed(6)} ${o.pan.toFixed(6)}`); return true; }, bed: (c, g, p) => { out.push(`${c} ${g.toFixed(6)} ${p.toFixed(6)}`); }, silence: () => undefined }, 14); while (step()) l.frame(view, inTheFight(view), 1 / 30, true); return out; };
    const again = (): string[] => { const r = new Replayer(rec); return blows(r.S, () => r.step()); };
    const rec = recordBattle({ seed: 3 }), first = again();
    expect(first.length).toBeGreaterThan(100); expect(again()).toEqual(first);
  });

  it('knows when the battle is moving', () => {
    const s = (o: object) => ({ S: { started: true } as BattleStateView, speed: 1, replaying: false, atLiveEnd: true, ...o });
    expect(isLive(s({}))).toBe(true);
    expect(isLive(s({ replaying: true, atLiveEnd: false }))).toBe(true);
    expect(isLive(s({ speed: 0 }))).toBe(false);
    expect(isLive(s({ atLiveEnd: false }))).toBe(false); // a replay left early, catching up
    expect(isLive(s({ S: { started: false } }))).toBe(false);
  });
});

describe('the mix', () => {
  it('grows louder from the drone to the ground, with blows only near them', () => {
    const S = begin(3); while (S.t < 90) SIM.step(SIM.DT);
    const men = S.soldiers.filter(s => s.alive && s.state === 'fight'), at = men[0]!;
    const crowd = (r: number): number => {
      let g = 0; const out: SoundOut = { play: () => true, bed: (_c, v) => { g = v; }, silence: () => undefined };
      new BattleListener(out, 14).frame(S, earOf({ cam: { target: { x: at.x, z: at.z }, radius: r, alpha: -Math.PI / 2, beta: 1.12 } }), 1, true); return g;
    };
    const g = [520, 250, 115, 60, 30, 10].map(crowd);
    for (let i = 1; i < g.length; i++) expect(g[i]!).toBeGreaterThan(g[i - 1]!);
    expect(blowGain(115)).toBe(0); expect(blowGain(2)).toBeGreaterThan(0.7);
    for (let d = 0; d < 60; d++) { expect(blowGain(d + 1)).toBeLessThanOrEqual(blowGain(d)); expect(crowdShare(d + 1)).toBeLessThan(crowdShare(d)); }
    expect(crowdGain(400, 1)).toBeLessThan(1);
    console.info(`[sound] crowd loudness at 520, 250, 115, 60, 30, 10 m: ${g.map(v => v.toFixed(2)).join(', ')} with ${men.length} men fighting`);
  });

  it('hears a man on the right of the view on the right', () => {
    const ear = earOf({ cam: { target: { x: 0, z: 0 }, radius: 20, alpha: -Math.PI / 2, beta: 1.2 } }); // looking north
    expect(ear.z).toBeLessThan(0); expect(ear.fz).toBeCloseTo(1);
    let pan = 0; const out: SoundOut = { play: () => true, bed: (_c, _g, p) => { pan = p; }, silence: () => undefined };
    const man = { x: 15, z: 0, lunge: 0, alive: true, state: 'fight' };
    new BattleListener(out, 14).frame({ soldiers: [man] } as unknown as BattleStateView, ear, 1, true);
    expect(pan).toBeGreaterThan(0.3);
  });
});
