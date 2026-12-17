// Morale holds, then collapses (issues #4, #123). A good unit stays Steady for most of a fight, then
// wavers for long enough that the player can see it and act (#123: 12 to 20 s unless a shock breaks
// it sooner), then breaks all at once. A routing unit next to a shaken one pushes it over. A unit
// losing a frontal melee gives ground as a whole, still facing the enemy, and the winner follows.
// Eric's anchors: on #4 a veteran infantry unit in an even melee held about a minute; on #123 he asked
// for longer fights (battles of 6 to 8 minutes) and a visible wavering stage before the rout.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { CAS_CAP, GIVE_MAX, MELEE_PACE, WAVER, WAVER_DRIFT, WAVER_FLOOR, WAVER_MIN, WAVER_RND, breaksNow, casualtyPenalty, collapseStep,
  giveGroundSpeed, meleePace, waverDrift, waverPace } from '../../src/sim/battle';

// Internal fields the sim keeps on units and soldiers (battle.ts is still untyped).
interface Man { alive: boolean; state: string; x: number; z: number }
interface Inner { name: string; a: number; cx: number; cz: number; state: string; engaged: boolean; n: number; start: number;
  morale: number; mlabel: string; capShock: number; rallyBonus: number; give: number; curFiles: number; waverT: number;
  T: { sp: number }; F: { sp: number }; soldiers: Man[] }
const byName = (n: string) => SIM.S.units.find((u) => u.name === n) as Unit;
const I = (n: string) => byName(n) as unknown as Inner;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);

function setup(seed: number, a: readonly ArmySlot[], b: readonly ArmySlot[]) {
  SIM.init({ seed, matchup: true, armies: [{ name: 'a', captain: '', units: a }, { name: 'b', captain: '', units: b }] });
  SIM.setAI(0, false);
  SIM.setAI(1, false);
  SIM.start();
}
/** Distance of a point ahead of unit u's anchor, along u's facing. */
const ahead = (u: Inner, x: number, z: number) => (x - u.cx) * Math.sin(u.a) + (z - u.cz) * Math.cos(u.a);
/** Where u's front rank stands, along the z axis: mean z of its most forward men in each file. */
function frontZ(u: Inner): number {
  const sp = u.T.sp * u.F.sp, F = u.curFiles, best = new Map<number, Man>();
  for (const s of u.soldiers) {
    if (!s.alive || s.state === 'rout') continue;
    const lat = (s.x - u.cx) * Math.cos(u.a) - (s.z - u.cz) * Math.sin(u.a), b = Math.round(lat / sp + (F - 1) / 2);
    const cur = best.get(b);
    if (!cur || ahead(u, s.x, s.z) > ahead(u, cur.x, cur.z)) best.set(b, s);
  }
  return mean([...best.values()].map((s) => s.z));
}
/** Spread (std dev, m) of the front men of u's files along its facing, outer two files left out. */
function frontSpread(u: Inner): number {
  const sp = u.T.sp * u.F.sp, F = u.curFiles, best = new Map<number, number>();
  for (const s of u.soldiers) {
    if (!s.alive || s.state === 'rout') continue;
    const lat = (s.x - u.cx) * Math.cos(u.a) - (s.z - u.cz) * Math.sin(u.a), b = Math.round(lat / sp + (F - 1) / 2);
    if (b < 2 || b > F - 3) continue;
    best.set(b, Math.max(best.get(b) ?? -1e9, ahead(u, s.x, s.z)));
  }
  const v = [...best.values()], m = mean(v);
  return v.length > 2 ? Math.sqrt(mean(v.map((x) => (x - m) * (x - m)))) : 0;
}

