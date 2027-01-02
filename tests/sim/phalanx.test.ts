// The phalanx (#276): a strong front, slow to turn, and it folds when something hits its side. The computer raises it and the
// shield wall by itself, and lowers them again (#277). Heavy horse shocks a flank more than light (#278). A small army
// forms its line first instead of charging in the first second (#266).
import { afterAll, describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, Unit, UnitType } from '../../src/shared/battle';
import { ARMIES, FACTION_LISTS } from '../../src/data/units';
import { SIM } from '../../src/sim';
import { chargeShock, FORM_FAR, FORM_NEAR, keepsFormation, phalanxFront, PHX_SPEED, PHX_TURN, WALL_SHOCK } from '../../src/sim/battle';

// Ward Shields as approved in docs/units/roster.md. They are not in src/data/ yet; the Unit Designer owns the real numbers.
const T_WARD: UnitType = { key: 't_ward', label: 'Test Wards', cls: 'inf', men: 96, files: 24, sp: 1.15, rk: 1.35, walk: 2.1, run: 4.0,
  atk: 8, dsk: 5, arm: 6, shd: 5, chg: 3, mor: 12, disc: 0.8, val: 1.11, rad: 0.4, reach: 1.15, special: 'phalanx' };
const TYPES = SIM.TYPES as Record<string, UnitType>;
TYPES.t_ward = T_WARD;
afterAll(() => { delete TYPES.t_ward; });

interface Inner extends Unit { a: number; ta: number; engaged: boolean; charged: boolean; flank: number; fire: number; give: number; running: boolean; order: { kind: string; target?: Unit } }
const at = (t: string, x: number, z: number, n = t): ArmySlot => ({ t, n, x, z });
const army = (units: ArmySlot[]): ArmySpec => ({ name: 'army', captain: '', units });
const units = () => SIM.S.units as unknown as Inner[];
const unit = (n: string) => units().find(u => u.name === n)!;
function begin(seed: number, a: ArmySlot[], b: ArmySlot[], ai0 = false, ai1 = false, matchup = true) {
  SIM.init({ seed, matchup, armies: [army(a), army(b)] }); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start();
}
const run = (seconds: number, each?: () => boolean | void) => { const end = SIM.S.t + seconds; while (!SIM.S.over && SIM.S.t < end) { SIM.step(); if (each?.()) return true; } return false; };
const SEEDS = [1, 2, 3, 4, 5, 6];
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]!;

