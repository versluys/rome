// A city with a shut gate (issue #373): the gate and the axes, and a hole in the wall. The rules are in src/sim/siege.ts, the numbers in docs/sim-spec.md, "Sieges".
import { describe, expect, it } from 'vitest';
import { battleWalls } from '../../src/campaign/battles';
import type { ArmySpec, BattleConfig, SiegeSpec, Unit, Wall } from '../../src/shared/battle';
import type { CampaignState } from '../../src/shared/campaign';
import { SIM } from '../../src/sim';

interface Inner extends Unit { a: number; engaged: boolean; moving: boolean; curFiles: number; order: { kind: string; does?: string }; gate: { k: number } | null }
interface Gate2 { pin: number; stoneT: number }
interface Ways { gates: { x: number; z: number; width: number; shut?: boolean }[] }
const CITY = battleWalls({ battle: { place: 'capital:x' } } as unknown as CampaignState);
const units = () => SIM.S.units as unknown as Inner[], nav = () => SIM.S.nav as Ways, siege = () => SIM.S.siege!;
const at = (t: string, x: number, z: number, men?: number) => ({ t, n: t, x, z, ...(men !== undefined && { men }) });
const army = (us: ReturnType<typeof at>[], stand = false): ArmySpec => ({ name: 'A', captain: '', stand, units: us });
const FAR = [at('heavy', 0, 280, 20)];
const begin = (us: ReturnType<typeof at>[], them = FAR, spec: SiegeSpec | null = { gate: 600 }, seed = 1, ai: [boolean, boolean] = [false, false], more: Partial<BattleConfig> = {}): BattleConfig => {
  const cfg: BattleConfig = { seed, walls: CITY, armies: [army(us), army(them, true)], ...(spec && { siege: spec }), ...more };
  SIM.init(cfg); SIM.setAI(0, ai[0]); SIM.setAI(1, ai[1]); SIM.start(); return cfg;
};
const run = (seconds: number, until?: () => boolean) => { const end = SIM.S.t + seconds; while (SIM.S.t < end && !SIM.S.over && !until?.()) SIM.step(); };
/** Plain geometry, on purpose not the Sim's own: did a man's step cross one of these lines? */
const cross = (w: Wall, a: readonly number[], b: readonly number[]) => {
  const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return o(w.x1, w.z1, w.x2, w.z2, a[0]!, a[1]!) * o(w.x1, w.z1, w.x2, w.z2, b[0]!, b[1]!) < 0 && o(a[0]!, a[1]!, b[0]!, b[1]!, w.x1, w.z1) * o(a[0]!, a[1]!, b[0]!, b[1]!, w.x2, w.z2) < 0;
};

