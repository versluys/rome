// Mounted combat rules (issue #12): melee reach counts to the edge of the target's body, so foot
// soldiers can strike riders. The general's guard (Legate's Horse, rr_legate, since #77) must lose a
// frontal fight with formed heavy infantry, still win when it charges the rear of an engaged unit,
// and still beat archers.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { FOOT_RAD, meleeReach } from '../../src/sim/battle';

const T = SIM.TYPES;

describe('melee reach', () => {
  it('is unchanged between two foot soldiers', () => {
    expect(meleeReach(T.heavy!.reach, T.heavy!.rad)).toBe(T.heavy!.reach);
    expect(meleeReach(T.warband!.reach, T.archer!.rad)).toBe(T.warband!.reach);
  });

  it('lets a foot soldier reach a rider that body separation holds away from him', () => {
    const horse = T.rr_legate!.rad;
    const closest = T.heavy!.rad + horse; // separate() pushes bodies apart to this distance
    expect(T.heavy!.reach).toBeLessThan(closest); // the old rule: infantry could never strike
    expect(meleeReach(T.heavy!.reach, horse)).toBeGreaterThan(closest);
  });

  it('lets two riders reach each other (needed for line cavalry, #18)', () => {
    const horse = T.rr_legate!.rad;
    expect(meleeReach(T.rr_legate!.reach, horse)).toBeGreaterThan(2 * horse);
  });

  it('never shrinks for a body smaller than a foot soldier', () => {
    expect(meleeReach(1.15, FOOT_RAD / 2)).toBe(1.15);
  });
});

// ---------- scripted fights, AI off, orders given directly ----------
const unitsOf = (side: 0 | 1) => SIM.S.units.filter((u) => u.side === side);
const byName = (n: string) => SIM.S.units.find((u) => u.name === n) as Unit;
const isEngaged = (u: Unit) => !!(u as unknown as { engaged: boolean }).engaged;

function setup(seed: number, a: readonly ArmySlot[], b: readonly ArmySlot[]) {
  SIM.init({ seed, matchup: true, armies: [{ name: 'a', captain: '', units: a }, { name: 'b', captain: '', units: b }] });
  SIM.setAI(0, false);
  SIM.setAI(1, false);
  SIM.start();
}
function runUntilOver(maxSeconds: number, each?: (t: number) => void) {
  while (!SIM.S.over && SIM.S.t < maxSeconds) { SIM.step(SIM.DT); each?.(SIM.S.t); }
}

const SEEDS = [1, 2, 3, 4, 5];
const MORE_SEEDS = Array.from({ length: 15 }, (_, i) => i + 1);

describe("Legate's Horse (general's guard) against formed heavy infantry", () => {
  it('loses a frontal charge, and the infantry kill riders doing it', () => {
    let guardWins = 0, ridersKilled = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 'rr_legate', n: 'G', x: 0, z: -40 }], [{ t: 'heavy', n: 'B', x: 0, z: 20 }]);
      SIM.orderAttack([byName('G')], byName('B'));
      runUntilOver(240);
      if (SIM.S.winner === 0) guardWins++;
      ridersKilled += byName('G').killed;
    }
    expect(guardWins, 'guard wins out of 5 frontal charges').toBeLessThanOrEqual(1);
    expect(ridersKilled / SEEDS.length, 'average riders killed per fight').toBeGreaterThan(6);
  });

  it('wins when it charges the rear of a unit already locked in melee', () => {
    // 15 seeds: on 5 the time saved is mostly noise (main itself saved 14% over 30 seeds, not 20%) (#70)
    let guardSideWins = 0, aloneWins = 0, tWith = 0, tAlone = 0;
    for (const seed of MORE_SEEDS) {
      // Two equal heavy units fight; on one run the guard rides round and hits B in the back.
      for (const withGuard of [true, false]) {
        const a: ArmySlot[] = [{ t: 'heavy', n: 'A', x: 0, z: -20 }];
        if (withGuard) a.push({ t: 'rr_legate', n: 'G', x: -120, z: -40 });
        setup(seed, a, [{ t: 'heavy', n: 'B', x: 0, z: 20 }]);
        SIM.orderAttack([byName('A')], byName('B'));
        SIM.orderAttack([byName('B')], byName('A'));
        let phase = 0;
        runUntilOver(300, (t) => {
          if (!withGuard) return;
          if (phase === 0) { SIM.orderMove([byName('G')], -60, 70, true); phase = 1; }
          else if (phase === 1 && t > 24) { SIM.orderAttack([byName('G')], byName('B')); phase = 2; }
        });
        if (withGuard) { if (SIM.S.winner === 0) guardSideWins++; tWith += SIM.S.t; }
        else { if (SIM.S.winner === 0) aloneWins++; tAlone += SIM.S.t; }
      }
    }
    console.log(`rear charge: ${guardSideWins} of 15 won, ${(tWith / 15).toFixed(0)} s; alone ${aloneWins} won, ${(tAlone / 15).toFixed(0)} s`);
    expect(guardSideWins, 'side with the guard wins, of 15').toBeGreaterThanOrEqual(12);
    expect(guardSideWins).toBeGreaterThanOrEqual(aloneWins);
    expect(tWith, 'a rear charge should end the fight sooner').toBeLessThan(tAlone * 0.8);
  });
});