describe('the phalanx rule (#276)', () => {
  it('counts a strike as frontal only from ahead of the unit and of the man', () => {
    expect(phalanxFront('phalanx', 0.9, 0.9)).toBe(true);
    expect(phalanxFront('phalanx', 0, 0.9)).toBe(false); // a man who has turned to face a flank attack stands outside the hedge of points
    expect(phalanxFront('phalanx', -0.9, -0.9)).toBe(false);
    expect(phalanxFront('wall', 0.9, 0.9)).toBe(false);
  });

  it('walks slowly, never runs, and turns slowly; lowered it is as fast as before', () => {
    const march = (up: boolean) => {
      begin(1, [at('t_ward', 0, -100)], [at('archer', 0, 310)]); const u = units()[0]!;
      if (up) SIM.setSpecial([u], true);
      SIM.orderMove([u], 0, -40, true); expect(u.running).toBe(!up);
      SIM.orderMove([u], 0, -40, false); run(200, () => u.order.kind === 'hold'); return SIM.S.t;
    };
    const turn = (up: boolean) => {
      begin(1, [at('t_ward', 0, -100)], [at('archer', 0, 310)]); const u = units()[0]!;
      if (up) SIM.setSpecial([u], true);
      SIM.turnUnits([u], 1.5); run(60, () => Math.abs(u.a - u.ta) < 0.01); return SIM.S.t;
    };
    expect(march(true) / march(false)).toBeCloseTo(1 / PHX_SPEED, 0); expect(march(true)).toBeGreaterThan(march(false) * 1.25);
    expect(turn(true) / turn(false)).toBeCloseTo(1 / PHX_TURN, 0);
  });

  /** A Warband charges the front. If `side` is given, that unit hits the side 20 s after the lines have met. */
  function charge(seed: number, up: boolean, side?: string) {
    begin(seed, [at('t_ward', 0, -20, 'W')], [at('warband', 0, 30, 'F'), ...(side ? [at(side, 90, -20, 'S')] : [])]);
    const W = unit('W'), F = unit('F'), S = side ? unit('S') : undefined;
    if (up) SIM.setSpecial([W], true);
    SIM.orderAttack([F], W);
    let met = 0, hit = 0, shoved = 0;
    run(500, () => {
      if (!met && F.engaged) met = SIM.S.t;
      if (met && SIM.S.t < met + 15) shoved = Math.max(shoved, -20 - W.mz);
      if (S && met && S.order.kind === 'hold' && !hit && SIM.S.t > met + 20) SIM.orderAttack([S], W);
      if (S?.engaged && !hit) hit = SIM.S.t;
      return W.state !== 'ready' || (F.state !== 'ready' && (!S || S.state !== 'ready'));
    });
    return { holds: W.state === 'ready', after: SIM.S.t - hit, lost: W.killed, killed: F.killed, shoved };
  }

  it('beats a Warband that charges its front, and folds within seconds when a second unit hits its side', () => {
    const front = SEEDS.map(s => charge(s, true)), side = SEEDS.map(s => charge(s, true, 'warband')), plain = SEEDS.map(s => charge(s, false, 'warband'));
    const horse = SEEDS.map(s => charge(s, true, 'rr_horse'));
    console.log(`Warband at its front: holds ${front.filter(r => r.holds).length} of 6. Hit in the side as well it holds ${side.filter(r => r.holds).length}, and runs after ${median(side.map(r => r.after)).toFixed(0)} s `
      + `(horse ${median(horse.map(r => r.after)).toFixed(0)} s, not raised ${median(plain.map(r => r.after)).toFixed(0)} s)`);
    expect(front.filter(r => r.holds).length).toBeGreaterThanOrEqual(5);
    expect(side.filter(r => r.holds).length).toBeLessThanOrEqual(1);
    expect(horse.filter(r => r.holds).length).toBeLessThanOrEqual(1);
    expect(median(side.map(r => r.after))).toBeLessThan(45); // seconds, not minutes
    expect(median(side.map(r => r.after))).toBeLessThan(median(plain.map(r => r.after)) / 1.5);
  });

  it('loses far fewer men at its front than the same men without it, and is not pushed back by the charge', () => {
    const up = SEEDS.map(s => charge(s, true)), down = SEEDS.map(s => charge(s, false)), sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
    const rate = (v: typeof up) => sum(v.map(r => r.lost)) / sum(v.map(r => r.killed));
    console.log(`men lost for each Warband man killed: phalanx ${rate(up).toFixed(2)}, plain ${rate(down).toFixed(2)}; pushed back ${Math.max(...up.map(r => r.shoved)).toFixed(1)} m and ${Math.max(...down.map(r => r.shoved)).toFixed(1)} m`);
    expect(rate(up)).toBeLessThan(rate(down) * 0.7);
    expect(Math.max(...up.map(r => r.shoved))).toBeLessThan(1);
  });

  it('is a toggle, and a battle with it replays exactly', () => {
    const cfg = { seed: 5, armies: [army([at('t_ward', -20, -60), at('cl_lance', 60, -70)]), army([at('warband', 0, 60), at('al_palm', 60, 60)])] as [ArmySpec, ArmySpec] };
    SIM.init(cfg); SIM.setAI(1, true); SIM.start(); const u = units()[0]!;
    SIM.setSpecial([u], true); expect(u.form).toBe('phalanx'); SIM.setSpecial([u], false); expect(u.form).toBe('normal'); SIM.setSpecial([u], true);
    run(80); const hash = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
    SIM.replay(cfg, log, ticks); expect(SIM.hash()).toBe(hash);
  });
});

