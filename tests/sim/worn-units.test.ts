// A unit can come to a battle below full strength (issue #254): a campaign unit that lost 30 of its
// 80 men fights its next battle with 50. It stands in the ranks of its type on a smaller scale, starts
// steady, weighs less in its army's strength, and every one of its men is accounted for at the end.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import type { ArmySlot, ArmySpec, Unit, UnitType } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { CAP_INSPIRE_R, guardStrength, menBrought, MIN_FILES, startFiles } from '../../src/sim/battle';
import { Game, put, small } from '../campaign/world';

interface Inner extends Unit { files: number; curFiles: number; depth: number; order: { kind: string }; soldiers: (Unit['soldiers'][number] & { file: number; rank: number })[] }
const units = () => SIM.S.units as unknown as Inner[];
const T = (t: string): UnitType => SIM.TYPES[t]!;
const types = Object.keys(SIM.TYPES).filter(t => t !== 'captain');

const slot = (t: string, men: number | undefined, x: number, z: number, n = t): ArmySlot => ({ t, n, x, z, ...(men !== undefined && { men }) });
const side = (...us: ArmySlot[]): ArmySpec => ({ name: 'A', captain: '', units: us });
/** The default armies with each side's units at a share of their men. */
const worn = (a: number, b: number): [ArmySpec, ArmySpec] => [0, 1].map(i => ({ ...SIM.ARMIES[i]!,
  units: SIM.ARMIES[i]!.units.map(u => ({ ...u, men: Math.round(T(u.t).men * (i ? b : a)) })) })) as unknown as [ArmySpec, ArmySpec];

function run(armies: [ArmySpec, ArmySpec] | undefined, seed: number, seconds = 900) {
  SIM.init({ seed, ...(armies && { armies }) });
  SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
  while (!SIM.S.over && SIM.S.t < seconds) SIM.step();
}
function accounted() {
  for (const u of units()) {
    expect(u.n + u.killed + u.fled, u.name).toBe(u.start);
    expect(u.n, u.name).toBe(u.soldiers.filter(s => s.alive).length);
    expect(Number.isFinite(u.mx + u.mz + u.morale), u.name).toBe(true);
  }
}

describe('men and ranks at the start', () => {
  it.each([0.25, 0.5, 1])('every type at %d of its strength has the men it brought, in ranks, and steady', share => {
    for (const t of types) {
      const full = T(t), men = Math.round(full.men * share);
      SIM.init({ seed: 5, armies: [side(slot(t, men, 0, -100)), side(slot('heavy', undefined, 0, 100))] });
      const u = units()[0]!;
      expect([u.start, u.n, u.soldiers.length, u.killed, u.fled], t).toEqual([men, men, men, 0, 0]);
      expect([u.curFiles, u.files], t).toEqual([startFiles(full, men), startFiles(full, men)]);
      // Ranks, not one thin line or a column: at least two deep from 5 men up, and wider than deep.
      if (men > MIN_FILES) expect(u.depth, t).toBeGreaterThanOrEqual(2);
      expect(u.curFiles, t).toBeGreaterThanOrEqual(u.depth);
      expect(u.depth, t).toBeLessThanOrEqual(Math.ceil(full.men / full.files));
      expect(new Set(u.soldiers.map(s => `${s.file},${s.rank}`)).size, t).toBe(men);
      expect(SIM.S.str[0], t).toBeCloseTo(men * full.val, 9);
      if (share === 1) expect([u.files, u.depth], t).toEqual([full.files, Math.ceil(full.men / full.files)]);
    }
  });

  it('startFiles keeps the shape on a smaller scale', () => {
    const heavy = T('heavy');
    expect([80, 60, 50, 40, 20, 8, 5, 4, 3, 2, 1].map(m => startFiles(heavy, m))).toEqual([20, 17, 16, 14, 10, 4, 4, 4, 3, 2, 1]);
    for (const t of types) for (let m = 1; m <= T(t).men; m++) {
      const f = startFiles(T(t), m);
      expect(Number.isInteger(f) && f >= Math.min(MIN_FILES, m) && f <= T(t).files, `${t} ${m}`).toBe(true);
      if (m > MIN_FILES) expect(Math.ceil(m / f), `${t} ${m}`).toBeGreaterThanOrEqual(2);
      if (m > 1) expect(f, `${t} ${m}`).toBeGreaterThanOrEqual(startFiles(T(t), m - 1));
    }
  });

  it('a number that does not fit is made to fit', () => {
    const heavy = T('heavy');
    expect([undefined, NaN, null, 0, -5, 0.4, 1, 49.9, 80, 81, 1e9, Infinity].map(m => menBrought(heavy, m))).toEqual([80, 80, 80, 1, 1, 1, 1, 49, 80, 80, 80, 80]);
    SIM.init({ seed: 1, armies: [side(slot('heavy', 0, 0, -100)), side(slot('heavy', 500, 0, 100))] });
    expect(units().map(u => u.start)).toEqual([1, 80]);
  });
});

