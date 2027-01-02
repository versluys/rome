// Sound only listens (CLAUDE.md, "Sound (Phase 6)"). These play whole battles with the engine attached.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIM } from '../../src/sim';
import { Replayer, recordBattle } from '../../src/render/replay';
import { viewOf, type BattleStateView } from '../../src/render/sim-view';
import { earOf, isLive, LIMITS } from '../../src/audio/battle';
import { BattleListener, blowGain, CROWD, crowdGain, crowdShare, NEAR, type Ear } from '../../src/audio/battle-listener';
import { LIMITER, SoundEngine, type SoundOut } from '../../src/audio/engine';
import { LOOPS, SORTS } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { FakeContext, readOnly, settle } from './fakes';

/** Every cue of the battle, one stand-in file each. */
const CUES = Object.fromEntries(Object.keys(SORTS).map(c => [c, [`${c}.mp3`]]));
const ORDERS = ['orderMove', 'orderAttack', 'setAI', 'start', 'init', 'step', 'captainRally'] as const;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => vi.restoreAllMocks());

async function rig(limits: { readonly cap: number; readonly blows: number }, seconds = 1.2) {
  const ctx = new FakeContext(seconds);
  const engine = new SoundEngine(CUES, new SoundSettings(null), limits.cap, LOOPS, { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: () => Promise.resolve(new ArrayBuffer(8)) });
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
        expect(ctx.most).toBeLessThanOrEqual(limits.cap); expect(engine.peak).toBeLessThanOrEqual(limits.cap);
        expect(ctx.most).toBeGreaterThan(limits.cap / 3); // it was a real test of the cap
        expect(ctx.started / (frames / 30)).toBeLessThanOrEqual(2 * limits.blows);
        expect(ms / frames).toBeLessThan(0.3);
      }
    });
  }
});

describe('pause, restart and replay', () => {
  /** A battle in the middle of the fight, sounding. */
  async function fighting(from = 75) {
    const S = begin(3), r = await rig(LIMITS.desktop);
    while (S.t < from) SIM.step(SIM.DT);
    play(S, 150, 1, (s, ear) => { r.listener.frame(s, ear, 1 / 30, true); r.ctx.pass(1 / 30); });
    expect(r.ctx.audible()).toBeGreaterThan(1);
    return { S, ...r };
  }

  it('a pause silences the battle, and going on does not start with a burst', async () => {
    const { S, ctx, listener } = await fighting(90); // at 75 s a volley of javelins is being thrown as the pause begins, and is rightly heard after it (#326)
    listener.frame(S, inTheFight(S), 1 / 30, false);
    expect(ctx.audible()).toBe(0);
    ctx.pass(0.2); expect([...ctx.live].every(s => s.loop)).toBe(true); // only the loops are left, at zero
    const n = ctx.started;
    for (let i = 0; i < 60; i++) { listener.frame(S, inTheFight(S), 1 / 30, false); ctx.pass(1 / 30); }
    listener.frame(S, inTheFight(S), 1 / 30, true);
    expect(ctx.started).toBe(n);
  });

  it('a restart and a replay stop what was sounding, and the replay sounds like the battle', async () => {
    const { ctx, listener } = await fighting();
    const next = viewOf(SIM.init({ seed: 4 }));
    listener.frame(next, inTheFight(next), 1 / 30, false);
    ctx.pass(0.2); expect(ctx.audible()).toBe(0); expect([...ctx.live].every(s => s.loop)).toBe(true);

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
  /** What reaches the speaker, LUFS, with the crowd file at -20 and the volume where it starts. */
  const lufs = (gain: number): number => -20 + 20 * Math.log10(gain * new SoundSettings(null).gain('fx'));
  const heard = (men: number, metres: number): number => lufs(crowdGain(men * crowdShare(metres)));

  it('the crowd is heard as loud as Eric needs it on a phone, from every distance', () => {
    // men, metres, target. Set after his first test: "it was silent until I zoomed in". The middle
    // distances sit up to 2.5 above target, because the opening camera is 205 m from the first contact.
    const table = [[40, 115, -27], [150, 115, -23], [400, 115, -20], [150, 200, -26], [150, 300, -29], [400, 520, -30]] as const;
    for (const [men, m, want] of table) expect(Math.abs(heard(men, m) - want), `${men} men at ${m} m: ${heard(men, m).toFixed(1)}, wanted ${want}`).toBeLessThanOrEqual(2.5);
    expect(heard(150, 20) - heard(150, 300)).toBeGreaterThanOrEqual(6);
    for (let d = 1; d < 600; d++) expect(heard(150, d + 1)).toBeLessThanOrEqual(heard(150, d));
    console.info(`[sound] heard, LUFS: ${[...table.map(([n, m]) => [n, m] as const), [150, 20] as const, [400, 20] as const].map(([n, m]) => `${n} men at ${m} m ${heard(n, m).toFixed(1)}`).join(', ')}`);
  });

  it('the first contact is heard from the opening camera in real battles', () => {
    const opening = earOf({ cam: { target: { x: 0, z: -95 }, radius: 115, alpha: -Math.PI / 2, beta: 1.12 } }); // HOME in src/render/camera/camera.ts
    for (const seed of [3, 7]) {
      const S = begin(seed), fighting = () => S.soldiers.filter(s => s.alive && s.state === 'fight').length;
      const level = (): number => { let g = 0; new BattleListener({ play: () => true, bed: (c, v) => { if (c === CROWD) g = v; }, silence: () => undefined }, 14).frame(S, opening, 1, true); return lufs(g); };
      const at = [40, 150].map(n => { while (fighting() < n) SIM.step(SIM.DT); return level(); });
      expect(at[0]!).toBeGreaterThanOrEqual(-28.5); expect(at[1]!).toBeGreaterThanOrEqual(-24.5);
      console.info(`[sound] opening camera, seed ${seed}: 40 men ${at[0]!.toFixed(1)}, 150 men ${at[1]!.toFixed(1)} LUFS`);
    }
  });

  it('the crowd alone never works the limiter, even with 400 men close by', () => {
    const peak = -11.5; // of the shipped loop, dB
    expect(peak + 20 * Math.log10(crowdGain(400)) - LIMITER.lift).toBeLessThan(LIMITER.threshold - LIMITER.knee / 2);
  });

  it('blows are heard only near them, louder the nearer', () => {
    expect(blowGain(115)).toBe(0); expect(blowGain(2)).toBeGreaterThan(1);
    for (let d = 0; d < 60; d++) expect(blowGain(d + 1)).toBeLessThanOrEqual(blowGain(d));
  });

  it('hears a man on the right of the view on the right', () => {
    const ear = earOf({ cam: { target: { x: 0, z: 0 }, radius: 20, alpha: -Math.PI / 2, beta: 1.2 } }); // looking north
    expect(ear.z).toBeLessThan(0); expect(ear.fz).toBeCloseTo(1);
    let pan = 0; const out: SoundOut = { play: () => true, bed: (c, _g, p) => { if (c === CROWD) pan = p; }, silence: () => undefined };
    const man = { x: 15, z: 0, lunge: 0, alive: true, state: 'fight' };
    new BattleListener(out, 14).frame({ soldiers: [man] } as unknown as BattleStateView, ear, 1, true);
    expect(pan).toBeGreaterThan(0.3);
  });
});
