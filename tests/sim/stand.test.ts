// A last stand (issue #301; Eric, Dec 23: "My men hold their ground"). In an army with `stand` no unit
// breaks before half of the men it brought are dead. After that the ordinary morale rules apply, and the
// survivors get away as they always did.
import { describe, expect, it } from 'vitest';
import type { ArmySpec, BattleConfig, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';

interface Inner extends Unit { capShock: number; order: { kind: string }; cx: number; cz: number; engaged: boolean }
const units = () => SIM.S.units as unknown as Inner[];
const side = (sd: 0 | 1) => units().filter(u => u.side === sd);
const sum = (us: Inner[], f: (u: Inner) => number) => us.reduce((k, u) => k + f(u), 0);
const army = (ts: string[], sd: 0 | 1, stand?: boolean): ArmySpec => ({ name: sd ? 'The garrison' : 'The invaders', captain: '', ...(stand !== undefined && { stand }),
  units: ts.map((t, i) => ({ t, n: `${t} ${i}`, x: (i - (ts.length - 1) / 2) * 46, z: sd ? 100 : -100 })) });
const begin = (cfg: BattleConfig, ai0 = true, ai1 = true) => { SIM.init(cfg); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start(); };
const run = (seconds: number, each?: () => void) => { while (!SIM.S.over && SIM.S.t < seconds) { SIM.step(); each?.(); } };

describe('a stand', () => {
  it.each([1, 2, 3])('one unit of 80 against 260 fights until half are dead, then the rest get away (seed %d)', seed => {
    begin({ seed, armies: [army(['heavy', 'heavy', 'skirm', 'archer'], 0), army(['al_palm'], 1, true)] });
    let atRout = -1;
    run(900, () => {
      const g = side(1)[0]!;
      if (g.killed * 2 < g.start) { expect(g.state).toBe('ready'); expect(g.fled).toBe(0); expect(g.mlabel).not.toBe('Wavering'); }
      if (atRout < 0 && g.state === 'routing') atRout = g.killed;
    });
    expect(SIM.S.over).toBe(true);
    expect(atRout).toBeGreaterThanOrEqual(40);
    expect(atRout).toBeLessThan(65);
    expect(sum(side(0), u => u.killed)).toBeGreaterThan(8);
    expect(side(1)[0]!.n + side(1)[0]!.fled).toBeGreaterThan(15); // they do not die to a man
  });

  it('counts the dead of the whole army, and its units do not all run at the moment half are dead', () => {
    begin({ seed: 4, armies: [army(['heavy', 'heavy', 'al_axe', 'al_palm'], 0), army(['heavy', 'heavy'], 1, true)] });
    let half = -1, first = -1;
    run(900, () => {
      const dead = sum(side(1), u => u.killed);
      if (dead < 80) for (const u of side(1)) expect(u.state === 'routing' || u.state === 'gone').toBe(false);
      else if (half < 0) half = SIM.S.t;
      if (first < 0 && side(1).some(u => u.state === 'routing')) first = SIM.S.t;
    });
    expect(half).toBeGreaterThan(0);
    expect(first - half).toBeGreaterThan(2);
    expect(first - half).toBeLessThan(45);
    expect(SIM.S.events.filter(e => e.kind === 'stand')).toHaveLength(1);
    expect(SIM.S.winner).toBe(0);
  });

  it('holds for a side the player leads too, whatever happens to its morale', () => {
    begin({ seed: 6, armies: [army(['heavy'], 0, true), army(['heavy', 'warband', 'warband'], 1)] }, false);
    run(300, () => { const u = side(0)[0]!; u.capShock = 60; if (u.killed * 2 < u.start) expect(u.state).toBe('ready'); });
    const u = side(0)[0]!;
    expect(u.killed * 2).toBeGreaterThanOrEqual(u.start);
  });

  it('without it the same garrison runs before the first blow, and its army is one like any other', () => {
    begin({ seed: 1, armies: [army(['heavy', 'heavy', 'skirm', 'archer'], 0), army(['al_palm'], 1)] });
    run(300);
    expect(sum(side(1), u => u.killed)).toBeLessThan(5);
    const hashes = [{}, { walls: [] }].map(extra => [undefined, false].map(stand => {
      begin({ seed: 9, armies: [army(['heavy', 'archer', 'rr_horse'], 0, stand), army(['warband', 'skirm', 'hc_riders'], 1, stand)], ...extra });
      run(150); return SIM.hash();
    })).flat();
    expect(new Set(hashes).size).toBe(1);
  });

  it('the computer stands its ground: it waits near where it started, and comes out only when the enemy does not come', () => {
    begin({ seed: 2, armies: [army(['heavy', 'heavy'], 0), army(['heavy', 'archer'], 1, true)] }, false);
    run(170);
    for (const u of side(1)) expect(Math.hypot(u.mx - (u.T.key === 'heavy' ? -23 : 23), u.mz - 100), u.name).toBeLessThan(65);
    // two armies that both make a stand still fight
    begin({ seed: 2, armies: [army(['heavy', 'heavy'], 0, true), army(['heavy'], 1, true)] });
    run(900);
    expect(SIM.S.over).toBe(true);
  });
});
