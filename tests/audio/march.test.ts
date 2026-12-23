// The march layer: feet, clanking and murmur from the moment troops move (Eric, Dec 22, 2026).
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/sim';
import { viewOf, type BattleStateView } from '../../src/render/sim-view';
import { BattleListener, CROWD, FEET, MURMUR, type Ear } from '../../src/audio/battle-listener';
import type { SoundOut } from '../../src/audio/engine';
import { DEFAULT_FX } from '../../src/audio/settings';

const levels = () => { const at: Record<string, number> = {}; const out: SoundOut = { play: () => true, bed: (c, g) => { at[c] = g; }, silence: () => { for (const k of Object.keys(at)) at[k] = 0; } }; return { at, out }; };
/** Heard loudness of a loop shipped at -20 LUFS, effects slider where it starts. */
const lufs = (g: number): number => -20 + 20 * Math.log10(g * DEFAULT_FX);
/** The opening camera, behind and above the player's line. */
const OPENING: Ear = { x: 0, y: 51, z: -198, fx: 0, fz: 1 };

type Man = { alive: boolean; state: string; x: number; z: number; vx: number; vz: number; lunge: number };
const army = (n: number, d: number, speed: number, state = 'form'): Man[] => Array.from({ length: n }, () => ({ alive: true, state, x: 0, z: d, vx: 0, vz: speed, lunge: 0 }));
const EAR: Ear = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
function run(b: BattleListener, men: Man[], seconds: number, S = { soldiers: men } as unknown as BattleStateView): void { for (let t = 0; t < seconds; t += 1 / 30) b.frame(S, EAR, 1 / 30, true); }

describe('march layer', () => {
  it('is silent while everyone stands, swells when they walk, and the murmur outlasts the feet when they halt', () => {
    const { at, out } = levels(), b = new BattleListener(out, 14), men = army(576, 115, 0), S = { soldiers: men } as unknown as BattleStateView;
    run(b, men, 3, S); expect(at[FEET]).toBe(0); expect(at[MURMUR]).toBe(0);
    for (const m of men) m.vz = 2.1;
    run(b, men, 1, S); expect(lufs(at[FEET]!)).toBeGreaterThan(-36);
    run(b, men, 5, S);
    expect(lufs(at[FEET]!)).toBeGreaterThan(-33); expect(lufs(at[FEET]!)).toBeLessThan(-30);
    expect(lufs(at[MURMUR]!)).toBeGreaterThan(-37); expect(lufs(at[MURMUR]!)).toBeLessThan(-34);
    for (const m of men) m.vz = 0;
    run(b, men, 5, S); expect(lufs(at[MURMUR]!)).toBeGreaterThan(lufs(Math.max(1e-6, at[FEET]!)) + 3);
    run(b, men, 25, S); expect(at[FEET]).toBe(0); expect(at[MURMUR]).toBe(0);
  });

  it('stays under the clash of the same army, and a few stragglers are not a march', () => {
    const march = levels(), clash = levels(), few = levels();
    run(new BattleListener(march.out, 14), army(400, 60, 2.1), 5); run(new BattleListener(clash.out, 14), army(400, 60, 0, 'fight'), 5);
    expect(lufs(clash.at[CROWD]!) - lufs(march.at[FEET]!)).toBeGreaterThan(4);
    run(new BattleListener(few.out, 14), [...army(570, 60, 0), ...army(6, 60, 2.1)], 5); expect(few.at[FEET]).toBe(0);
  });

  it('steps back when the lines meet, so the clash stands out', () => {
    const { at, out } = levels(), b = new BattleListener(out, 14), men = army(1000, 115, 2.1), S = { soldiers: men } as unknown as BattleStateView;
    run(b, men, 5, S); const before = lufs(at[FEET]!);
    for (const m of men.slice(0, 100)) { m.state = 'fight'; m.vz = 0; }
    run(b, men, 2, S);
    expect(before - lufs(at[FEET]!)).toBeGreaterThan(8); expect(lufs(at[CROWD]!) - lufs(at[FEET]!)).toBeGreaterThan(5);
  });

  it('gets louder, not quieter, at the moment the lines meet in a real battle', () => {
    const S = viewOf(SIM.init({ seed: 7 })), { at, out } = levels(), b = new BattleListener(out, 14);
    const power = () => 10 * Math.log10(((at[FEET] ?? 0) ** 2) + ((at[MURMUR] ?? 0) ** 2) + ((at[CROWD] ?? 0) ** 2) + 1e-9);
    SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
    let before = 0, met = -1; const after: number[] = [];
    while (S.t < 200 && after.length < 90) {
      SIM.step(SIM.DT); b.frame(S, OPENING, SIM.DT, true);
      const n = S.soldiers.filter(s => s.alive && s.state === 'fight').length;
      if (n === 0 && met < 0) before = power(); else if (n >= 40 || met >= 0) { if (met < 0) met = S.t; after.push(power()); }
    }
    console.info(`[sound] contact at ${met.toFixed(0)} s: ${before.toFixed(1)} dB before, ${Math.max(...after).toFixed(1)} dB within 3 s`);
    expect(Math.max(...after)).toBeGreaterThan(before + 2);
  });

  it('is heard in a real battle within three seconds of the start, long before the lines meet', () => {
    const S = viewOf(SIM.init({ seed: 7 })), { at, out } = levels(), b = new BattleListener(out, 14);
    SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
    let first = -1;
    for (let t = 0; t < 30 * 30; t++) { SIM.step(SIM.DT); b.frame(S, OPENING, SIM.DT, true); if (first < 0 && (at[FEET] ?? 0) > 0 && lufs(at[FEET]!) > -36) first = S.t; }
    expect(S.soldiers.some(s => s.state === 'fight')).toBe(false);
    console.info(`[sound] march heard after ${first.toFixed(1)} s; at 30 s feet ${lufs(at[FEET]!).toFixed(1)} LUFS, murmur ${lufs(at[MURMUR]!).toFixed(1)}`);
    expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(3);
  });
});