describe('the computer uses its formations (#277)', () => {
  it('raises near, lowers far, and does not flicker in between', () => {
    expect(keepsFormation(false, FORM_NEAR - 1, false)).toBe(true); expect(keepsFormation(false, FORM_NEAR + 1, false)).toBe(false);
    expect(keepsFormation(true, FORM_NEAR + 1, false)).toBe(true); expect(keepsFormation(true, FORM_FAR + 1, false)).toBe(false);
    expect(keepsFormation(true, FORM_FAR + 1, true)).toBe(true); // never lowered in a fight
  });

  it('raises the phalanx before the lines meet, keeps it in the fight, and lowers it when the enemy has run', () => {
    for (const seed of SEEDS) {
      begin(seed, [at('t_ward', 0, -80, 'W')], [at('rr_marine', 0, 80, 'M'), at('archer', 0, 300, 'A')], true, true);
      const W = unit('W'), M = unit('M'); let changes = 0, was: string = W.form, metUp: boolean | undefined, dropped = 0;
      run(300, () => {
        if (W.form !== was) { changes++; was = W.form; }
        if (metUp === undefined && W.engaged) metUp = W.form === 'phalanx';
        if (W.engaged && M.state === 'ready' && W.form !== 'phalanx') dropped++;
        return M.state !== 'ready';
      });
      expect(metUp, `seed ${seed}: up when the lines meet`).toBe(true); expect(dropped, `seed ${seed}`).toBe(0); expect(changes, `seed ${seed}`).toBe(1);
      run(12); expect(W.form, `seed ${seed}: lowered to march on`).toBe('normal');
    }
  });

  it('leaves the phalanx down under arrows when no enemy melee troops are near', () => {
    begin(1, [at('t_ward', 0, -100, 'W')], [at('archer', 0, 30), at('archer', 50, 30)], true, true);
    const W = unit('W'); let fire = 0, up = 0;
    run(45, () => { fire = Math.max(fire, W.fire); if (W.form !== 'normal') up++; });
    expect(fire).toBeGreaterThan(2); expect(up).toBe(0);
  });

  it('turns the raised phalanx to the nearest enemy instead of showing him its side', () => {
    begin(1, [at('t_ward', 0, -40, 'W')], [at('heavy', 100, 60, 'far'), at('heavy', 0, 5, 'near')], true, false);
    const W = unit('W'), far = unit('far'), near = unit('near');
    run(1.5); SIM.orderAttack([W], far); run(3);
    expect(W.form).toBe('phalanx'); expect(W.order.target).toBe(near);
  });

  it('raises the shield wall for horse that rides at its front, and lowers it when they are gone', () => {
    begin(1, [at('al_palm', 0, -40, 'P'), at('archer', 0, -300)], [at('rr_horse', 0, 90, 'H'), at('heavy', 200, 300)], true, false);
    const P = unit('P'), H = unit('H'); let up: number | undefined;
    run(1.5); expect(P.form).toBe('normal');
    SIM.orderAttack([H], P); run(40, () => { if (up === undefined && P.form === 'wall') up = Math.hypot(H.mx - P.mx, H.mz - P.mz); return H.engaged; });
    expect(P.form).toBe('wall'); expect(up).toBeGreaterThan(20);
    SIM.orderMove([H], 0, 250, true); run(40, () => P.form === 'normal'); expect(P.form).toBe('normal');
  });

  it('does not stop a Warband that runs at foot', () => {
    for (const seed of SEEDS) {
      begin(seed, [at('heavy', 0, -60, 'L')], [at('warband', 0, 60, 'B')], false, true);
      const B = unit('B'); let charged = false; run(120, () => { charged ||= B.charged; expect(B.form).toBe('normal'); return B.engaged; });
      expect(charged, `seed ${seed}`).toBe(true);
    }
  });
});