describe('a shut gate', () => {
  it('stops units that are sent beyond it, in good order, and they go on when it falls', () => {
    begin([at('heavy', -40, -60), at('heavy', 40, -60), at('archer', 0, -90), at('rr_horse', 90, -60)]);
    SIM.orderMove(units().slice(0, 4), 0, 150, false);
    const door: Wall = { x1: -15, z1: 66, x2: 15, z2: 66 }, lines = [...CITY, door]; let was = SIM.S.soldiers.map(s => [s.x, s.z]), crossed = 0;
    run(120, () => { SIM.S.soldiers.forEach((s, i) => { for (const w of lines) if (cross(w, was[i]!, [s.x, s.z])) crossed++; }); was = SIM.S.soldiers.map(s => [s.x, s.z]); return false; });
    expect(crossed).toBe(0);
    const four = units().slice(0, 4);
    for (const u of four) {
      expect(u.order.kind, u.name).toBe('move'); expect(u.moving, u.name).toBe(false);
      expect(66 - u.mz, u.name).toBeGreaterThan(20); expect(66 - u.mz, u.name).toBeLessThan(90); expect(Math.abs(u.a), u.name).toBeLessThan(0.1);
      for (const s of u.soldiers) expect(Math.hypot(s.x - u.mx, s.z - u.mz)).toBeLessThan(25);
      for (const o of four) if (o !== u) expect(Math.hypot(o.mx - u.mx, o.mz - u.mz)).toBeGreaterThan(14);
    }
    (siege().gate as { strength: number }).strength = 0; SIM.step();
    expect(siege().gate.state).toBe('down');
    run(150); for (const u of four) expect(u.mz, u.name).toBeGreaterThan(90);
  });

  it('is cut open with axes in about four minutes, by forty men at a time, and the next unit steps up when the first is worn', () => {
    begin([at('heavy', -30, 20), at('heavy', 30, 0), at('rr_horse', 100, 0)]);
    const [a, b, horse] = units();
    expect(SIM.siegeWork!(horse!, { kind: 'gate' })).toBeNull();
    expect(SIM.siegeWork!(a!, { kind: 'gate' })!.does).toBe('cut'); expect(SIM.siegeWork!(units()[3]!, { kind: 'gate' })).toBeNull();
    SIM.orderSiege!([a!, b!], { kind: 'gate' }); (siege().gate as unknown as Gate2).stoneT = 1e9; // no stones here
    run(60, () => siege().gate.eta !== null); const from = SIM.S.t; run(20);
    expect(siege().gate.eta!).toBeGreaterThan(150);
    expect(b!.mz).toBeLessThan(40);
    for (const s of a!.soldiers.slice(0, 45) as { alive: boolean }[]) s.alive = false;
    a!.soldiers.filter(s => !s.alive).forEach(() => { (a as unknown as { n: number }).n--; });
    run(30); expect(b!.mz).toBeGreaterThan(55);
    run(300, () => siege().gate.state === 'down');
    expect(siege().gate.state).toBe('down'); expect(SIM.S.t - from).toBeGreaterThan(200); expect(SIM.S.t - from).toBeLessThan(330);
    expect(SIM.siegeWork!(b!, { kind: 'gate' })).toBeNull();
  });

  it('riders take the axes only when nobody on foot is left', () => {
    begin([at('rr_horse', 0, 0)]);
    SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(60);
    expect(siege().gate.strength).toBeLessThan(600);
  });
});

describe('a hole in the wall', () => {
  it('is 14 m wide, keeps away from the gate, corners and other holes, and leaves the gate its number', () => {
    begin([at('heavy', -60, 0)], FAR, { gate: 600, trial: true });
    const near = SIM.wallPiece!(-16, 60)!; expect(Math.max(near.x1, near.x2)).toBeCloseTo(-25); expect(Math.hypot(near.x2 - near.x1, near.z2 - near.z1)).toBeCloseTo(14);
    expect(SIM.wallPiece!(0, -100)).toBeNull();
    const corner = SIM.wallPiece!(-129, 60)!; expect(Math.min(corner.x1, corner.x2)).toBeCloseTo(-120);
    SIM.orderBreach!(-60, 62);
    expect(siege().breaches).toHaveLength(1); expect(siege().breaches[0]!.x).toBeCloseTo(-60);
    expect(nav().gates.map(g => [Math.round(g.x), !!g.shut])).toEqual([[0, true], [-60, false]]);
    const next = SIM.wallPiece!(-60, 62)!; expect(Math.min(...[next.x1, next.x2].map(x => Math.abs(x + 60)))).toBeGreaterThanOrEqual(16.9);
    SIM.orderBreach!(80, 66); expect(nav().gates.map(g => Math.round(g.x))).toEqual([0, -60, 80]);
    // a unit goes in by the hole while the gate is still shut, slowly over the rubble
    SIM.orderMove([units()[0]!], -60, 130, false); run(90);
    expect(units()[0]!.mz).toBeGreaterThan(110); expect(siege().gate.state).toBe('shut');
  });
  it('does not open without `trial`, and none of the orders does anything without a siege', () => {
    begin([at('heavy', -60, 0)]); SIM.orderBreach!(-60, 62); expect(siege().breaches).toHaveLength(0);
    begin([at('heavy', -60, 0)], FAR, null); SIM.orderBreach!(-60, 62); SIM.orderSiege!([units()[0]!], { kind: 'gate' });
    expect(SIM.S.siege).toBeUndefined(); expect(SIM.S.walls).toHaveLength(CITY.length); expect(units()[0]!.order.kind).toBe('hold'); expect(SIM.siegeWork!(units()[0]!, { kind: 'gate' })).toBeNull(); expect(SIM.wallPiece!(-60, 62)).toBeNull();
  });
});