describe('morale rules', () => {
  it('casualties barely matter at first, then bite hard', () => {
    expect(casualtyPenalty(0.1)).toBeLessThan(1);
    expect(casualtyPenalty(0.4) - casualtyPenalty(0.3)).toBeGreaterThan(2 * (casualtyPenalty(0.2) - casualtyPenalty(0.1)));
    expect(casualtyPenalty(0.9)).toBe(CAS_CAP);
  });

  it('below the Wavering line the collapse grows every check, slowly; clear of it, it fades', () => {
    let sh = 0;
    for (let i = 0; i < 6; i++) sh = collapseStep(WAVER - 0.5, sh, 0, 0.5);
    expect(sh, '3 s below the line: barely shaken yet (#123)').toBeLessThan(1);
    for (let i = 6; i < 30; i++) sh = collapseStep(WAVER - 0.5, sh, 0, 0.5);
    expect(sh, '15 s below the line').toBeGreaterThan(WAVER);
    expect(collapseStep(WAVER + 0.5, 1, 0, 0.5), 'just above the line: holds').toBe(1);
    expect(collapseStep(WAVER + 2, 1, 0, 0.5), 'well clear: fades').toBeLessThan(1);
  });

  it('a friend routing nearby makes the collapse several times as fast', () => {
    const alone = collapseStep(1, 0, 0, 0.5), withRout = collapseStep(1, 0, 1, 0.5);
    expect(withRout).toBeGreaterThanOrEqual(4 * alone);
  });

  it('the pace of melee slows line fights, not cavalry impact or cavalry fights (#123)', () => {
    expect(MELEE_PACE, 'slower than before #123').toBeLessThan(1);
    // foot on foot, front, side or rear: slowed
    expect(meleePace(false, false, false, 0.9, 1)).toBe(MELEE_PACE);
    expect(meleePace(false, false, false, -0.9, 1)).toBe(MELEE_PACE);
    expect(meleePace(false, false, true, 0.9, 1), 'a foot charge').toBe(MELEE_PACE);
    // foot on riders and riders on the front of foot after the charge: slowed
    expect(meleePace(false, true, false, 0.9, 1)).toBe(MELEE_PACE);
    expect(meleePace(true, false, false, 0.9, 1)).toBe(MELEE_PACE);
    // riders' charge strikes, riders in a flank or rear, riders against riders, the braced counter: as before
    expect(meleePace(true, false, true, 0.9, 1), 'mounted charge strike').toBe(1);
    expect(meleePace(true, false, false, 0, 1), 'riders in the side').toBe(1);
    expect(meleePace(true, false, false, -0.9, 1), 'riders in the rear').toBe(1);
    expect(meleePace(true, true, false, 0.9, 1), 'rider against rider').toBe(1);
    expect(meleePace(false, true, false, 0.9, 2), 'the braced front strikes back').toBe(1);
  });

  it('a wavering unit routs when its stage runs out, not before, unless a friend routs beside it', () => {
    expect(WAVER_MIN, 'shortest stage, s').toBeGreaterThanOrEqual(10);
    expect(breaksNow(-3, 0, 5, 12), 'worn down to -3, 5 s into a 12 s stage').toBe(false);
    expect(breaksNow(-1, 0, 12.5, 12), 'once the stage has run').toBe(true);
    expect(breaksNow(2, 0, 12.5, 12), 'still Wavering when the stage has run').toBe(true);
    expect(breaksNow(1, 0, 0, 12), 'not wavering (stage not started)').toBe(false);
    expect(breaksNow(-0.5, 1, 2, 12), 'at 0 with a friend routing within 60 m').toBe(true);
    expect(breaksNow(1, 1, 2, 12), 'a friend routing does not break it above 0').toBe(false);
    expect(breaksNow(-WAVER_FLOOR, 0, 0.5, 12), 'far below 0, however it got there').toBe(true);
  });

  it('a charge into the flank or rear runs the stage out faster; a lapped line keeps its full stage', () => {
    expect(waverPace(10, 1), 'end files lapped').toBe(1);
    expect(waverPace(30, 1), 'pressure that wavering wing units carry in full battles').toBe(1);
    expect(waverPace(45, 1), 'charged in the side').toBeGreaterThanOrEqual(2);
    expect(waverPace(75, 1), 'charged in the rear').toBeGreaterThanOrEqual(4);
  });

  it('the rear ranks of a wavering foot unit edge back; its front rank and riders do not', () => {
    const foot = { waverT: 6, T: { mounted: false } }, early = { waverT: 1, T: { mounted: false } };
    expect(waverDrift(foot, 0), 'front rank').toBe(0);
    expect(waverDrift(foot, 3), 'fourth rank, fully drifted').toBeCloseTo(3 * WAVER_DRIFT);
    expect(waverDrift(early, 3), 'it grows over the first seconds').toBeLessThan(3 * WAVER_DRIFT);
    expect(waverDrift({ waverT: 0, T: { mounted: false } }, 3), 'not wavering').toBe(0);
    expect(waverDrift({ waverT: 6, T: { mounted: true } }, 1), 'riders').toBe(0);
  });

  it('only a unit that is clearly losing gives ground, and slower than the winner can follow', () => {
    expect(giveGroundSpeed(3, 3, 8, 8, false), 'even fight').toBe(0);
    expect(giveGroundSpeed(6, 2, 5, 9, false), 'losing').toBeGreaterThan(0.2);
    expect(giveGroundSpeed(8, 1, 1, 10, true), 'wavering and losing badly').toBe(GIVE_MAX);
    expect(giveGroundSpeed(1, 8, 10, 1, false), 'winning').toBe(0);
    expect(GIVE_MAX, 'a line in melee closes at 0.6 m/s').toBeLessThan(0.6);
  });
});

