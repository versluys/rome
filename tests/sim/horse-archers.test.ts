// Horse archers (#359): the Whistling Bows shoot while they ride and keep their distance, and each plain counter works.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, BattleConfig, Ground, Soldier, Unit, UnitType, Wall } from '../../src/shared/battle';
import { FACTION_LISTS } from '../../src/data/units';
import { SIM } from '../../src/sim';
import { rides } from '../../src/sim/battle';

interface Man extends Soldier { vx: number; vz: number; ammo: number; shotA: number; shotT: number }
interface Inner extends Omit<Unit, 'soldiers'> { soldiers: Man[]; kills: number; moving: boolean; engaged: boolean; mark: { target: Inner; t: number; by: Man } | null; order: { kind: string; target?: Inner } }
const T = SIM.TYPES as Record<string, UnitType>, real = T.ta_whistle!;
// fixed numbers, so that these tests do not follow every change of the Designer's
beforeEach(() => { T.ta_whistle = { ...real, men: 36, run: 9, atk: 7, dsk: 4, arm: 3, chg: 4, mis: { atk: 8, ap: true, range: 90, ammo: 24, reload: 3.6, hs: 27, kind: 0, riding: true } }; });
afterEach(() => { T.ta_whistle = real; });
const units = () => SIM.S.units as unknown as Inner[], U = (i: number) => units()[i]!, asUnit = (u: Inner) => u as unknown as Unit;
const at = (t: string, x: number, z: number): ArmySlot => ({ t, n: t, x, z });
const army = (...us: ArmySlot[]): ArmySpec => ({ name: 'army', captain: '', units: us });
const begin = (cfg: BattleConfig, ai0 = false, ai1 = ai0) => { SIM.init(cfg); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start(); };
const run = (until: number, each?: () => void) => { while (!SIM.S.over && SIM.S.t < until) { SIM.step(); each?.(); } };
const attack = (a: number, b: number) => SIM.orderAttack([asUnit(U(a))], asUnit(U(b)));
/** Metres from the middle of unit `u` to the nearest man of `o`. */
const gap = (u: Inner, o: Inner) => Math.min(...o.soldiers.filter(s => s.alive).map(s => Math.hypot(s.x - u.mx, s.z - u.mz)));
const pair = (foe: string, seed = 1, z = 60): BattleConfig => ({ seed, matchup: true, armies: [army(at('ta_whistle', 0, -60)), army(at(foe, 0, z))] });
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('told to stay', () => {
  it('with Guard, or without Fire at will, they keep their place, and otherwise they ride away', () => {
    const far = (how: (u: Unit) => void): number => { begin(pair('rr_marine')); how(asUnit(U(0))); SIM.orderAttack([asUnit(U(1))], asUnit(U(0))); const x = U(0).mx, z = U(0).mz; let d = 0; run(40, () => { if (!U(0).engaged && U(0).n === 36) d = Math.max(d, Math.hypot(U(0).mx - x, U(0).mz - z)); }); return d; };
    expect(far(() => undefined)).toBeGreaterThan(25); expect(far(u => SIM.setGuard([u], true))).toBeLessThan(10); expect(far(u => SIM.setFire([u], false))).toBeLessThan(10);
  });
  it('a last unit that may not shoot does not ride away from the enemy for ever', () => {
    begin({ seed: 1, matchup: true, armies: [army(at('ta_whistle', 0, -60)), army(at('warband', -40, 60), at('heavy', 0, 60), at('al_kiln', 60, 60))] }, false, true); SIM.setFire([asUnit(U(0))], false);
    run(400); expect(SIM.S.over).toBe(true);
  }, 30_000);
});