const killed = (side: number) => units().filter(u => u.side === side).reduce((n, u) => n + u.killed, 0);

describe('the gate fights back', () => {
  it('stones fall on men under the gate only, and arrows at the watch stop them', () => {
    begin([at('heavy', -10, 30), at('archer', 40, -60), at('heavy', -60, 30)]);
    const [axes, bows] = units();
    SIM.orderSiege!([axes!], { kind: 'gate' }); SIM.setFire([bows!], false); run(70);
    const first = axes!.killed; expect(first).toBeGreaterThan(5); expect(units()[2]!.killed).toBe(0); expect(killed(1)).toBe(0);
    expect(SIM.siegeWork!(bows!, { kind: 'gate' })!.does).toBe('shoot');
    SIM.orderSiege!([bows!], { kind: 'gate' }); run(20); expect(siege().gate.watch).toBe(false);
    const quiet = axes!.killed; run(50); expect(axes!.killed - quiet).toBeLessThan(3); expect(siege().gate.watch).toBe(false);
    SIM.orderHalt([bows!]); run(25); expect(siege().gate.watch).toBe(true);
  });

  it('a jar of fire burns men under the gate, there are two, and none is wasted on empty ground', () => {
    begin([at('heavy', 0, 30)]);
    SIM.orderFire!(1); expect(siege().gate.jars).toBe(2);
    SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(40, () => siege().gate.eta !== null); run(3);
    (siege().gate as unknown as Gate2).stoneT = 99; const was = killed(0);
    SIM.orderFire!(0); expect(siege().gate.jars).toBe(2);
    SIM.orderFire!(1); SIM.orderFire!(1); expect(siege().gate.jars).toBe(1); run(15);
    expect(killed(0) - was).toBeGreaterThan(2); expect(killed(0) - was).toBeLessThan(25);
    SIM.orderFire!(1); expect(siege().gate.jars).toBe(0); run(10); SIM.orderFire!(1); expect(siege().gate.jars).toBe(0);
  });

  it('a sally goes out by the door, the door shuts behind it, and lets it in again', () => {
    begin([at('archer', 0, 20), at('heavy', 0, -200)], [at('rr_horse', 0, 120), at('heavy', 0, 280, 20)]);
    const horse = units()[2]!; SIM.setFire([units()[0]!], false); expect(SIM.siegeWork!(horse, { kind: 'gate' })).toBeNull();
    SIM.orderMove([units()[0]!], 0, 45, true); run(15); expect(SIM.siegeWork!(horse, { kind: 'gate' })!.does).toBe('sally');
    SIM.orderSiege!([horse], { kind: 'gate' });
    const seen: string[] = []; let outside = false, back = false;
    run(220, () => { const s = siege().gate.state; if (seen.at(-1) !== s) seen.push(s); outside ||= horse.soldiers.every(m => !m.alive || m.z < 66); back = outside && horse.soldiers.every(m => !m.alive || m.z > 66); return back && s === 'shut'; });
    expect(outside).toBe(true); expect(back).toBe(true); expect(units()[0]!.killed).toBeGreaterThan(20);
    expect(seen).toEqual(['shut', 'door', 'shut', 'door', 'shut']);
  });

  it('the door does not shut on an enemy who stands in it', () => {
    begin([at('heavy', 0, 38)], [at('rr_horse', 0, 100), at('heavy', 0, 280, 20)]);
    SIM.orderSiege!([units()[1]!], { kind: 'gate' }); run(20, () => siege().gate.state === 'door'); expect(siege().gate.state).toBe('door');
    SIM.orderMove([units()[0]!], 0, 66, true); run(60, () => units()[0]!.soldiers.some(s => s.alive && Math.abs(s.z - 66) < 1.5));
    let shut = 0; run(40, () => { if (siege().gate.state === 'shut' && units().some(u => u.soldiers.some(s => s.alive && Math.abs(s.z - 66) < 1.4 && Math.abs(s.x) < 15))) shut++; return false; });
    expect(shut).toBe(0);
  });
});
