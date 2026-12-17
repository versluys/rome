// Line cavalry (issue #18): the 'cav' class charges with its weight, hits much harder in the flank
// and rear than the front, is blunted by braced fronts, bogs down in a static melee, and has its
// own battle AI that seeks flanks and rears, pulls out to re-charge and runs down routers.
// src/data/ gets the real cavalry only after Eric's roster PR (#31), so these tests add test types.
import { afterAll, describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, Unit, UnitType } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { CAV_BOG_GRACE, cavBogPenalty, mountedChargeFactor } from '../../src/sim/battle';

// Test types, modelled on the approved roster (docs/units/roster.md): Citizen Horse, Cornel Lances,
// Ward Shields. The numbers are for the tests only; the Unit Designer owns the real ones.
const TEST_TYPES: Record<string, UnitType> = {
  t_horse: { key: 't_horse', label: 'Test Horse', cls: 'cav', mounted: true, men: 40, files: 10, sp: 2.4, rk: 3.2,
    walk: 3.0, run: 8.0, atk: 9, dsk: 5, arm: 4, shd: 3, chg: 10, mor: 11, val: 2.2, rad: 0.95, reach: 1.9 },
  t_lance: { key: 't_lance', label: 'Test Lances', cls: 'cav', mounted: true, men: 40, files: 10, sp: 2.4, rk: 3.2,
    walk: 3.0, run: 8.5, atk: 11, dsk: 5, arm: 5, shd: 0, chg: 15, mor: 13, val: 2.4, rad: 0.95, reach: 1.9, weight: 'heavy' },
  t_spear: { key: 't_spear', label: 'Test Spears', cls: 'inf', men: 96, files: 24, sp: 1.1, rk: 1.3,
    walk: 2.0, run: 4.0, atk: 8, dsk: 5, arm: 6, shd: 5, chg: 3, mor: 12, val: 1.2, rad: 0.4, reach: 1.15, special: 'phalanx' },
};
const TYPES = SIM.TYPES as Record<string, UnitType>;
Object.assign(TYPES, TEST_TYPES);
afterAll(() => { for (const k of Object.keys(TEST_TYPES)) delete TYPES[k]; });

interface Inner { name: string; a: number; mx: number; mz: number; n: number; killed: number; fled: number; kills: number;
  engaged: boolean; charged: boolean; meleeT: number; state: string; mlabel: string; rallyBonus: number;
  order: { kind: string; target?: Unit; auto?: boolean }; T: UnitType }
const inner = (u: Unit) => u as unknown as Inner;
const byName = (n: string) => SIM.S.units.find((u) => u.name === n) as Unit;
const I = (n: string) => inner(byName(n));

function setup(seed: number, a: readonly ArmySlot[], b: readonly ArmySlot[]) {
  SIM.init({ seed, matchup: true, armies: [{ name: 'a', captain: '', units: a }, { name: 'b', captain: '', units: b }] });
  SIM.setAI(0, false);
  SIM.setAI(1, false);
  SIM.start();
}
function run(seconds: number, each?: (t: number) => void) {
  const end = SIM.S.t + seconds;
  while (!SIM.S.over && SIM.S.t < end) { SIM.step(SIM.DT); each?.(SIM.S.t); }
}
const SEEDS = [1, 2, 3, 4, 5, 6];
const sum = (v: number[]) => v.reduce((x, y) => x + y, 0);
/** Where (x, z) lies seen from unit u's facing: 1 straight ahead, -1 straight behind. */
function facingDot(u: Inner, x: number, z: number) {
  const dx = x - u.mx, dz = z - u.mz, d = Math.hypot(dx, dz) || 1;
  return (dx * Math.sin(u.a) + dz * Math.cos(u.a)) / d;
}

