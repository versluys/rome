// A tight pass (issue #319): good foot that fills a gap between two steep slopes can hold a bigger army. It is not a
// bonus for the place. Their flanks are covered, nobody shoves them out of it, and those who press in get in each other's way.
import { describe, expect, it } from 'vitest';
import type { ArmySpec, Ground, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';

interface Inner extends Unit { engaged: boolean; pent: boolean; crowd: number; flank: number; files: number; curFiles: number; cz: number; by: unknown; order: { kind: string; target?: Unit } }
const units = (side?: number) => (SIM.S.units as unknown as Inner[]).filter(u => side === undefined || u.side === side);
const make = (h: (x: number, z: number) => number): Ground => {
  const n = 129, height: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height.push(Math.round(h(i * 5 - 320, 320 - j * 5) * 100));
  return { n, cell: 5, height };
};
/** A ridge across the field, too steep to cross, with its crest at z = 40, a level gap `gap` metres wide at x = 0 and, if asked, a second one at x = 220. */
const ridge = (gap: number, second = 0) => make((x, z) => Math.min(30 * Math.max(0, 1 - Math.abs(z - 40) / 60),
  ...[[0, gap], ...(second ? [[220, second]] : [])].map(([at, w]) => 40 * Math.max(0, Math.min(1, (Math.abs(x - at!) - w! / 2) / 40)))));
const army = (ts: string[], z: number, stand = false): ArmySpec => ({ name: 'army', captain: '', stand, units: ts.map((t, i) => ({ t, n: `${t} ${i}`, x: (i - (ts.length - 1) / 2) * 40, z })) });
const foot = (n: number, t = 'heavy') => Array.from({ length: n }, () => t);
const killed = (side: number) => units(side).reduce((n, u) => n + u.killed, 0);
const run = (seconds: number, each?: () => boolean | void) => { while (!SIM.S.over && SIM.S.t < seconds) { SIM.step(); if (each?.()) return true; } return false; };
/** `att` against a standing army `def` at a gap. The player gives one order to the men who hold it, or the computer leads them. */
function hold(seed: number, ground: Ground, att: string[], def: string[], player: boolean) {
  SIM.init({ seed, ground, armies: [army(att, -140), army(def, 90, true)] }); SIM.setAI(0, true); SIM.setAI(1, !player); SIM.start();
  if (player) units(1).forEach((u, i) => SIM.orderMove([u], 0, 45 + i * 14, true));
}

describe('a unit that holds a pass (#319)', () => {
  it('fills the gap from side to side, keeps the width the player gives it, and forms up again when it leaves', () => {
    hold(1, ridge(26), foot(1), foot(1), true); SIM.setAI(0, false); run(40);
    const u = units(1)[0]!; expect(u.pent).toBe(true); expect(u.files).toBeGreaterThan(20); expect(Math.ceil(u.n / u.files)).toBeGreaterThanOrEqual(3);
    SIM.setWidth([u], -8); const n = u.files; run(50); expect(u.files).toBe(n);
    SIM.orderMove([u], 0, 200, false); run(150); expect(u.pent).toBe(false); expect(u.mz).toBeGreaterThan(190);
  });
  it('is not shoved back, its flanks are safe, and the men who press in crowd each other', () => {
    hold(1, ridge(23), foot(4), foot(2), true);
    expect(run(200, () => units(1)[0]!.engaged)).toBe(true); const u = units(1)[0]!, z = u.cz, t = SIM.S.t; let flank = 0;
    run(t + 60, () => { flank = Math.max(flank, u.flank); });
    expect(u.pent).toBe(true); expect(Math.abs(u.cz - z)).toBeLessThan(3); // it was pushed back 20 m a minute
    expect(flank).toBeLessThan(5); // 40 and more, as if it had been surrounded
    expect(u.crowd).toBeLessThan(0.2); expect(Math.max(...units(0).filter(o => o.engaged).map(o => o.crowd))).toBeGreaterThan(0.5);
  });
  it('does not fear numbers that cannot get at it, but an enemy behind it', () => {
    hold(1, ridge(23), foot(6), foot(1), true); SIM.setAI(0, false); run(30);
    const u = units(1)[0]!; expect(u.pent).toBe(true); expect(u.morale).toBeGreaterThan(12); // on open ground the odds and being the last unit cost it 10
    SIM.init({ seed: 1, ground: ridge(23), armies: [{ ...army(foot(1), -140), units: [{ t: 'heavy', n: 'behind', x: 0, z: 95 }, { t: 'heavy', n: 'front', x: 0, z: -140 }] }, { ...army(foot(1), 45, true) }] });
    SIM.setAI(1, false); SIM.start(); run(3); expect(units(1)[0]!.pent).toBe(false);
  });
});

describe('few against many in a pass (#319)', () => {
  const toll = (gap: number, player: boolean, def = foot(2)) => {
    let ratio = 0, wins = 0;
    for (const seed of [1, 2, 3]) { hold(seed, ridge(gap), foot(4), def, player); run(1500); expect(SIM.S.over).toBe(true); ratio += killed(0) / killed(1) / 3; if (SIM.S.winner === 1) wins++; }
    return { ratio, wins };
  };
  it.each([[true], [false]])('good foot makes two to one pay in a gap as wide as one unit, and not in a wide one (player: %s)', player => {
    const tight = toll(23, player), wide = toll(60, player);
    console.log(`160 hold against 320, player ${player}: attackers killed for each defender ${tight.ratio.toFixed(2)} at 23 m (wins ${tight.wins} of 3), ${wide.ratio.toFixed(2)} at 60 m (wins ${wide.wins})`);
    expect(tight.ratio).toBeGreaterThan(1.3); // it was under 1
    expect(wide.wins).toBe(0);
  }, 240_000);
  it('three against two never stand and look at each other: men fall all the time, and it is over in 12 minutes (#229)', () => {
    for (const seed of [1, 2]) {
      hold(seed, ridge(20), foot(3), foot(2), false);
      const dead: number[] = []; let slow = 1e9;
      run(1500, () => { if (SIM.S.tick % 30) return; dead.push(killed(0) + killed(1)); if (SIM.S.t > 210) slow = Math.min(slow, dead.at(-1)! - dead.at(-91)!); });
      expect(SIM.S.over).toBe(true); expect(SIM.S.t).toBeLessThan(720); // 16 minutes before
      expect(slow).toBeGreaterThan(15); // the fewest who fell in 90 s: 5 and 6 before
      expect(killed(0) / killed(1)).toBeGreaterThan(1.45); // what it cost them before
    }
  }, 120_000);
  it('the player\'s men hold on where he put them, whoever weakens in front of them (#229)', () => {
    hold(1, ridge(20), foot(3), foot(2), true); let off = 0;
    run(600, () => { for (const u of units(1)) if (u.state === 'ready' && SIM.S.t > 60) off = Math.max(off, Math.abs(u.cz - 45 - (u.id - 3) * 14)); });
    expect(units(1).every(u => u.state !== 'ready' || u.order.kind === 'hold')).toBe(true); expect(off).toBeLessThan(20);
  }, 60_000);
  it('the computer goes round by another way when there is one, and takes them from behind', () => {
    hold(1, ridge(23, 40), foot(4), foot(2), false);
    let round = 0; run(1000, () => { round = Math.max(round, units(0).filter(u => u.by).length); });
    expect(round).toBe(2); expect(SIM.S.winner).toBe(0);
  }, 120_000);
});