describe('shooting while they ride', () => {
  it('only the Whistling Bows do', () => { expect(Object.keys(T).filter(t => rides(T[t]!))).toEqual(['ta_whistle']); });
  it('most arrows leave from a moving horse, many of them backward, and foot that comes after them never gets there', () => {
    begin(pair('warband')); attack(0, 1); SIM.orderAttack([asUnit(U(1))], asUnit(U(0)));
    let shots = 0, moving = 0, back = 0, near = 1e9; const seen = new Map<Man, number>();
    run(70, () => { near = Math.min(near, gap(U(0), U(1))); for (const s of U(0).soldiers) if (s.shotT !== (seen.get(s) ?? -99)) { seen.set(s, s.shotT); shots++; if (Math.hypot(s.vx, s.vz) > 3) { moving++; if (turn(Math.atan2(s.vx, s.vz), s.shotA) > Math.PI / 2) back++; } } });
    console.log(`${shots} arrows in 70 s, ${moving} from a moving horse, ${back} of them backward; the Warband came as near as ${near.toFixed(0)} m, lost ${U(1).killed} and killed ${U(1).kills}`);
    expect(moving / shots).toBeGreaterThan(0.6); expect(back).toBeGreaterThan(20); expect(near).toBeGreaterThan(15); expect(U(0).killed).toBe(0); expect(U(1).killed).toBeGreaterThan(8);
  });
  it('the captain shoots first, his arrow marks the enemy, and all the others go to the same one after it has landed', () => {
    begin({ seed: 3, matchup: true, armies: [army(at('ta_whistle', 0, -20)), army(at('ta_hinge', 0, 40), at('ta_levy', 60, 40))] }); attack(0, 1);
    const all = SIM.unitAmmo(asUnit(U(0))); let first = 0, second = 0;
    run(30, () => { const gone = all - SIM.unitAmmo(asUnit(U(0))); if (!first && gone) { first = SIM.S.t; expect(gone).toBe(1); expect(U(0).mark!.target).toBe(U(1)); expect((SIM.S as unknown as { proj: { whistle?: boolean }[] }).proj.some(p => p.whistle)).toBe(true); } if (!second && gone > 1) second = SIM.S.t; });
    expect(first).toBeGreaterThan(0); expect(second - first).toBeGreaterThan(0.8); expect(second - first).toBeLessThan(6);
    expect(SIM.S.events.filter(e => e.kind === 'whistle')).toHaveLength(1);
    attack(0, 2); run(45); expect(U(0).mark!.target).toBe(U(2)); expect(SIM.S.events.filter(e => e.kind === 'whistle')).toHaveLength(2);
  });
  it('on the way to another place they shoot too, and with the last arrow the hunt is over', () => {
    begin(pair('ta_hinge')); SIM.orderMove([asUnit(U(0))], 60, 40, true); run(20); expect(SIM.unitAmmo(asUnit(U(0)))).toBeLessThan(36 * 24);
    T.ta_whistle = { ...T.ta_whistle!, mis: { ...T.ta_whistle!.mis!, ammo: 3 } }; begin(pair('ta_hinge')); attack(0, 1);
    let out = 0, met = false; run(90, () => { if (!out && !SIM.unitAmmo(asUnit(U(0)))) out = SIM.S.t; met ||= U(0).engaged; });
    expect(out).toBeGreaterThan(0); expect(met).toBe(false); expect(U(0).order.kind).toBe('hold');
    attack(0, 1); run(130, () => { met ||= U(0).engaged; }); expect(met).toBe(true); // told so again, they go in
  });
});

describe('where they ride', () => {
  const chased = (cfg: BattleConfig, bad: (u: Inner) => boolean) => { begin(cfg); attack(0, 1); SIM.orderAttack([asUnit(U(1))], asUnit(U(0))); let n = 0, k = 0; run(80, () => { k++; if (bad(U(0))) n++; }); return n / k; };
  it('not into the edge of the field, also from a corner', () => {
    const share = chased({ seed: 2, matchup: true, armies: [army(at('ta_whistle', 230, -230)), army(at('warband', 180, -180))] }, u => Math.max(Math.abs(u.mx), Math.abs(u.mz)) > 292);
    expect(share).toBeLessThan(0.05); expect(U(0).killed).toBeLessThan(8);
  });
  it('not into deep water, and not through a wall or a gate', () => {
    const n = 65, cell = 10, water = Array.from({ length: n * n }, (_, k) => { const x = (k % n - 32) * cell; return x > 60 && x < 100 ? 2 : 0; }), ground: Ground = { n, cell, height: Array(n * n).fill(0), water };
    expect(chased({ seed: 2, matchup: true, ground, armies: [army(at('ta_whistle', 30, -60)), army(at('warband', -40, -60))] }, u => u.mx > 62 && u.mx < 98)).toBe(0);
    const walls: Wall[] = [{ x1: -320, z1: 40, x2: -15, z2: 40 }, { x1: 15, z1: 40, x2: 320, z2: 40 }];
    expect(chased({ seed: 2, matchup: true, walls, armies: [army(at('ta_whistle', 0, 0)), army(at('warband', 0, -70))] }, u => u.mz > 40)).toBe(0);
  });
});