describe('charge rules', () => {
  it('a mounted charge lands harder in the flank and hardest in the rear', () => {
    const [front] = mountedChargeFactor(0.9, 'normal', false, false, false, undefined, undefined);
    const [flank] = mountedChargeFactor(0, 'normal', false, false, false, undefined, undefined);
    const [rear] = mountedChargeFactor(-0.9, 'normal', false, false, false, undefined, undefined);
    expect(flank).toBeGreaterThan(front);
    expect(rear).toBeGreaterThan(flank);
  });
  it('braced fronts blunt it, a phalanx front stops it, and the front strikes back', () => {
    const f = (form: string, guard: boolean) => mountedChargeFactor(0.9, form, guard, false, false, undefined, undefined);
    expect(f('phalanx', false)).toEqual([0, 0, 1, 3]);
    expect(f('wall', false)[0]).toBeLessThan(1);
    expect(f('normal', true)[0]).toBeLessThan(1);
    expect(f('normal', true)[3]).toBeGreaterThan(0);
    expect(f('normal', false)).toEqual([1, 1, 1, 0]);
    // missile troops and loose order are ridden over even from the front
    expect(mountedChargeFactor(0.9, 'normal', false, true, false, undefined, undefined)[2]).toBeGreaterThan(1);
    // a phalanx taken in the flank or rear has no spear points there
    expect(mountedChargeFactor(-0.9, 'phalanx', false, false, false, undefined, undefined)[0]).toBe(1.5);
  });
  it('heavy cavalry beats light head-on in the charge, rider against rider', () => {
    const [hl] = mountedChargeFactor(0.9, 'normal', false, false, true, 'heavy', undefined);
    const [lh] = mountedChargeFactor(0.9, 'normal', false, false, true, undefined, 'heavy');
    const [ll] = mountedChargeFactor(0.9, 'normal', false, false, true, undefined, undefined);
    expect(hl).toBeGreaterThan(ll);
    expect(lh).toBeLessThan(ll);
  });
  it('cavalry loses its edge in a static melee after the charge window', () => {
    expect(cavBogPenalty(0)).toEqual([0, 0]);
    expect(cavBogPenalty(CAV_BOG_GRACE)).toEqual([0, 0]);
    expect(cavBogPenalty(CAV_BOG_GRACE + 5)[0]).toBeGreaterThan(0);
    expect(cavBogPenalty(60)).toEqual([4, 3]);
  });
});

describe('scripted charges', () => {
  /** Kills by the cavalry in the first 5 s after it reaches its target. */
  function chargeKills(seed: number, how: 'front' | 'rear' | 'phalanx'): { kills: number; lost: number } {
    const b: ArmySlot[] = [{ t: how === 'phalanx' ? 't_spear' : 'heavy', n: 'B', x: 0, z: 20 }];
    const a: ArmySlot[] = [{ t: 't_horse', n: 'C', x: 0, z: how === 'rear' ? 130 : -90 }];
    if (how === 'rear') { a.push({ t: 'heavy', n: 'A', x: 0, z: -20 }); }
    setup(seed, a, b);
    if (how === 'phalanx') SIM.setSpecial([byName('B')], true);
    if (how === 'rear') { SIM.orderAttack([byName('A')], byName('B')); SIM.orderAttack([byName('B')], byName('A')); run(15); }
    // B faces south (towards side 0) in every case; in the rear case C starts north of it.
    SIM.orderAttack([byName('C')], byName('B'));
    let t0 = -1, k0 = 0, l0 = 0, kills = 0, lost = 0;
    run(60, (t) => {
      const c = I('C');
      if (t0 < 0 && c.engaged) { t0 = t; k0 = c.kills; l0 = c.killed; }
      if (t0 >= 0 && t - t0 <= 5) { kills = c.kills - k0; lost = c.killed - l0; }
    });
    return { kills, lost };
  }

  it('a rear charge kills far more than a frontal one, and a phalanx front stops it', () => {
    const front = SEEDS.map((s) => chargeKills(s, 'front'));
    const rear = SEEDS.map((s) => chargeKills(s, 'rear'));
    const phal = SEEDS.map((s) => chargeKills(s, 'phalanx'));
    const k = (v: { kills: number }[]) => sum(v.map((x) => x.kills)) / v.length;
    const l = (v: { lost: number }[]) => sum(v.map((x) => x.lost)) / v.length;
    console.log(`charge, first 5 s: front kills ${k(front)} lost ${l(front)}; rear kills ${k(rear)} lost ${l(rear)}; phalanx kills ${k(phal)} lost ${l(phal)}`);
    expect(k(rear), 'kills in the first 5 s, rear against front').toBeGreaterThan(k(front) * 1.8);
    expect(k(phal), 'a phalanx front takes fewer losses than plain heavy infantry').toBeLessThan(k(front));
    expect(l(phal), 'riders lost charging a phalanx against plain heavy infantry').toBeGreaterThan(l(front));
  });

  it('cavalry left standing in a melee does worse than the same cavalry kept fresh', () => {
    // Same fight twice: cavalry ordered into the side of a locked unit and left there. In the
    // control run its melee clock is held at zero, so it never bogs down. Both units' morale is held
    // up so the test measures the fight itself, not who breaks first (#123: with the slower melee
    // and the wavering stage, who breaks first within the window decided this test by chance).
    // Counted from the moment the bogged riders reach the full penalty, for 30 s.
    const res = { bog: { kills: 0, lost: 0 }, fresh: { kills: 0, lost: 0 } };
    const from = CAV_BOG_GRACE + 10;
    for (const seed of SEEDS) {
      for (const mode of ['bog', 'fresh'] as const) {
        setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -20 }, { t: 't_horse', n: 'C', x: 90, z: 0 }], [{ t: 'heavy', n: 'B', x: 0, z: 20 }]);
        SIM.orderAttack([byName('A')], byName('B')); SIM.orderAttack([byName('B')], byName('A'));
        run(12);
        SIM.orderAttack([byName('C')], byName('B'));
        let t0 = -1, k0 = 0, l0 = 0;
        run(90, (t) => {
          const c = I('C');
          if (mode === 'fresh') c.meleeT = 0;
          c.rallyBonus = 50; I('B').rallyBonus = 50;
          if (t0 < 0 && c.engaged) t0 = t;
          if (t0 >= 0 && Math.abs(t - t0 - from) < SIM.DT / 2) { k0 = c.kills; l0 = c.killed; }
          if (t0 >= 0 && Math.abs(t - t0 - from - 30) < SIM.DT / 2) { res[mode].kills += c.kills - k0; res[mode].lost += c.killed - l0; }
        });
      }
    }
    console.log(`30 s of static melee after ${from} s: bogged kills ${res.bog.kills} lost ${res.bog.lost}; fresh kills ${res.fresh.kills} lost ${res.fresh.lost}`);
    expect(res.bog.kills - res.bog.lost).toBeLessThan(res.fresh.kills - res.fresh.lost);
  });

  it('heavy cavalry wins a head-on charge against light cavalry most of the time', () => {
    let heavyWins = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 't_lance', n: 'H', x: 0, z: -60 }], [{ t: 't_horse', n: 'L', x: 0, z: 60 }]);
      SIM.orderAttack([byName('H')], byName('L'));
      SIM.orderAttack([byName('L')], byName('H'));
      run(240);
      if (SIM.S.winner === 0) heavyWins++;
    }
    expect(heavyWins, 'heavy wins out of 6').toBeGreaterThanOrEqual(5);
  });
});

