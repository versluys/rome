// Real ground (issue #229): slope changes speed, steep ground blocks formations, high ground counts by unit,
// the computer uses it, and few can hold a pass. Heights come from the config as whole numbers.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeGreyPng } from '../../src/render/map/png16';
import type { ArmySpec, BattleConfig, Ground, Unit } from '../../src/shared/battle';
import type { BattlefieldsFile } from '../../src/shared/hexmap';
import { SIM, cutGround } from '../../src/sim';
import { highCharge, highMelee, highRange, slopePace, HIGH_MELEE_MAX } from '../../src/sim/battle';
import { clear, findWay, readGround, steepAt } from '../../src/sim/ground';

interface Inner extends Unit { a: number; files: number; engaged: boolean; high: number; pContactN: number; fireTarget: Unit | null; order: { kind: string; target?: Unit }; cx: number; cz: number }
interface Mind { high?: boolean; line?: [number, number]; round?: { k: number }; pass?: number[] | null }
const units = () => SIM.S.units as unknown as Inner[];
const mind = (sd: 0 | 1) => (SIM.S as unknown as { ai: Mind[] }).ai[sd]!;
const make = (h: (x: number, z: number) => number): Ground => {
  const n = 129, height: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height.push(Math.round(h(i * 5 - 320, 320 - j * 5) * 100));
  return { n, cell: 5, height };
};
const tan = (deg: number) => Math.tan(deg * Math.PI / 180);
/** The whole field rises to the south by `deg`, so side 0 stands above side 1. Below 0: side 1 stands above. */
const slope = (deg: number) => make((_, z) => -z * tan(deg));
const FLAT = slope(0);
/** A ridge right across the field with its crest at z = 100, too steep to cross, and a level gap `gap` metres wide in it. */
const ridge = (gap: number) => make((x, z) => Math.min(30 * Math.max(0, 1 - Math.abs(z - 100) / 60), 40 * Math.max(0, Math.min(1, (Math.abs(x) - gap / 2) / 40))));
const one = (t: string, x: number, z: number, men?: number): ArmySpec => ({ name: t, captain: '', units: [{ t, n: t, x, z, ...(men !== undefined && { men }) }] });
const begin = (cfg: BattleConfig, ai0 = false, ai1 = false) => { SIM.init(cfg); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start(); };
const run = (seconds: number, each?: () => void | boolean) => { while (!SIM.S.over && SIM.S.t < seconds) { SIM.step(); if (each?.()) break; } };

describe('the ground itself', () => {
  it('is read from whole numbers, blended between points, and gone again in the next battle without it', () => {
    const field = (SIM.init({ seed: 1 }), SIM.H(12, 34));
    SIM.init({ seed: 1, ground: slope(10) });
    expect(SIM.H(0, -100)).toBeCloseTo(17.63, 1); expect(SIM.H(3, 7.5)).toBeCloseTo(-1.32, 1);
    SIM.init({ seed: 1 });
    expect(SIM.H(12, 34)).toBe(field); expect(SIM.tooSteep(0, 0)).toBe(false);
    expect(() => SIM.init({ ground: { n: 3, cell: 5, height: [1, 2] } })).toThrow();
    expect(() => SIM.init({ ground: { n: 2, cell: 5, height: [1, 2, 3, 0.5] } })).toThrow();
  });
  it('gives the same battle after a save, and when its order log is replayed', () => {
    const ground = make((x, z) => 12 * Math.sin(x / 60) * Math.cos(z / 50)), saved = JSON.parse(JSON.stringify(ground)) as Ground;
    begin({ seed: 3, ground }, true, true); run(90);
    const hash = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
    SIM.replay({ seed: 3, ground: saved }, log, ticks);
    expect(SIM.hash()).toBe(hash);
  });
  it('finds the gap in a ridge, and lets steeper ground pass where nothing else joins the armies', () => {
    const L = readGround(ridge(40), 320, [[-100, -100], [100, 200]])!;
    expect(steepAt(L, 100, 80)).toBe(true); expect(steepAt(L, 0, 80)).toBe(false);
    expect(clear(L, -100, -100, 100, 200)).toBe(false);
    const way = findWay(L, -100, -100, 100, 200, 4);
    expect(way.length).toBeGreaterThan(1); expect(way.at(-1)).toEqual([100, 200]);
    expect(L.limit).toBe(20);
    expect(readGround(make((_, z) => 24 * Math.max(0, 1 - Math.abs(z) / 60)), 320, [[0, -100], [0, 100]])!.limit).toBe(22.5); // no gap at all: 21.8 degrees now counts as passable
  });
});