describe('the shield wall, on the march and at the gate (#277)', () => {
  it('takes the charge of a Warband behind the wall, and opens it once when the shock is over', () => {
    for (const seed of SEEDS) {
      begin(seed, [at('al_palm', 0, -60, 'P'), at('archer', 0, -300)], [at('warband', 0, 60, 'B'), at('archer', 0, 310)], true, true);
      const P = unit('P'); let changes = 0, was: string = P.form, met: string | undefined, hit = 0, open = 0;
      run(170, () => {
        if (P.form !== was) { changes++; was = P.form; }
        if (P.engaged && !hit) { met = P.form; hit = SIM.S.t; }
        if (hit && !open && P.form !== 'wall') open = SIM.S.t;
      });
      expect(met, `seed ${seed}: up when he hits`).toBe('wall'); expect(changes, `seed ${seed}: up once, down once`).toBe(2);
      expect(open - hit, `seed ${seed}`).toBeGreaterThan(WALL_SHOCK - 5); expect(open - hit, `seed ${seed}`).toBeLessThan(WALL_SHOCK + 3);
    }
  });

  it('a Warband lowers the wall and charges when the horse has turned away and foot is at hand', () => {
    begin(1, [at('rr_horse', 0, -20, 'H'), at('heavy', 40, 0, 'L')], [at('warband', 0, 60, 'B')], false, true);
    const B = unit('B'), H = unit('H'), L = unit('L');
    SIM.orderAttack([H], B); run(60, () => B.form === 'wall'); expect(B.form).toBe('wall');
    SIM.orderMove([H], -48, B.mz, true); SIM.orderAttack([L], B); let charged = false;
    run(60, () => { charged ||= B.charged; return B.engaged; });
    expect(charged).toBe(true); expect(B.form).toBe('normal');
  });

  it('a line that waits on high ground raises it for horse too, before it goes over to the attack', () => {
    const n = 129, height: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * 5 - 320, z = 320 - j * 5; height.push(Math.round(1800 * Math.max(0, 1 - (x * x + (z + 110) ** 2) / 130 ** 2))); }
    SIM.init({ seed: 1, ground: { n, cell: 5, height }, armies: [army([at('al_palm', 0, -110, 'P'), at('archer', 0, -140)]), army([at('rr_horse', 0, 60, 'H'), at('heavy', 0, 250)])] });
    SIM.setAI(0, true); SIM.setAI(1, false); SIM.start();
    const P = unit('P'), H = unit('H'), A = (SIM.S as unknown as { ai: { engage: boolean; high?: boolean }[] }).ai[0]!;
    run(20); expect(A.high).toBe(true); SIM.orderAttack([H], P);
    run(40, () => P.form === 'wall' || P.engaged); expect(P.form).toBe('wall'); expect(A.engage).toBe(false);
  });

  it('a standing unit does not flicker while an enemy walks to and fro at the edge of the distance', () => {
    const stand = (t: string, x: number, z: number, them: ArmySlot[]) => { SIM.init({ seed: 2, armies: [army(them), { ...army([at(t, x, z, 'G')]), stand: true }] }); SIM.setAI(0, false); SIM.setAI(1, true); SIM.start(); return unit('G'); };
    const G = stand('al_palm', 0, 60, [at('heavy', 0, 0, 'L')]), L = unit('L'); run(30); let changes = 0, was: string = G.form; // it has walked to its place
    for (let i = 0; i < 6; i++) { SIM.orderMove([L], G.mx, G.mz - (i % 2 ? 53 : 42), false); run(12, () => { if (G.form !== was) { changes++; was = G.form; } }); }
    expect(G.form).toBe('wall'); expect(changes).toBe(1);
  });

  it('a standing Warband sent at somebody charges', () => {
    // Watched from the start: it is at the archers within ten seconds, and has beaten them by the thirtieth in some battles (#326).
    for (const seed of [1, 2, 3, 4, 5]) {
      SIM.init({ seed, armies: [army([at('archer', 0, 5, 'A'), at('heavy', -60, -280), at('heavy', 60, -280)]), { ...army([at('warband', 0, 60, 'G')]), stand: true }] }); SIM.setAI(0, false); SIM.setAI(1, true); SIM.start();
      const B = unit('G'), A = unit('A'); SIM.setFire([A], false); SIM.setSkirm([A], false); let charged = false; run(30, () => { charged ||= B.charged; return B.engaged; });
      expect(charged, `seed ${seed}`).toBe(true); expect(B.engaged, `seed ${seed}`).toBe(true);
    }
  });

  it('a garrison behind an open gate has it up when the storm comes in, and keeps it', () => {
    const walls = [{ x1: -320, z1: 60, x2: -15, z2: 60 }, { x1: 15, z1: 60, x2: 320, z2: 60 }];
    for (const t of ['al_palm', 'warband']) {
      SIM.init({ seed: 1, walls, armies: [army([at('heavy', -50, -40), at('heavy', 0, -40), at('heavy', 50, -40), at('archer', 0, -80)]), { ...army([at(t, -28, 110, 'G1'), at(t, 28, 110, 'G2'), at('archer', 0, 160)]), stand: true }] }); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
      const G = [unit('G1'), unit('G2')]; let fought = 0, bare = 0;
      run(200, () => { for (const u of G) if (u.engaged && u.state === 'ready') { fought++; if (u.form !== 'wall') bare++; } });
      expect(fought, t).toBeGreaterThan(30 * 20); expect(bare, `${t}: without it in the gate`).toBe(0);
    }
  });
});