describe('cavalry battle AI', () => {
  it('never charges the front of formed infantry that is not engaged, and comes in on the side or rear of a locked unit', () => {
    let charges = 0, flankCharges = 0, frontalIntoFresh = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -40 }, { t: 't_horse', n: 'C', x: 60, z: -60 }],
        [{ t: 'heavy', n: 'B', x: 0, z: 40 }, { t: 'heavy', n: 'B2', x: 60, z: 40 }]);
      SIM.setAI(0, true);
      SIM.setAI(1, true);
      let last: Unit | undefined;
      run(240, () => {
        const c = I('C'), tg = c.order.kind === 'attack' ? c.order.target : undefined;
        if (tg && tg !== last && tg.T.cls === 'inf' && tg.state === 'ready') {
          const ti = inner(tg), dot = facingDot(ti, c.mx, c.mz);
          charges++;
          if (ti.engaged && dot < 0.2) flankCharges++;
          if (!ti.engaged && dot > 0.3 && ti.mlabel !== 'Wavering') frontalIntoFresh++;
        }
        last = tg;
      });
    }
    console.log(`AI charges at infantry: ${charges}, into a locked unit's side or rear ${flankCharges}, frontal into fresh foot ${frontalIntoFresh}`);
    expect(charges).toBeGreaterThanOrEqual(SEEDS.length);
    expect(frontalIntoFresh).toBe(0);
    expect(flankCharges / charges).toBeGreaterThanOrEqual(0.8);
  });

  it('pulls out of a static melee with formed infantry and charges again, unless its charge broke the unit', () => {
    // Since the charge surge (#87) a charge into the side of a locked unit often breaks it outright,
    // so there is nothing to pull out of. Every battle must show one or the other.
    let cycled = 0, brokeByCharge = 0, sideWins = 0, aloneWins = 0;
    for (const seed of SEEDS) {
      for (const withCav of [true, false]) {
        const a: ArmySlot[] = [{ t: 'heavy', n: 'A', x: 0, z: -30 }];
        if (withCav) a.push({ t: 't_horse', n: 'C', x: -80, z: -60 });
        setup(seed, a, [{ t: 'heavy', n: 'B', x: 0, z: 30 }]);
        SIM.setAI(0, true);
        SIM.setAI(1, true);
        let chargesLanded = 0, pullOuts = 0, wasCharged = false, wasEngaged = false, routedFirst = false;
        run(300, () => {
          if (!withCav) return;
          const c = I('C');
          if (c.charged && !wasCharged && c.order.kind === 'attack') chargesLanded++;
          if (wasEngaged && c.order.kind === 'move' && c.order.auto) { pullOuts++; wasEngaged = false; }
          else wasEngaged = c.engaged;
          wasCharged = c.charged;
          if (I('B').state === 'routing' && chargesLanded === 1 && pullOuts === 0) routedFirst = true;
        });
        if (withCav) {
          if (SIM.S.winner === 0) sideWins++;
          if (chargesLanded >= 2 && pullOuts >= 1) cycled++; else if (routedFirst) brokeByCharge++;
        } else if (SIM.S.winner === 0) aloneWins++;
      }
    }
    // How many battles show the cycle depends on how often the first charge breaks the unit, which
    // #123 moved (flank pressure, the wavering stage); in one tuning it broke the unit every time. So
    // the cycle is also checked on its own: the same battles with B's morale held up, so no charge
    // can break it and the riders must pull out and come again.
    let steadfastCycles = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -30 }, { t: 't_horse', n: 'C', x: -80, z: -60 }], [{ t: 'heavy', n: 'B', x: 0, z: 30 }]);
      SIM.setAI(0, true);
      SIM.setAI(1, true);
      let chargesLanded = 0, pullOuts = 0, wasCharged = false, wasEngaged = false;
      run(150, () => {
        I('B').rallyBonus = 50;
        const c = I('C');
        if (c.charged && !wasCharged && c.order.kind === 'attack') chargesLanded++;
        if (wasEngaged && c.order.kind === 'move' && c.order.auto) { pullOuts++; wasEngaged = false; }
        else wasEngaged = c.engaged;
        wasCharged = c.charged;
      });
      if (chargesLanded >= 2 && pullOuts >= 1) steadfastCycles++;
    }
    console.log(`charge cycles: ${cycled}/${SEEDS.length}, broken by the first charge ${brokeByCharge}; wins with cavalry ${sideWins}, without ${aloneWins}; `
      + `cycles against a unit that cannot break ${steadfastCycles}/${SEEDS.length}`);
    expect(cycled + brokeByCharge, 'battles where the cavalry charged, pulled out and charged again, or broke the unit with one charge').toBe(SEEDS.length);
    expect(cycled + steadfastCycles, 'battles that show the full charge, pull out, charge cycle').toBeGreaterThanOrEqual(3);
    expect(sideWins).toBeGreaterThanOrEqual(5);
    expect(sideWins).toBeGreaterThan(aloneWins);
  });

  it('rides down unguarded missile troops', () => {
    let wins = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 't_horse', n: 'C', x: 0, z: -80 }], [{ t: 'archer', n: 'B', x: 0, z: 80 }]);
      SIM.setAI(0, true);
      SIM.setAI(1, true);
      run(240);
      if (SIM.S.winner === 0) wins++;
    }
    expect(wins, 'cavalry wins out of 6 against archers').toBeGreaterThanOrEqual(5);
  });

  it('pursues and cuts down a routing unit', () => {
    let killedFleeing = 0;
    for (const seed of SEEDS) {
      setup(seed, [{ t: 't_horse', n: 'C', x: 0, z: -40 }, { t: 'heavy', n: 'A', x: -150, z: -150 }],
        [{ t: 'heavy', n: 'B', x: 0, z: 40 }, { t: 'heavy', n: 'B2', x: 150, z: 200 }]);
      SIM.setAI(0, true);
      run(2);
      I('B').rallyBonus = -100; // B breaks at the next morale check
      run(3);
      expect(I('B').state).toBe('routing');
      const before = I('B').killed;
      run(30);
      killedFleeing += I('B').killed - before;
    }
    console.log(`routers cut down in 30 s: ${killedFleeing / SEEDS.length} per battle`);
    expect(killedFleeing / SEEDS.length).toBeGreaterThan(8);
  });

  it('leaves the general as the only unit that rallies', () => {
    setup(1, [{ t: 't_horse', n: 'C', x: 0, z: -40 }, { t: 'rr_legate', n: 'G', x: 0, z: -90 }], [{ t: 'heavy', n: 'B', x: 0, z: 40 }]);
    expect((SIM.S.captain as Unit[])[0]).toBe(byName('G'));
  });

  it('replays a battle with AI cavalry exactly', () => {
    const armies: [ArmySpec, ArmySpec] = [
      { name: 'a', captain: '', units: [{ t: 'heavy', n: 'A', x: 0, z: -40 }, { t: 't_horse', n: 'C', x: 60, z: -60 }] },
      { name: 'b', captain: '', units: [{ t: 'heavy', n: 'B', x: 0, z: 40 }, { t: 't_lance', n: 'D', x: -60, z: 60 }] }];
    SIM.init({ seed: 7, matchup: true, armies });
    SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
    for (let i = 0; i < 2400; i++) SIM.step(SIM.DT);
    const h = SIM.hash(), log = SIM.S.orderLog.slice();
    SIM.replay({ seed: 7, matchup: true, armies }, log, 2400);
    expect(SIM.hash()).toBe(h);
  });
});