describe('a march to the foot of a cliff', () => {
  const cliff = make(x => tan(30) * Math.max(0, Math.min(60, x - 30))); // level up to x = 30, and steep from about x = 25
  for (const t of ['heavy', 'archer', 'rr_horse']) for (const gap of [2, 5, 8]) it(`${t} arrive ${gap} m from it`, () => {
    begin({ seed: 1, ground: cliff, armies: [one(t, 25 - gap, -120), one('archer', -310, 310, 1)] }); // one man far away, so that nothing frightens the unit; the battle may end, the march goes on
    const u = units()[0]!; SIM.orderMove([u], 25 - gap, 0, false);
    while (u.order.kind === 'move' && SIM.S.t < 120) SIM.step();
    expect(u.order.kind).toBe('hold'); expect(Math.abs(u.cz)).toBeLessThan(2); expect(Math.abs(u.cx - 25 + gap)).toBeLessThan(12);
  });
  it('and goes round a corner of steep ground when the battle has walls', () => {
    // QC's rough field number 11: hills by formula, 40 points along an edge
    let r = 11 * 9301 + 49297; const q = () => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return r / 0x7fffffff; };
    const hills = Array.from({ length: 3 + Math.floor(q() * 8) }, () => ({ x: q() * 640 - 320, z: q() * 640 - 320, h: (q() - 0.35) * 60, r: 25 + q() * 110 })), tilt = (q() - 0.5) * 0.4;
    const n = 40, cell = 640 / 39, height: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * cell - 320, z = 320 - j * cell;
      height.push(Math.round(100 * (tilt * z + hills.reduce((sum, k) => sum + k.h * Math.max(0, 1 - ((x - k.x) ** 2 + (z - k.z) ** 2) / k.r ** 2), 0))));
    }
    begin({ seed: 11, ground: { n, cell, height }, walls: [{ x1: -200, z1: -200, x2: -150, z2: -200 }], armies: [one('heavy', 185, 250, 80), one('archer', -310, 310, 1)] });
    const u = units()[0]!; SIM.orderMove([u], 183.7, 204.2, false);
    while (u.order.kind === 'move' && SIM.S.t < 200) SIM.step();
    expect(u.order.kind).toBe('hold'); expect(Math.hypot(u.cx - 183.7, u.cz - 204.2)).toBeLessThan(12); // the goal is beside the slope, so it stops a little short; stuck, it stood 37 m away
  });
  for (const gap of [15, 40]) it(`and at the side of a pass ${gap} m wide`, () => {
    begin({ seed: 1, ground: ridge(gap), armies: [one('heavy', -20, -50), one('archer', -310, 310, 1)] });
    const u = units()[0]!; SIM.orderMove([u], gap / 2 - 3, 100, false);
    while (u.order.kind === 'move' && SIM.S.t < 150) SIM.step();
    expect(u.order.kind).toBe('hold'); expect(Math.abs(u.cz - 100)).toBeLessThan(5); expect(Math.abs(u.cx)).toBeLessThan(gap / 2);
  });
});