/** Even head-on melee between two heavy infantry units, both ordered to attack, until one routs. */
function evenMelee(seed: number) {
  setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -20 }], [{ t: 'heavy', n: 'B', x: 0, z: 20 }]);
  SIM.orderAttack([byName('A')], byName('B'));
  SIM.orderAttack([byName('B')], byName('A'));
  const A = I('A'), B = I('B');
  let contact = -1, firstWaver = -1, steadyT = 0, meleeT = 0;
  const fronts: { t: number; z: number }[] = [], givingSpread: number[] = [];
  while (SIM.S.t < 600) {
    SIM.step(SIM.DT);
    if (contact < 0 && (A.engaged || B.engaged)) contact = SIM.S.t;
    if (contact < 0) continue;
    if (A.state !== 'ready' || B.state !== 'ready') break;
    const loser = A.morale < B.morale ? A : B;
    meleeT += SIM.DT;
    if (A.mlabel !== 'Wavering' && B.mlabel !== 'Wavering') steadyT += SIM.DT;
    if (firstWaver < 0 && (A.mlabel === 'Wavering' || B.mlabel === 'Wavering')) firstWaver = SIM.S.t;
    if (loser.mlabel !== 'Wavering' && firstWaver >= 0) firstWaver = -1; // it recovered: start again
    if (SIM.S.tick % 15 === 0) {
      fronts.push({ t: SIM.S.t, z: (frontZ(A) + frontZ(B)) / 2 });
      for (const u of [A, B]) if (u.give > 0.1) givingSpread.push(frontSpread(u));
    }
  }
  const routT = SIM.S.t, loserName = A.state !== 'ready' ? 'A' : 'B';
  // how far the contact line moved towards the loser over the last 20 s before the rout
  const z0 = fronts.find((f) => f.t >= routT - 20)?.z ?? 0, z1 = fronts[fronts.length - 1]?.z ?? 0;
  const towardsLoser = loserName === 'A' ? z0 - z1 : z1 - z0;
  return { hold: routT - contact, collapse: firstWaver >= 0 ? routT - firstWaver : 0, steadyShare: steadyT / meleeT, towardsLoser,
    lost: 1 - I(loserName).n / I(loserName).start, givingSpread };
}

describe('an even melee between veterans', () => {
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const runs = SEEDS.map(evenMelee);

  it('holds for about three minutes, wavers visibly, then breaks', () => {
    const holds = runs.map((r) => r.hold), collapses = runs.map((r) => r.collapse);
    console.log(`even heavy melee: hold median ${median(holds).toFixed(0)} s (${Math.min(...holds).toFixed(0)} to ${Math.max(...holds).toFixed(0)}); `
      + `Wavering to Routing median ${median(collapses).toFixed(1)} s (${Math.min(...collapses).toFixed(1)} to ${Math.max(...collapses).toFixed(1)}); `
      + `Steady or better ${(100 * mean(runs.map((r) => r.steadyShare))).toFixed(0)}% of the fight; `
      + `loser lost ${(100 * mean(runs.map((r) => r.lost))).toFixed(0)}%; line moved ${mean(runs.map((r) => r.towardsLoser)).toFixed(1)} m towards the loser in the last 20 s`);
    // #123: it was a median of 73 s, with 2.7 s from Wavering to Routing
    expect(median(holds), 'median seconds from contact to rout').toBeGreaterThan(150);
    expect(median(holds), 'median seconds from contact to rout').toBeLessThan(260);
    expect(Math.min(...collapses), 'shortest Wavering before the rout, s').toBeGreaterThanOrEqual(WAVER_MIN);
    expect(median(collapses), 'median seconds from first Wavering to Routing').toBeLessThan(WAVER_MIN + WAVER_RND + 5);
    expect(mean(runs.map((r) => r.steadyShare)), 'share of the fight both units are Steady or better').toBeGreaterThan(0.85);
  });

  it('the losing line gives ground as a line, and the winner follows', () => {
    const moved = runs.map((r) => r.towardsLoser), spread = runs.flatMap((r) => r.givingSpread);
    console.log(`giving ground: front spread while stepping back ${mean(spread).toFixed(2)} m over ${spread.length} samples`);
    expect(spread.length, 'samples of a unit giving ground').toBeGreaterThan(50);
    expect(mean(spread), 'front spread of a line giving ground, m (formed melee holds it under 0.4)').toBeLessThan(0.4);
    expect(mean(moved), 'mean metres the contact line moved towards the loser in the last 20 s').toBeGreaterThan(2);
    expect(moved.filter((m) => m > 0).length, 'fights where the line moved towards the loser').toBeGreaterThanOrEqual(7);
  });
});