describe('a full army is the battle it always was', () => {
  it('men left out and men at full strength give the same battle', () => {
    run(undefined, 4, 240);
    expect((SIM.S as unknown as { came: number[] }).came).toEqual([1, 1]);
    const h = SIM.hash();
    run(worn(1, 1), 4, 240);
    expect(SIM.hash()).toBe(h);
  });
});

describe('how a worn unit fights', () => {
  it('morale counts losses from the men it brought: it starts as steady as a full unit', () => {
    const first = (share: number) => {
      SIM.init({ seed: 2, armies: worn(share, share) });
      SIM.start(); SIM.step();
      return units().map(u => [u.mlabel, u.morale]);
    };
    const full = first(1);
    for (const share of [0.25, 0.5]) expect(first(share)).toEqual(full);
    // Even a quarter of an army against a full one, where army strength costs the most, does not start to waver.
    SIM.init({ seed: 2, armies: worn(0.25, 1) });
    SIM.start(); SIM.step();
    expect(units().filter(u => u.mlabel === 'Wavering').map(u => u.name)).toEqual([]);
  });

  it('losing half the men it brought costs it what losing half costs a full unit', () => {
    const after = (men: number) => {
      SIM.init({ seed: 2, matchup: true, armies: [side(slot('heavy', men, 0, -200)), side(slot('heavy', men, 0, 200))] });
      const u = units()[0] as unknown as { n: number; soldiers: { alive: boolean }[]; morale: number };
      for (let i = 0; i < men / 2; i++) { u.soldiers[i]!.alive = false; u.n--; }
      SIM.start(); SIM.step();
      return u.morale;
    };
    expect(after(20)).toBe(after(80));
    expect(after(40)).toBe(after(80));
  });

  it('half a unit loses to a whole one of the same type, and the armies are weighed by the men there', () => {
    for (const t of ['heavy', 'warband', 'hc_torc']) {
      let won = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const men = Math.round(T(t).men / 2), flip = seed % 2;
        SIM.init({ seed, matchup: true, armies: [side(slot(t, flip ? men : undefined, 0, -60)), side(slot(t, flip ? undefined : men, 0, 60))] });
        expect(SIM.S.str[flip ? 0 : 1] / SIM.S.str[flip ? 1 : 0]).toBeCloseTo(men / T(t).men, 9);
        SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
        while (!SIM.S.over && SIM.S.t < 900) SIM.step();
        accounted();
        if (SIM.S.winner === (flip ? 1 : 0)) won++;
      }
      expect(won, t).toBeGreaterThanOrEqual(5);
    }
  });

  it('whole worn armies fight to an end with every man accounted for, and the battle replays', () => {
    const armies = worn(0.5, 0.25);
    run(armies, 9);
    expect(SIM.S.over).toBe(true);
    accounted();
    const h = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
    SIM.init({ seed: 1 });
    SIM.replay({ seed: 9, armies }, log, ticks);
    expect(SIM.hash()).toBe(h);
  });
});

describe('the battle AI of a worn army', () => {
  it('forms its line and shoots first, as a full army does, instead of charging in the first second', () => {
    const engages = (a: number, b: number) => {
      run(worn(a, b), 6, 60);
      return (SIM.S as unknown as { ai: { engageT: number }[] }).ai.map(x => x.engageT);
    };
    for (const [a, b] of [[0.5, 1], [1, 0.5], [0.25, 0.25]] as const) for (const t of engages(a, b)) expect(t).toBeGreaterThan(20);
  });
});

describe('very small units and armies', () => {
  it('one man against one man of every type: the battle ends, with or without a general on the field', () => {
    for (const a of types) for (const b of types) {
      run([side(slot(a, 1, 0, -110)), side(slot(b, 1, 0, 110))], 3, 600);
      expect(SIM.S.over, `${a} against ${b}`).toBe(true);
      accounted();
    }
  });

  it('one man takes every order', () => {
    for (const t of types) {
      SIM.init({ seed: 3, armies: [side(slot(t, 1, 0, -40), slot('heavy', 1, 30, -40)), side(slot('heavy', undefined, 0, 40))] });
      const us = SIM.S.units.filter(u => u.side === 0), foe = SIM.S.units[2]!;
      SIM.setAI(1, true); SIM.start();
      const orders = [() => SIM.setWidth(us, -2), () => SIM.setWidth(us, 6), () => SIM.setLoose(us, true), () => SIM.setSpecial(us, true), () => SIM.setGuard(us, true), () => SIM.turnUnits(us, 1),
        () => SIM.applyPreset(us, 'double'), () => SIM.setGroup(us), () => SIM.orderMove(us, 20, -60, true), () => SIM.captainRally(0), () => SIM.orderAttack(us, foe)];
      for (const o of orders) { o(); for (let i = 0; i < 30; i++) SIM.step(); }
      for (let i = 0; i < 1800 && !SIM.S.over; i++) SIM.step();
      accounted();
    }
  });

  it('a general who comes alone falls, and nobody takes his banner', () => {
    run([side(slot('rr_legate', 1, 0, -60, 'Legate Cassian')), side(slot('heavy', undefined, 0, 60))], 2);
    expect(SIM.S.over).toBe(true);
    expect(SIM.S.winner).toBe(1);
    expect(SIM.S.events.filter(e => e.kind === 'handoff')).toEqual([]);
    accounted();
  });
});