describe('rule 1: slope', () => {
  const march = (deg: number) => {
    begin({ seed: 1, ground: slope(deg), armies: [one('heavy', 0, 60), one('heavy', 0, 280)] });
    const u = units()[0]!; SIM.orderMove([u], 0, -60, false);
    run(400, () => u.order.kind === 'hold');
    return SIM.S.t;
  };
  it('a march uphill is slower and one downhill a little faster', () => {
    const flat = march(0), up5 = march(5), up10 = march(10), down10 = march(-10);
    console.log(`120 m: flat ${flat.toFixed(0)} s, 5 degrees up ${up5.toFixed(0)}, 10 up ${up10.toFixed(0)}, 10 down ${down10.toFixed(0)}`);
    expect(up5 / flat).toBeGreaterThan(1.2); expect(up10 / flat).toBeGreaterThan(1.45); expect(up10 / flat).toBeLessThan(1.8);
    expect(down10).toBeLessThan(flat); expect(down10).toBeGreaterThan(flat * 0.85);
    expect(slopePace(0)).toBe(1);
  });
  it('a unit ordered over a steep ridge goes round through the gap, narrow, with every man off the steep ground', () => {
    begin({ seed: 2, ground: ridge(20), armies: [one('heavy', -120, -20), one('heavy', 250, -280)] });
    const u = units()[0]!; let steep = 0, narrow = 99;
    SIM.orderMove([u], -120, 220, false);
    run(500, () => { for (const s of u.soldiers) if (SIM.tooSteep(s.x, s.z)) steep++; narrow = Math.min(narrow, u.files); return u.order.kind === 'hold'; });
    expect(u.mx).toBeCloseTo(-120, -1); expect(u.mz).toBeCloseTo(220, -1);
    expect(steep).toBe(0); expect(narrow).toBeLessThan(20);
    run(SIM.S.t + 3); expect(u.files).toBe(20);
  });
});

describe('rule 2: high ground counts by unit', () => {
  const duel = (deg: number, seeds: number) => {
    const lost = [0, 0]; let wins = 0;
    for (let seed = 1; seed <= seeds; seed++) {
      begin({ seed, matchup: true, ground: slope(deg), armies: [one('heavy', 0, -40), one('heavy', 0, 40)] });
      const [a, b] = units(); SIM.orderAttack([a!], b!); SIM.orderAttack([b!], a!); run(600);
      lost[0]! += a!.killed; lost[1]! += b!.killed; if (SIM.S.winner === 0) wins++;
    }
    return { wins, ratio: lost[1]! / lost[0]! };
  };
  it('the same two units: even on the flat, the upper one wins on a slope', () => {
    const flat = duel(0, 6), up = duel(10, 6), down = duel(-10, 6);
    console.log('heavy against heavy, killed for each man lost', flat, up, down);
    expect(up.ratio).toBeGreaterThan(flat.ratio * 1.2); expect(down.ratio).toBeLessThan(flat.ratio / 1.2);
    expect(up.wins).toBeGreaterThanOrEqual(5); expect(down.wins).toBeLessThanOrEqual(1);
    expect(highMelee(0.1)).toBeCloseTo(1); expect(highMelee(3)).toBe(HIGH_MELEE_MAX); expect(highMelee(-3)).toBe(-HIGH_MELEE_MAX);
  });
  it('a charge downhill hits harder than one uphill', () => {
    const hit = (deg: number) => {
      let k = 0;
      for (let seed = 1; seed <= 8; seed++) {
        begin({ seed, matchup: true, ground: slope(deg), armies: [one('rr_horse', 0, -45), one('heavy', 0, 30)] });
        const [a, b] = units(); SIM.orderAttack([a!], b!);
        let met = 0; run(120, () => { if (!met && a!.pContactN > 0) met = SIM.S.t; return met > 0 && SIM.S.t > met + 8; });
        k += b!.killed;
      }
      return k / 8;
    };
    const flat = hit(0), down = hit(10), up = hit(-10);
    console.log(`Citizen Horse into the front of Heavy Infantry, killed in the first 8 s: flat ${flat.toFixed(1)}, downhill ${down.toFixed(1)}, uphill ${up.toFixed(1)}`);
    expect(down).toBeGreaterThan(flat * 1.15); expect(up).toBeLessThan(flat);
    expect(highCharge(0)).toBe(1); expect(highCharge(0.176)).toBeCloseTo(1.44); expect(highCharge(-1)).toBe(0.5);
  });
  it('missiles reach further downhill and less far uphill', () => {
    const shoots = (deg: number, dist: number) => {
      begin({ seed: 1, ground: slope(deg), armies: [one('archer', 0, -dist / 2), one('heavy', 0, dist / 2)] });
      run(3); return units()[0]!.fireTarget !== null;
    };
    expect([shoots(0, 145), shoots(0, 160)]).toEqual([true, false]);
    expect([shoots(8, 160), shoots(8, 185)]).toEqual([true, false]); // 22 m higher
    expect([shoots(-8, 145), shoots(-8, 120)]).toEqual([false, true]);
    expect(highRange(150, 10)).toBe(160); expect(highRange(150, 90)).toBe(180); expect(highRange(55, -40)).toBe(44);
  });
});

