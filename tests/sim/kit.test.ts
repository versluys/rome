// Better arms and armor from a forge (#359). A kit changes the chance that a blow or a missile kills, and nothing else.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, BattleConfig, Kit, Unit, UnitType } from '../../src/shared/battle';
import { FACTION_LISTS } from '../../src/data/units';
import { SIM } from '../../src/sim';
import { KIT_ARMS, KIT_LEAST, outfit } from '../../src/sim/battle';

const ARMS: Kit = { arms: true }, ARMOR: Kit = { armor: true }, BOTH: Kit = { arms: true, armor: true };
const T = SIM.TYPES as Record<string, UnitType>;
const at = (t: string, x: number, z: number, kit?: Kit): ArmySlot => ({ t, n: t, x, z, ...(kit && { kit }) });
const army = (...units: ArmySlot[]): ArmySpec => ({ name: 'army', captain: '', units });
const units = () => SIM.S.units as readonly Unit[];
const begin = (cfg: BattleConfig, ai = false) => { SIM.init(cfg); SIM.setAI(0, ai); SIM.setAI(1, ai); SIM.start(); };
const run = (seconds: number) => { while (!SIM.S.over && SIM.S.t < seconds) SIM.step(); };
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** The starting list of `A`, every unit with the kit, turned round for the north side if `north`. */
const list = (A: ArmySpec, kit?: Kit, north = false): ArmySpec => ({ ...A, units: A.units.map(u => ({ ...u, ...(north && { x: -u.x, z: -u.z }), ...(kit && { kit }) })) });

describe('what a kit does (#359)', () => {
  it('no kit, or an empty one, changes no number', () => {
    for (const t of Object.values(T)) for (const kit of [undefined, {}]) expect(outfit(t, kit)).toEqual({ hit: 1, shot: 1, hurt: 1, val: t.val });
  });
  it('armor helps whoever wears little much more than whoever wears plate, and everybody a little', () => {
    const stops = (t: string) => 1 - outfit(T[t]!, ARMOR).hurt;
    expect(stops('ta_levy')).toBeGreaterThan(stops('heavy')); expect(stops('heavy')).toBeGreaterThan(stops('al_axe'));
    expect(stops('ta_levy')).toBeGreaterThan(2.5 * stops('al_kiln'));
    for (const t of Object.keys(T).filter(t => !T[t]!.elite)) { expect(stops(t)).toBeGreaterThanOrEqual(KIT_LEAST - 1e-9); expect(stops(t)).toBeLessThan(0.2); }
  });
  it('arms change only blows and missiles dealt, armor only those received, and both are the two together', () => {
    for (const t of Object.values(T).filter(t => !t.elite)) { // an elite takes none: elites.test.ts
      const a = outfit(t, ARMS), m = outfit(t, ARMOR), b = outfit(t, BOTH);
      expect(a.hurt).toBe(1); expect(a.hit).toBe(1 + KIT_ARMS); expect([m.hit, m.shot]).toEqual([1, 1]);
      expect([b.hit, b.shot, b.hurt]).toEqual([a.hit, a.shot, m.hurt]); expect(b.val).toBeCloseTo((a.val * m.val) / t.val, 9);
    }
  });
  it('leaves the type, the men and the pace alone, and Render can read it', () => {
    const march = (kit?: Kit) => {
      begin({ seed: 2, armies: [army(at('heavy', 0, -100, kit)), army(at('archer', 0, 310))] });
      const u = units()[0]!; SIM.orderMove([u], 60, -20, true); run(25); return { hash: SIM.hash().length, x: u.mx, z: u.mz, n: u.n, T: u.T, kit: u.kit };
    };
    const plain = march(), kitted = march(BOTH);
    expect(kitted).toEqual({ ...plain, kit: BOTH }); expect(kitted.T).toBe(T.heavy); expect(plain.kit).toBeUndefined();
  });
  it('the computer and the odds see that a unit with a kit is stronger', () => {
    const str = (kit?: Kit) => { SIM.init({ seed: 1, armies: [army(at('heavy', 0, -60, kit)), army(at('heavy', 0, 60))] }); return SIM.S.str[0] / SIM.S.str[1]; };
    expect(str()).toBe(1); expect(str(ARMS)).toBeGreaterThan(1.05); expect(str(BOTH)).toBeGreaterThan(str(ARMS)); expect(str(BOTH)).toBeLessThan(1.4);
  });
});