describe("a general's guard down to a few riders", () => {
  it('guardStrength: men really there while he has an army, his share of them once he has none', () => {
    // A guard that starts full counts as it did before #254, alone or not.
    for (let n = 1; n <= 16; n++) for (const alone of [true, false]) expect(guardStrength(n, 16, 16, alone)).toEqual([n, n]);
    expect(guardStrength(6, 6, 16, false)).toEqual([6, 16]);
    expect(guardStrength(6, 6, 16, true)).toEqual([16, 16]);
    expect(guardStrength(2, 8, 16, true)).toEqual([4, 4]);
  });

  it('two worn generals with nobody else left fight it out instead of standing off', () => {
    for (const [m, k] of [[1, 6], [4, 4], [6, 6], [9, 6]] as const) for (const seed of [1, 2]) {
      run([side(slot('rr_legate', m, 0, -110)), side(slot('hc_hearth', k, 0, 110))], seed);
      expect(SIM.S.over, `${m} riders against ${k}`).toBe(true);
    }
  });

  it('with an army he stays with his infantry, keeps them inspired and does not charge', () => {
    for (const seed of [1, 2, 3]) {
      const armies = worn(1, 1);
      const list = armies[0].units.map(u => (u.t === 'rr_legate' ? { ...u, men: 5 } : u));
      SIM.init({ seed, armies: [{ ...armies[0], units: list }, armies[1]] });
      SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
      const g = units()[0]!;
      let near = 0, checks = 0;
      while (!SIM.S.over && SIM.S.t < 180) {
        SIM.step();
        if (g.state !== 'ready') break;
        expect(g.order.kind).not.toBe('attack');
        const inf = units().filter(u => u.side === 0 && u.T.cls === 'inf' && u.state === 'ready');
        if (SIM.S.t > 60 && inf.length) { checks++; if (inf.some(u => Math.hypot(u.mx - g.mx, u.mz - g.mz) < CAP_INSPIRE_R)) near++; }
      }
      // A full guard manages 0.48 to 0.94 over seeds 1 to 8. Before #254 a guard this small stood at its start point.
      expect(near / checks).toBeGreaterThan(0.5);
    }
  });
});

it('the survivors of one campaign battle fight the next one', () => {
  const hexes: string[] = [];
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) if (Math.abs(q + r) <= 4) hexes.push(`${q},${r}`);
  const api = createCampaign(small({ hexes, seats: { basin: '-1,0', cascadia: '0,0' } })), g = new Game(api, api.newGame({ seed: 9, faction: 'basin' }));
  // Five units a side keep the fights short.
  const a = g.army('basin'), d = g.army('cascadia');
  g.s = put(put(g.s, a.id, { units: a.units.slice(0, 5) }), d.id, { units: d.units.slice(0, 5) });
  let worn = 0, battles = 0;
  for (let turn = 0; turn < 6 && battles < 2; turn++) {
    const foe = g.s.armies.find(x => x.id === d.id), me = g.s.armies.find(x => x.id === a.id);
    if (!foe || !me) break;
    g.do({ kind: 'march', army: a.id, to: foe.hex });
    if (g.s.battle) {
      const armies = api.battleArmies(g.s)!;
      run(armies as [ArmySpec, ArmySpec], g.s.battle.seed);
      expect(SIM.S.over).toBe(true);
      expect(units().map(u => u.start)).toEqual([...armies[0].units, ...armies[1].units].map(u => u.men));
      if (battles) worn = units().filter(u => u.start < u.T.men).length;
      const of = (sd: 0 | 1) => units().filter(u => u.side === sd).map(u => ({ left: u.n, killed: u.killed, fled: u.fled }));
      g.do({ kind: 'battle', winner: SIM.S.winner, units: [of(0), of(1)] });
      battles++;
    }
    g.do({ kind: 'endTurn' });
  }
  expect(battles).toBe(2);
  expect(worn).toBeGreaterThan(0);
  console.log(`second battle: ${worn} of ${units().length} units came below full strength; ${units().map(u => `${u.name} ${u.n}/${u.start}`).join(', ')}`);
});