describe('heavy and light horse (#278)', () => {
  it('a heavy charge into the side shocks a unit more than a light one', () => {
    expect(chargeShock('light')).toBe(chargeShock(undefined)); expect(chargeShock('heavy')).toBe(2 * chargeShock('light'));
    const shock = (t: string) => {
      const v: number[] = [];
      for (const seed of SEEDS) {
        begin(seed, [at('heavy', 0, -20, 'A'), at(t, 90, 20, 'H')], [at('heavy', 0, 20, 'B')]);
        SIM.orderAttack([unit('A')], unit('B')); SIM.orderAttack([unit('B')], unit('A')); run(12); SIM.orderAttack([unit('H')], unit('B'));
        let top = 0; run(20, () => { top = Math.max(top, unit('B').flank); }); v.push(top);
      }
      return median(v);
    };
    const heavy = shock('cl_lance'), light = shock('rr_horse');
    console.log(`flank pressure on a locked Legion charged in the side: heavy ${heavy.toFixed(0)}, light ${light.toFixed(0)}`);
    expect(heavy).toBeGreaterThan(light * 1.2);
  });
});

describe('a small army against a big one (#266)', () => {
  it('forms its line and shoots before it attacks, unless he comes at it', () => {
    const small = [at('heavy', -25, -110), at('heavy', 25, -110), at('archer', 0, -140)];
    const big = [...[-100, -50, 0, 50, 100].map((x, i) => at('heavy', x, 110, `b${i}`)), at('archer', -30, 140), at('archer', 30, 140)];
    begin(1, small, big, true, false, false);
    const mine = units().filter(u => u.side === 0 && u.T.cls === 'inf');
    run(40, () => { for (const u of mine) expect(u.order.kind).not.toBe('attack'); });
    expect(mine.every(u => u.mz > -90 && u.mz < -50), 'they stand in line').toBe(true);
    run(40, () => mine.some(u => u.order.kind === 'attack')); expect(mine.some(u => u.order.kind === 'attack')).toBe(true);
  });

  // Every roster with part of its list: at 1 to 2 against its own full list, at 2 to 3 against the next one's.
  const LISTS = [ARMIES[0], { ...ARMIES[1], units: ARMIES[1].units.map(u => ({ ...u, x: -u.x, z: -u.z })) }, FACTION_LISTS.basin, FACTION_LISTS.southland];
  const kind = (u: ArmySlot) => TYPES[u.t]!.cls;
  const part = (list: ArmySpec, foot: number, horse: number): ArmySlot[] => {
    const first = (c: string, n: number) => list.units.filter(u => kind(u) === c).sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, n);
    return [...first('cap', 1), ...first('skirm', 1), ...first('inf', foot), ...first('archer', 1), ...first('cav', horse)];
  };
  it.each(LISTS.flatMap((l, i) => [{ who: l.name, i, foot: 2, horse: 0, odds: '1 to 2' }, { who: l.name, i, foot: 2, horse: 1, odds: '2 to 3' }]))('$who at $odds stands in line and shoots first', ({ i, foot, horse }) => {
    const small = part(LISTS[i]!, foot, horse), big = LISTS[(i + horse) % 4]!.units.map(u => ({ ...u, x: -u.x, z: -u.z }));
    begin(1, small, big, true, true, false);
    const us = units().filter(u => u.side === 0), mine = us.filter(u => u.T.cls === 'inf'), shots = () => us.reduce((n, u) => n + SIM.unitAmmo(u), 0), full = shots();
    expect(SIM.S.str[0]! / SIM.S.str[1]!).toBeLessThan(0.8); // the case the old rule got wrong
    let rushed = 0; run(30, () => { if (mine.some(u => u.order.kind === 'attack')) rushed++; });
    expect(rushed, 'seconds of a charge before the lines are near').toBe(0);
    for (const u of mine) expect(Math.abs(u.mz + 70), u.name).toBeLessThan(12);
    run(20); expect(shots(), 'it has shot').toBeLessThan(full);
  });
});