describe('each plain counter works', () => {
  const duel = (foe: string, n: number) => { let won = 0, lost = 0, killed = 0; for (let s = 1; s <= n; s++) { begin(pair(foe, s), true); run(600); if (SIM.S.winner === 1) won++; lost += U(1).killed / U(1).start; killed += U(0).killed / U(0).start; } return { won, lost: lost / n, killed: killed / n }; };
  it('archers on foot reach further and shoot steadier', () => { const r = duel('archer', 10); console.log('Archers against Whistling Bows, 10 duels', r); expect(r.won).toBeGreaterThanOrEqual(6); expect(r.killed).toBeGreaterThan(r.lost); }, 60_000);
  it("and with the Designer's own numbers they win more often than not, from both sides of the field", () => {
    T.ta_whistle = real; const won: Record<string, number> = {};
    for (const foe of ['archer', 'al_shade']) for (let s = 1; s <= 20; s++) { const k = s % 2, two = [army(at('ta_whistle', 0, k ? 60 : -60)), army(at(foe, 0, k ? -60 : 60))]; if (k) two.reverse(); begin({ seed: s, matchup: true, armies: [two[0]!, two[1]!] }, true); run(600); won[foe] = (won[foe] ?? 0) + (SIM.S.winner === (k ? 0 : 1) ? 1 : 0); }
    console.log('with the real numbers, won out of 20', won); expect(won.archer! + won.al_shade!).toBeGreaterThan(20);
  }, 60_000);
  it('foot that stands turns its shields to them wherever they ride, and a Legion under its shields hardly loses anybody', () => {
    const go = (testudo: boolean) => [1, 2, 3, 4].reduce((r, seed) => { begin(pair('heavy', seed)); attack(0, 1); if (testudo) SIM.setSpecial([asUnit(U(1))], true); run(70, () => { if (SIM.S.t > 15 && SIM.S.tick % 30 === 0) for (const s of U(1).soldiers) if (s.alive) { r.n++; if (turn(s.a, Math.atan2(U(0).mx - s.x, U(0).mz - s.z)) < 1) r.faces++; } }); r.lost += U(1).killed; return r; }, { lost: 0, n: 0, faces: 0 });
    const open = go(false), under = go(true); console.log(`Legions shot at for 70 s, 4 times: ${open.lost} men lost standing, ${under.lost} in testudo; ${Math.round(100 * open.faces / open.n)}% of the men face them`);
    expect(open.faces / open.n).toBeGreaterThan(0.8); expect(under.lost).toBeLessThan(open.lost * 0.6);
  }, 30_000);
  it('fast horse gets hold of them', () => {
    let caught = 0; const when: number[] = [];
    for (let seed = 1; seed <= 6; seed++) { begin(pair('rr_horse', seed)); attack(0, 1); SIM.orderAttack([asUnit(U(1))], asUnit(U(0))); run(90, () => { if (when.length < seed && U(0).engaged) { when.push(SIM.S.t); caught++; } }); if (when.length < seed) when.push(99); }
    console.log('Citizen Horse caught them after', when.map(t => t.toFixed(0)).join(', '), 's'); expect(caught).toBeGreaterThanOrEqual(4);
  }, 30_000);
  it("the computer's foot does not chase them, and its line does not break up when they ride up", () => {
    begin({ seed: 4, armies: [army(at('ta_whistle', -60, 0), at('ta_hinge', 0, -90)), army(at('al_palm', -30, 90), at('al_quarry', 30, 90))] }, false, true);
    attack(0, 1 + 1); run(38, () => { for (const i of [2, 3]) expect(U(i).order.kind).not.toBe('attack'); });
    let after = 0, n = 0; run(100, () => { if (SIM.S.tick % 30) return; for (const i of [2, 3]) if (U(i).order.kind === 'attack') { n++; if (U(i).order.target === U(0)) after++; } }); expect(after / Math.max(1, n)).toBeLessThan(0.35);
  });
});

it('a battle with them repeats from its order log', () => {
  const basin = { ...FACTION_LISTS.basin, units: FACTION_LISTS.basin.units.map(u => (u.t === 'ta_dust' ? { ...u, t: 'ta_whistle' } : u)) }, cfg: BattleConfig = { seed: 5, armies: [basin, SIM.ARMIES[1]!] };
  begin(cfg, true); run(110); const hash = SIM.hash(), ticks = SIM.S.tick, log = JSON.parse(JSON.stringify(SIM.S.orderLog)) as typeof SIM.S.orderLog;
  SIM.replay(cfg, log, ticks); expect(SIM.hash()).toBe(hash);
}, 30_000);