describe('rule 4: the computer uses the ground', () => {
  /** A round hill `high` metres high round (x, z). */
  const hill = (cx: number, cz: number, high = 18, r = 130) => make((x, z) => high * Math.max(0, 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (r * r)) ** 2);
  it('lines up where the enemy has to climb, and lets him come', () => {
    begin({ seed: 1, ground: hill(-60, 110) }, false, true);
    let engaged = 0; run(110, () => { if (!engaged && units().some(u => u.side === 1 && u.T.cls === 'inf' && u.order.kind === 'attack')) engaged = SIM.S.t; });
    expect(mind(1).high).toBe(true); expect(engaged).toBe(0); // on level ground it attacks after 50 s at the latest
    expect(units().filter(u => u.side === 1 && u.T.cls === 'inf').reduce((k, u) => k + u.high, 0) / 4).toBeGreaterThan(5);
    run(260); expect(units().some(u => u.engaged)).toBe(true); // but it does not wait for ever
  });
  it('comes for a player who sits on a hill and does nothing', () => {
    begin({ seed: 2, ground: hill(0, -110, 25, 150) }, false, true);
    let met = 0; run(200, () => { if (!met && units().some(u => u.side === 1 && u.T.cls === 'inf' && u.engaged)) met = SIM.S.t; return met > 0; });
    expect(met).toBeGreaterThan(0); expect(met).toBeLessThan(150); // it sets out at 50 s and walks 150 m, the last of it uphill
  });
  it('marches round to the easy side of a spur instead of straight up its steep front', () => {
    const spur = make((x, z) => 20 * Math.min(Math.max(0, 1 - Math.abs(z + 110) / 110), x < 0 ? Math.max(0, 1 + x / 310) : 1));
    begin({ seed: 1, ground: spur }, false, true); run(70);
    expect(mind(1).round).toBeTruthy(); expect(mind(1).round!.k).toBe(-2);
  });
  it('picks the enemy it need not climb to, of two at the same distance', () => {
    begin({ seed: 1, ground: make(x => (x > 0 ? 25 * Math.min(1, x / 90) : 0)), armies: [
      { name: 'a', captain: '', units: [{ t: 'heavy', n: 'up', x: 80, z: 0 }, { t: 'heavy', n: 'level', x: -80, z: 0 }] }, one('heavy', 0, 60)] }, false, true);
    (mind(1) as { engage?: boolean }).engage = true; // it has gone over to the attack. One unit against two used to do that in the first second (#266)
    run(60, () => units()[2]!.order.kind === 'attack');
    expect(units()[2]!.order.target!.name).toBe('level');
  });
});