describe('the wavering stage gives the player time', () => {
  /** Even heavy melee; the moment one unit starts to waver, lift it as the general's rally would. */
  function rescued(seed: number, lift = true) {
    setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -20 }], [{ t: 'heavy', n: 'B', x: 0, z: 20 }]);
    SIM.orderAttack([byName('A')], byName('B'));
    SIM.orderAttack([byName('B')], byName('A'));
    const A = I('A'), B = I('B');
    let w: Inner | null = null, liftT = 0;
    while (SIM.S.t < 600 && A.state === 'ready' && B.state === 'ready') {
      SIM.step(SIM.DT);
      if (!w && (A.mlabel === 'Wavering' || B.mlabel === 'Wavering')) {
        w = A.mlabel === 'Wavering' ? A : B;
        // arrives late in the stage: half the shortest stage after the unit starts to waver
        while (SIM.S.t < 600 && w.state === 'ready' && w.waverT < WAVER_MIN / 2) SIM.step(SIM.DT);
        if (lift) w.rallyBonus = 6;
        liftT = SIM.S.t;
        break;
      }
    }
    if (!w) return { held: false, steadied: false };
    let steadied = false;
    while (SIM.S.t < liftT + 10 && w.state === 'ready') { SIM.step(SIM.DT); if (w.mlabel !== 'Wavering') steadied = true; }
    return { held: w.state === 'ready', steadied };
  }

  it('a lift that arrives halfway through the shortest stage steadies the unit before it breaks', () => {
    const r = [1, 2, 3, 4, 5].map((s) => rescued(s)), none = [1, 2, 3, 4, 5].map((s) => rescued(s, false));
    console.log(`lifted ${WAVER_MIN / 2} s into the stage: held ${r.filter((x) => x.held).length} of 5, steadied ${r.filter((x) => x.steadied).length} of 5; `
      + `not lifted: held ${none.filter((x) => x.held).length} of 5, steadied ${none.filter((x) => x.steadied).length} of 5 (10 s later)`);
    expect(r.filter((x) => x.held).length).toBe(5);
    expect(r.filter((x) => x.steadied).length).toBe(5);
    expect(none.filter((x) => !x.held).length, 'without the lift some of the same units break within those 10 s').toBeGreaterThanOrEqual(1);
  });
});

describe('chain rout', () => {
  /** Two friendly heavy units side by side, enemy far away. Returns whether B breaks within 6 s. */
  function neighbour(seed: number, bShaken: boolean, aRouts: boolean) {
    setup(seed, [{ t: 'heavy', n: 'A', x: -26, z: -20 }, { t: 'heavy', n: 'B', x: 26, z: -20 }],
      [{ t: 'heavy', n: 'E', x: 0, z: 200 }]);
    SIM.step(SIM.DT); // first morale check
    // put B just above the Wavering line (morale about 4), or leave it Steady
    if (bShaken) I('B').capShock = I('B').morale - 4;
    for (let i = 0; i < 30; i++) SIM.step(SIM.DT);
    expect(I('B').mlabel).not.toBe('Wavering');
    if (aRouts) I('A').rallyBonus = -100; // A breaks at the next morale check
    for (let i = 0; i < 180; i++) SIM.step(SIM.DT);
    return I('B').state === 'routing';
  }
  const SEEDS = [1, 2, 3, 4, 5];

  it('a shaken unit breaks when the unit beside it routs; a steady one holds', () => {
    const shakenNextToRout = SEEDS.filter((s) => neighbour(s, true, true)).length;
    const shakenAlone = SEEDS.filter((s) => neighbour(s, true, false)).length;
    const steadyNextToRout = SEEDS.filter((s) => neighbour(s, false, true)).length;
    console.log(`chain rout, breaks within 6 s out of ${SEEDS.length}: shaken beside a rout ${shakenNextToRout}, shaken alone ${shakenAlone}, steady beside a rout ${steadyNextToRout}`);
    expect(shakenNextToRout).toBe(SEEDS.length);
    expect(shakenAlone).toBe(0);
    expect(steadyNextToRout).toBe(0);
  });
});

describe('morale collapse is deterministic', () => {
  it('replays an even melee to the rout exactly', () => {
    const cfg = { seed: 21, matchup: true, armies: [
      { name: 'a', captain: '', units: [{ t: 'heavy', n: 'A', x: 0, z: -20 }] },
      { name: 'b', captain: '', units: [{ t: 'heavy', n: 'B', x: 0, z: 20 }] }] } as const;
    SIM.init(cfg); SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
    SIM.orderAttack([byName('A')], byName('B'));
    SIM.orderAttack([byName('B')], byName('A'));
    for (let i = 0; i < 3600; i++) SIM.step(SIM.DT);
    const h = SIM.hash(), log = SIM.S.orderLog.slice();
    SIM.replay(cfg, log, 3600);
    expect(SIM.hash()).toBe(h);
  });
});