describe('battles with kits (#359)', () => {
  it('a battle without a kit is the same with an empty one', () => {
    const go = (kit?: Kit) => { begin({ seed: 4, armies: [list(FACTION_LISTS.basin, kit), list(FACTION_LISTS.southland, kit, true)] }, true); run(120); return SIM.hash(); };
    expect(go({})).toBe(go());
  });

  /** `t` with a kit against the same type without, the computer on both sides, places swapped every other battle: battles won, and the men each lost. */
  const duel = (t: string, kit: Kit | undefined, n: number) => {
    let won = 0, lost = 0, his = 0;
    for (const s of seeds(n)) {
      const me = s % 2, side = (k: number, z: number) => army(at(t, 0, z, k === me ? kit : undefined));
      begin({ seed: (s + 1) >> 1, matchup: true, armies: [side(0, -60), side(1, 60)] }, true); run(600);
      if (SIM.S.winner === me) won++;
      lost += units()[me]!.killed; his += units()[1 - me]!.killed;
    }
    return { won, lost, his };
  };
  it('in an even fight each kit helps, and both help more, but neither makes it a walkover', () => {
    const N = 30, arms = duel('rr_horse', ARMS, N), armor = duel('rr_horse', ARMOR, N), both = duel('rr_horse', BOTH, N);
    console.log(`Citizen Horse against plain ones, ${N} battles: arms`, arms, 'armor', armor, 'both', both);
    for (const x of [arms, armor]) { expect(x.won).toBeGreaterThan(N * 0.5); expect(x.won).toBeLessThan(N); expect(x.lost).toBeLessThan(x.his); }
    expect(both.won).toBeGreaterThanOrEqual(Math.max(arms.won, armor.won)); expect(both.lost / both.his).toBeLessThan(Math.min(arms.lost / arms.his, armor.lost / armor.his));
  }, 60_000);

  /** Men of a standing unit whom missiles kill, summed over the battles. */
  const shot = (by: string, z: number, seconds: number, kits: [Kit?, Kit?], n: number) => seeds(n).reduce((sum, seed) => {
    begin({ seed, matchup: true, armies: [army(at(by, 0, z, kits[0])), army(at('ta_levy', 0, 60, kits[1]))] });
    SIM.setSkirm([units()[0]!], false); run(seconds); return sum + units()[1]!.killed;
  }, 0);
  it('armor stops arrows, better arrowheads bring some of it back, and a javelin goes through half the armor', () => {
    const [plain, armor, arms, both] = [[], [undefined, ARMOR], [ARMS], [ARMS, ARMOR]].map(k => shot('archer', -50, 45, k as [Kit?, Kit?], 30)) as [number, number, number, number];
    const [thrown, stopped] = [shot('skirm', 15, 20, [], 30), shot('skirm', 15, 20, [undefined, ARMOR], 30)];
    console.log('men of Hide Shields killed: arrows', plain, 'on armor', armor, 'better arrows', arms, 'both', both, 'javelins', thrown, 'on armor', stopped);
    const stops = 1 - outfit(T.ta_levy!, ARMOR).hurt;
    expect(armor / plain).toBeGreaterThan(1 - 1.7 * stops); expect(armor / plain).toBeLessThan(1 - 0.4 * stops);
    expect(arms).toBeGreaterThan(plain * 1.04); expect(both).toBeGreaterThan(armor); expect(both).toBeLessThan(arms);
    expect(stopped / thrown).toBeLessThan(1); expect(stopped / thrown).toBeGreaterThan(1 - stops);
  }, 60_000);

  it('a battle with kits repeats after a save, from its order log', () => {
    const cfg: BattleConfig = { seed: 9, armies: [list(FACTION_LISTS.basin, BOTH), { ...list(FACTION_LISTS.southland, undefined, true), units: list(FACTION_LISTS.southland, undefined, true).units.map((u, i) => (i % 2 ? { ...u, kit: i % 3 ? ARMS : ARMOR } : u)) }] };
    begin(cfg, true); run(100);
    const hash = SIM.hash(), ticks = SIM.S.tick, saved = JSON.parse(JSON.stringify({ cfg, log: SIM.S.orderLog })) as { cfg: BattleConfig; log: typeof SIM.S.orderLog };
    SIM.replay(saved.cfg, saved.log, ticks); expect(SIM.hash()).toBe(hash); expect(units().map(u => u.kit)).toEqual(cfg.armies!.flatMap(a => a.units.map(u => u.kit)));
    SIM.replay({ ...saved.cfg, armies: [list(FACTION_LISTS.basin), list(FACTION_LISTS.southland, undefined, true)] }, saved.log, ticks); expect(SIM.hash()).not.toBe(hash);
  }, 60_000);
});