describe("Legate's Horse (general's guard) against missile troops", () => {
  it('still beats archers', () => {
    let wins = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 'rr_legate', n: 'G', x: 0, z: -40 }], [{ t: 'archer', n: 'B', x: 0, z: 20 }]);
      SIM.setAI(1, true);
      SIM.orderAttack([byName('G')], byName('B'));
      runUntilOver(240);
      if (SIM.S.winner === 0) wins++;
      expect(unitsOf(0).length).toBe(1);
    }
    expect(wins, 'guard wins out of 5 against archers').toBeGreaterThanOrEqual(4);
  });
});

describe('Captain AI under missile fire', () => {
  it('charges unguarded archers that are shooting it instead of standing still', () => {
    let wins = 0, chargedEarly = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 'rr_legate', n: 'G', x: 0, z: -60 }], [{ t: 'archer', n: 'B', x: 0, z: 60 }]);
      SIM.setAI(0, true);
      SIM.setAI(1, true);
      let attackAt = -1;
      runUntilOver(300, (t) => {
        const o = (byName('G') as unknown as { order: { kind: string } }).order;
        if (attackAt < 0 && o.kind === 'attack') attackAt = t;
      });
      if (SIM.S.winner === 0) wins++;
      // The army-wide engage timer alone would hold the guard back until about 75 s.
      if (attackAt >= 0 && attackAt < 30) chargedEarly++;
    }
    expect(chargedEarly, 'guard charges within 30 s, out of 5').toBe(SEEDS.length);
    expect(wins, 'guard wins out of 5').toBeGreaterThanOrEqual(4);
  });
});

describe('Captain AI keeps the general alive to command', () => {
  type Inner = { order: { kind: string; target?: Unit }; engaged: boolean; a: number };
  const inner = (u: Unit) => u as unknown as Inner;

  it('falls back behind its own infantry when enemy foot catch it, so the chasers meet our line', () => {
    let sheltered = 0;
    for (const seed of SEEDS) {
      // The guard's own infantry is far off; enemy heavy infantry marches onto the guard.
      setup(seed, [{ t: 'rr_legate', n: 'G', x: 0, z: -40 }, { t: 'heavy', n: 'A', x: 200, z: -200 }],
        [{ t: 'heavy', n: 'B', x: 0, z: 0 }]);
      SIM.setAI(0, true);
      SIM.orderAttack([byName('B')], byName('G'));
      let ridersLostWhenLineMet = -1;
      runUntilOver(120, () => {
        if (ridersLostWhenLineMet < 0 && inner(byName('A')).engaged) ridersLostWhenLineMet = byName('G').killed;
      });
      // B ended up fighting A, and the guard had lost at most 2 riders by then.
      if (ridersLostWhenLineMet >= 0 && ridersLostWhenLineMet <= 2 && !(SIM.S.capDead as boolean[])[0]) sheltered++;
    }
    expect(sheltered, 'guards that reached their own line in good order, out of 5').toBeGreaterThanOrEqual(4);
  });

  it('comes in on the side or rear of an enemy unit already in melee', () => {
    let fromBehind = 0, attacks = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -40 }, { t: 'rr_legate', n: 'G', x: 0, z: -90 }],
        [{ t: 'heavy', n: 'B', x: 0, z: 40 }]);
      SIM.setAI(0, true);
      SIM.setAI(1, true);
      let done = false;
      runUntilOver(200, () => {
        const g = inner(byName('G')), b = byName('B');
        if (done || g.order.kind !== 'attack' || g.order.target !== b) return;
        done = true; attacks++;
        // Where is the guard relative to B's facing when it launches the charge?
        const ba = inner(b).a, dx = byName('G').mx - b.mx, dz = byName('G').mz - b.mz;
        const dot = (dx * Math.sin(ba) + dz * Math.cos(ba)) / Math.hypot(dx, dz);
        if (dot < 0.2) fromBehind++;
      });
    }
    expect(attacks, 'guard charges B, out of 5').toBeGreaterThanOrEqual(4);
    expect(fromBehind, 'charges launched from B\'s side or rear').toBe(attacks);
  });
});

describe('determinism with the new reach rule', () => {
  it('replays a guard charge exactly', () => {
    setup(9, [{ t: 'rr_legate', n: 'G', x: 0, z: -40 }], [{ t: 'heavy', n: 'B', x: 0, z: 20 }]);
    SIM.orderAttack([byName('G')], byName('B'));
    for (let i = 0; i < 1500; i++) SIM.step(SIM.DT);
    const h = SIM.hash(), log = SIM.S.orderLog.slice();
    expect(isEngaged(byName('G')) || SIM.S.over || byName('G').killed > 0).toBe(true);
    const cfg = { seed: 9, matchup: true, armies: [
      { name: 'a', captain: '', units: [{ t: 'rr_legate', n: 'G', x: 0, z: -40 }] },
      { name: 'b', captain: '', units: [{ t: 'heavy', n: 'B', x: 0, z: 20 }] }] as [ArmySpec, ArmySpec] };
    SIM.replay(cfg, log, 1500);
    expect(SIM.hash()).toBe(h);
  });
});