describe('a pass', () => {
  const foot = (ts: string[], z: number, back: number, stand = false): ArmySpec => {
    const isFoot = (t: string) => !/archer|skirm|horse/.test(t), f = ts.filter(isFoot), r = ts.filter(t => !isFoot(t));
    return { name: 'army', captain: '', stand, units: [...f.map((t, i) => ({ t, n: t, x: (i - (f.length - 1) / 2) * 46, z })), ...r.map((t, i) => ({ t, n: t, x: (i - (r.length - 1) / 2) * 50, z: back }))] };
  };
  it('few hold many: 260 take more with them in a pass 30 m wide than in the open, and the battles end', () => {
    const toll = (ground: Ground) => {
      let k = 0;
      for (const seed of [1, 2, 3]) {
        begin({ seed, ground, armies: [foot(['heavy', 'heavy', 'heavy', 'rr_marine', 'skirm', 'archer', 'archer', 'rr_horse'], -100, -130), foot(['al_palm', 'al_palm', 'archer', 'skirm'], 100, 130, true)] }, true, true);
        run(1200); expect(SIM.S.over).toBe(true); // a pass that is held well takes up to a quarter of an hour (#319)
        for (const u of units()) if (u.side === 0) k += u.killed;
      }
      return k / 3;
    };
    const open = toll(FLAT); expect(mind(1).pass).toBeNull();
    const pass = toll(ridge(30)); expect(mind(1).pass![3]).toBeLessThan(31);
    console.log(`520 attack 260: attackers killed ${open.toFixed(0)} in the open, ${pass.toFixed(0)} at the pass`);
    expect(pass).toBeGreaterThan(open * 1.2);
  }, 120_000);
});

describe('walls on real ground', () => {
  it('the ground round a gate is never too steep, so a city on a bluff can be stormed', () => {
    const bluff = make((_, z) => 17 * Math.max(0, 1 - Math.abs(z - 60) / 40)); // 23 degrees; the wall runs along its crest
    begin({ seed: 1, ground: bluff, walls: [{ x1: -320, z1: 60, x2: -15, z2: 60 }, { x1: 15, z1: 60, x2: 320, z2: 60 }], armies: [
      { name: 'a', captain: '', units: [{ t: 'heavy', n: 'a', x: -40, z: -60 }, { t: 'heavy', n: 'b', x: 40, z: -60 }] }, { ...one('al_palm', 0, 130, 40), stand: true }] }, true, true);
    expect(SIM.tooSteep(200, 40)).toBe(true); expect(SIM.tooSteep(0, 40)).toBe(false);
    run(900); expect(SIM.S.over).toBe(true); expect(SIM.S.winner).toBe(0);
  });
});

describe('real battlefields', () => {
  const dir = join(__dirname, '../../data/hex/battlefields'), file = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as BattlefieldsFile;
  const picture = (name: string) => { const b = readFileSync(join(dir, name)); return decodeGreyPng(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
  it.each(['caliente-gate', 'shasta-hummocks', 'tujunga-wash', 'kern-bend'])('%s: a battle between two computers ends, and nobody stands about', async id => {
    const f = file.fields.find(x => x.id === id)!, h = await picture(f.height), c = await picture(f.coverMap);
    const ground = cutGround({ id, n: h.width, cellM: f.cellM, heightStepM: f.heightStepM, height: h.data, cover: Array.from(c.data, v => Math.round(v / file.meta.codeStep)) }, f.box, SIM.HALF);
    expect(ground.height.every(Number.isInteger)).toBe(true); expect(Math.max(...ground.cover!)).toBeLessThan(file.meta.cover.length);
    for (const seed of [1]) {
      begin({ seed, ground }, true, true);
      let quiet = 0, longest = 0;
      run(1500, () => { if (SIM.S.tick % 30) return; quiet = units().some(u => u.pContactN > 0 || u.fireTarget) ? 0 : quiet + 1; longest = Math.max(longest, quiet); });
      expect(SIM.S.over).toBe(true); expect(longest).toBeLessThan(60);
    }
  }, 120_000);
});
