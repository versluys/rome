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
      expect(66 - u.mz, u.name).toBeGreaterThan(75); expect(66 - u.mz, u.name).toBeLessThan(140); expect(Math.abs(u.a), u.name).toBeLessThan(0.1);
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
    SIM.orderFire!(1); expect(siege().gate.jars).toBe(2); expect(SIM.mayFire!(1)).toBe('empty');
    SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(40, () => siege().gate.eta !== null); run(3);
    (siege().gate as unknown as Gate2).stoneT = 99; const was = killed(0);
    SIM.orderFire!(0); expect(siege().gate.jars).toBe(2); expect(SIM.mayFire!(0)).toBe('down'); expect(SIM.mayFire!(1)).toBe(true);
    SIM.orderFire!(1); expect(SIM.mayFire!(1)).toBe('wait'); SIM.orderFire!(1); expect(siege().gate.jars).toBe(1); run(15);
    expect(killed(0) - was).toBeGreaterThan(2); expect(killed(0) - was).toBeLessThan(25);
    SIM.orderFire!(1); expect(siege().gate.jars).toBe(0); run(10); SIM.orderFire!(1); expect(siege().gate.jars).toBe(0); expect(SIM.mayFire!(1)).toBe('none');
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

describe('the ram', () => {
  const RAM: SiegeSpec = { gate: 600, ram: true }, ram = () => siege().engines[0]!;
  const calm = () => { (siege().gate as unknown as Gate2).stoneT = 1e9; };

  it('stands before a unit of foot, goes where that is set up, and is rolled to the gate, which falls after a minute', () => {
    SIM.init({ seed: 1, walls: CITY, siege: RAM, armies: [army([at('archer', 0, -140), at('heavy', -40, -110), at('heavy', 60, -110)]), army(FAR, true)] });
    const u = units()[1]!; expect(ram().unit).toBe(u.id); expect(ram().z).toBeGreaterThan(u.mz + 5);
    SIM.orderPlace!(u, -20, -100); expect(ram().x).toBeCloseTo(-20); expect(u.soldiers.filter(s => Math.hypot(s.x - ram().x, s.z - ram().z) < 5)).toHaveLength(24);
    SIM.setAI(1, false); SIM.start(); calm();
    expect(SIM.siegeWork!(u, { kind: 'gate' })!.does).toBe('bring'); SIM.orderSiege!([u], { kind: 'gate' });
    let far = 0, last = [ram().x, ram().z]; run(200, () => { far = Math.max(far, Math.hypot(ram().x - last[0]!, ram().z - last[1]!)); last = [ram().x, ram().z]; return ram().state === 'working'; });
    expect(far * 30).toBeLessThan(1.2); expect(ram().crew).toBeGreaterThan(20); const from = SIM.S.t; expect(from).toBeGreaterThan(110); expect(from).toBeLessThan(180);
    expect(u.mz).toBeLessThan(56);
    run(100, () => siege().gate.state === 'down'); expect(SIM.S.t - from).toBeGreaterThan(50); expect(SIM.S.t - from).toBeLessThan(75);
    expect(ram().state).toBe('done'); expect(ram().unit).toBeNull();
  });

  it('goes to a unit with men enough and not to the nearest one, at the start, for the computer and when several are sent', () => {
    const them = [at('heavy', 0, 280, 20)], first = (us: ReturnType<typeof at>[], ai: [boolean, boolean] = [false, false]) => { begin(us, them, RAM, 1, ai); calm(); return units().findIndex(u => u.id === ram().unit); };
    // the remnant stands in the middle, then shooters, then the unit it belongs to
    expect(first([at('heavy', 0, -110, 24), at('archer', 25, -110), at('heavy', 90, -110)])).toBe(2);
    expect(first([at('archer', 0, -110), at('heavy', 60, -110, 24)])).toBe(1);
    expect(first([at('heavy', 0, -110, 12), at('heavy', 60, -110, 30)])).toBe(1);
    // of two that are fit the nearest, as before
    expect(first([at('heavy', 70, -110), at('heavy', 30, -110, 45)])).toBe(1);
    // several are sent to take it up
    first([at('heavy', 60, -46, 24), at('heavy', 60, -60), at('heavy', 200, -60)]); const [small, big, far] = units();
    SIM.orderDrop!([big!]); SIM.orderSiege!([small!, big!, far!], { kind: 'engine', id: 0 }); expect([small, big, far].map(u => u!.order.does)).toEqual([undefined, 'take', undefined]);
    // the computer's crew is worn down: the next is fit too, though the remnant stands nearer
    first([at('heavy', 0, -110), at('heavy', 30, -110, 24), at('heavy', 110, -110)], [true, false]); run(5); const [a, b, c] = units(); expect(ram().unit).toBe(a!.id);
    a!.soldiers.slice(0, 60).forEach(s => { (s as { alive: boolean }).alive = false; }); (a as unknown as { n: number }).n = 20;
    run(60, () => ram().unit !== a!.id && ram().unit !== null); expect(ram().unit).toBe(c!.id); expect(b!.n).toBe(24);
  });

  it('is left where it stands, taken up by another unit, and goes along when its unit walks', () => {
    begin([at('heavy', 0, -60), at('rr_marine', 50, -60)], FAR, RAM); calm();
    const [a, b] = units(), other = ram().unit === a!.id ? b! : a!, first = ram().unit === a!.id ? a! : b!;
    SIM.orderMove([first], first.mx, 0, true); run(80);
    expect(Math.hypot(ram().x - first.mx, ram().z - first.mz)).toBeLessThan(16); expect(ram().z).toBeGreaterThan(-10);
    SIM.orderDrop!([first]); run(1); const spot = [ram().x, ram().z]; expect(ram().state).toBe('idle'); expect(ram().unit).toBeNull();
    SIM.orderMove([first], -100, -100, true); run(15); expect([ram().x, ram().z]).toEqual(spot);
    expect(SIM.siegeWork!(other, { kind: 'engine', id: 0 })!.does).toBe('take'); SIM.orderSiege!([other], { kind: 'engine', id: 0 }); run(60, () => ram().unit !== null); expect(ram().unit).toBe(other.id);
    run(150, () => ram().state === 'working'); expect(ram().state).toBe('working'); // it goes on to the gate by itself
    SIM.orderAttack([other], units()[2]!); run(1); expect(ram().unit).toBeNull();
  });

  it('burns when a jar hits it: men beside it put the fire out, and without them it is lost', () => {
    const [has, none] = [true, false].map(men => {
      begin([at('heavy', 0, 30)], FAR, RAM); calm(); SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(120, () => ram().state === 'working'); run(2);
      SIM.orderFire!(1); run(1.5); expect(ram().fire).toBeGreaterThan(30); expect(ram().fire).toBeLessThan(63);
      if (!men) SIM.orderMove([units()[0]!], 0, -100, true); if (!men) SIM.orderDrop!([units()[0]!]); if (!men) SIM.orderMove([units()[0]!], 0, -100, true);
      run(20); const left = ram().strength; run(60); return [left, ram().state] as const;
    });
    expect(has![0]).toBeGreaterThan(350); expect(has![1]).not.toBe('burned'); expect(none![1]).toBe('burned');
    expect(SIM.siegeWork!(units()[0]!, { kind: 'engine', id: 0 })).toBeNull();
  });

  it('a sally sets fire to a ram that nobody guards', () => {
    begin([at('heavy', 0, 10, 30), at('heavy', 0, -280, 30)], [at('rr_horse', 0, 110), at('heavy', 0, 280, 20)], RAM); calm(); SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(90, () => ram().state === 'working');
    expect(SIM.siegeWork!(units()[2]!, { kind: 'engine', id: 0 })!.does).toBe('sally');
    SIM.orderSiege!([units()[2]!], { kind: 'engine', id: 0 }); run(150, () => ram().state === 'burned'); expect(ram().state).toBe('burned');
    run(90); expect(units()[2]!.mz).toBeGreaterThan(80); expect(siege().gate.state).toBe('shut');
  });

  it('stands still while a sally is among its crew, and works on as soon as some of them are free, though the fight goes on in the door', () => {
    begin([at('heavy', 0, 10), at('heavy', 40, -20)], [at('al_palm', 0, 110), at('heavy', 0, 90)], { gate: 1500, ram: true }); calm(); SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(120, () => ram().state === 'working');
    SIM.orderSiege!([units()[2]!], { kind: 'gate' }); let stopped = 0, on = 0, was = siege().gate.strength;
    run(70, () => { const now = siege().gate.strength; if (units()[0]!.engaged) { if (ram().crew < 8 && now === was) stopped++; if (ram().crew >= 8 && now < was) on++; } was = now; return false; });
    expect(stopped).toBeGreaterThan(300); expect(on).toBeGreaterThan(60); // the sally goes home when it is down to seven men in ten
  });
});

describe('sappers', () => {
  const ROOF: SiegeSpec = { gate: 600, roof: true }, roof = () => siege().engines[0]!;
  /** Digs from the start; `them` stand inside. */
  const digging = (them = FAR) => { begin([at('heavy', -40, 0), at('heavy', 200, -250)], them, ROOF); SIM.orderSiege!([units()[0]!], { kind: 'wall', x: -60, z: 66 }); run(60, () => !!roof().tunnel); };

  it('stop 40 m before the wall, dig to it, wait for the fire, and the wall falls a minute after that', () => {
    begin([at('heavy', -40, 0), at('heavy', 200, -250)], FAR, ROOF);
    const u = units()[0]!, w = SIM.siegeWork!(u, { kind: 'wall', x: -60, z: 66 })!; expect(w.does).toBe('bring'); expect(w.eta!).toBeGreaterThan(300); expect(w.eta!).toBeLessThan(460);
    expect(SIM.siegeWork!(units()[1]!, { kind: 'wall', x: -60, z: 66 })).toBeNull(); expect(SIM.siegeWork!(u, { kind: 'wall', x: 0, z: -200 })).toBeNull();
    SIM.orderSiege!([u], { kind: 'wall', x: -60, z: 66 }); run(60, () => !!roof().tunnel);
    expect(roof().z).toBeCloseTo(26, 0); expect(roof().x).toBeCloseTo(-40, 0); expect(roof().tunnel!.tx).toBeCloseTo(-60, 0);
    const from = SIM.S.t; run(0.1); SIM.orderLight!(0); expect(roof().state).toBe('working');
    run(500, () => roof().state === 'ready'); expect(SIM.S.t - from).toBeGreaterThan(270); expect(SIM.S.t - from).toBeLessThan(340); expect(roof().tunnel!.heard).toBe(false);
    run(30); expect(siege().breaches).toHaveLength(0);
    SIM.orderLight!(0); expect(roof().state).toBe('lit'); expect(roof().unit).toBeNull(); const lit = SIM.S.t;
    run(90, () => siege().breaches.length > 0); expect(SIM.S.t - lit).toBeCloseTo(60, 0); expect(siege().breaches[0]).toMatchObject({ by: 'sappers', width: 14 }); expect(roof().state).toBe('done');
  });

  it('are heard by a unit that stands at the right place, and dig half as fast while it stays', () => {
    digging([at('heavy', -60, 78), at('heavy', 0, 280, 20)]);
    run(120); expect(roof().tunnel!.dug).toBeLessThan(0.5); expect(roof().tunnel!.heard).toBe(false);
    run(100, () => roof().tunnel!.heard); expect(roof().tunnel!.heard).toBe(true); run(1); expect(roof().tunnel!.countered).toBe(true);
    const was = roof().tunnel!.dug; run(20); const slow = roof().tunnel!.dug - was;
    SIM.orderMove([units()[2]!], 60, 150, true); run(12); expect(roof().tunnel!.countered).toBe(false); const then = roof().tunnel!.dug; run(20); expect((roof().tunnel!.dug - then) / slow).toBeCloseTo(2, 1);
  });

  it('leave a tunnel that waits, and lose it when the roof burns before the props do', () => {
    digging(); run(60); const dug = roof().tunnel!.dug; expect(dug).toBeGreaterThan(0.1);
    SIM.orderMove([units()[0]!], -100, -80, true); run(20); expect(roof().unit).toBeNull(); expect(roof().state).toBe('idle'); expect(roof().tunnel!.dug).toBeCloseTo(dug, 1);
    SIM.orderSiege!([units()[1]!], { kind: 'engine', id: 0 }); run(240, () => roof().state === 'working'); expect(roof().unit).toBe(1); run(20); expect(roof().tunnel!.dug).toBeGreaterThan(dug);
    (roof() as { strength: number }).strength = 0.1; (roof() as { fire: number }).fire = 1; run(1);
    expect(roof().state).toBe('burned'); expect(roof().tunnel).toBeUndefined();
  });
});

describe('the computer in a siege', () => {
  const ATT = [at('rr_legate', 0, -160), at('heavy', -52, -110), at('heavy', 0, -110), at('heavy', 52, -110), at('rr_marine', -104, -110), at('rr_horse', 106, -120), at('archer', -34, -140), at('archer', 34, -140)];
  const DEF = [at('al_palm', -60, 84), at('al_quarry', 0, 84), at('al_axe', 60, 84), at('al_shade', 0, 114), at('ta_dust', 0, 144)];
  it.each([['axes', { gate: 300 }], ['a ram', { gate: 600, ram: true }], ['a ram and a hole', { gate: 600, ram: true, trial: true }], ['sappers', { gate: 600, roof: true }], ['both', { gate: 600, ram: true, roof: true }]] as [string, SiegeSpec][])('ends the battle with %s', (name, spec) => {
    begin(ATT, DEF, spec, 3, [true, true]); let still = 0, most = 0, two = false;
    run(1800, () => {
      if (spec.trial && SIM.S.t > 200 && !siege().breaches.length) SIM.orderBreach!(-55, 66);
      if (SIM.S.tick % 30 === 0) { const Z = siege(), busy = Z.gate.eta !== null || Z.engines.some(e => ['rolling', 'working', 'lit'].includes(e.state)) || units().some(u => u.engaged || u.moving); still = busy ? 0 : still + 1; most = Math.max(most, still); two ||= units().some(u => u.side === 0 && u.mz > 72 && Math.abs(u.mx + 55) < 12); }
      return false;
    });
    expect(SIM.S.over).toBe(true); expect(most).toBeLessThan(40); expect(siege().gate.jars).toBeLessThan(2);
    if (name === 'a ram') { expect(siege().gate.state).toBe('down'); expect(SIM.S.t).toBeLessThan(1200); }
    if (spec.trial) expect(two).toBe(true);
  }, 60_000);

  it('does not wait for ever for a ram that nobody can roll: riders take the axes', () => {
    begin([at('rr_horse', -40, -80), at('rr_horse', 40, -80)], [at('rr_horse', -30, 90), at('rr_horse', 30, 90)], { gate: 600, ram: true, roof: true }, 9, [true, true]);
    run(1200); expect(SIM.S.over).toBe(true);
  }, 30_000);

  it('holds both ways when there is a hole: foot of his stands behind each', () => {
    begin([at('heavy', -80, -60), at('heavy', -40, -60), at('heavy', 40, -60), at('heavy', 0, -60)], DEF, { gate: 600, trial: true }, 3, [false, true]);
    run(5); SIM.orderBreach!(-55, 66); SIM.orderMove(units().slice(0, 2), -55, 45, true); (siege().gate as { strength: number }).strength = 0; SIM.orderMove(units().slice(2, 4), 0, 30, true);
    run(35); const foot = units().filter(u => u.side === 1 && u.T.cls === 'inf'), near = (x: number) => foot.filter(u => Math.hypot(u.mx - x, u.mz - 66) < 40 && Math.abs(u.mx - x) < Math.abs(u.mx + 55 - x)).length;
    expect(near(-55)).toBeGreaterThan(0); expect(near(0)).toBeGreaterThan(0);
  });

  it('does not know where the sappers dig before it has heard them or seen the smoke', () => {
    // the same battle twice, the tunnel to the left and to the right of the same roof: until it is heard the garrison does the very same
    const seen = [-1, 1].map(sd => {
      begin([at('heavy', 0, -40), at('heavy', 0, -100), at('heavy', 60, -100)], DEF.slice(0, 4), { gate: 6000, roof: true }, 5, [false, true]);
      SIM.orderSiege!([units()[0]!], { kind: 'wall', x: 55, z: 66 }); run(60, () => !!siege().engines[0]!.tunnel);
      const T = siege().engines[0]!.tunnel as unknown as { tx: number; dug: number }; T.tx = siege().engines[0]!.x + sd * 25;
      const at0: string[] = []; run(400, () => { const e = siege().engines[0]!; if (SIM.S.tick % 60 === 0 && !e.tunnel!.heard && e.tunnel!.dug < 0.5) at0.push(units().filter(u => u.side === 1).map(u => `${u.mx.toFixed(0)},${u.mz.toFixed(0)}`).join(' ')); return e.tunnel!.heard || e.state === 'ready'; });
      return at0;
    });
    const n = Math.min(seen[0]!.length, seen[1]!.length); expect(n).toBeGreaterThan(20); expect(seen[0]!.slice(0, n)).toEqual(seen[1]!.slice(0, n));
  });
});

// What the first play-through found: each of these stood still, or looked wrong.
describe('a siege does not stand still', () => {
  const RAM: SiegeSpec = { gate: 600, ram: true }, engine = () => siege().engines[0]!, calm = () => { (siege().gate as unknown as Gate2).stoneT = 1e9; };
  /** The armies of the battle page's siege. */
  const page = (seed: number, spec: SiegeSpec, ai: [boolean, boolean]) => {
    const [a, b] = SIM.ARMIES; SIM.init({ seed, walls: CITY, siege: spec, armies: [a!, { ...b!, stand: true, units: b!.units.filter(u => !['Torcbearers', 'Clan Archers II'].includes(u.n)) }] });
    SIM.setAI(0, ai[0]); SIM.setAI(1, ai[1]); SIM.start();
  };

  it('riders come home from a sally though men of the enemy stand near, the door shuts, and the sappers dig on meanwhile', () => {
    page(6, { gate: 600, roof: true }, [false, true]); run(1);
    const sappers = units().find(u => u.tow)!, riders = units().find(u => u.T.cls === 'cav' && u.side === 1)!; SIM.orderSiege!([sappers], { kind: 'wall', x: 52, z: 66 });
    let out = 0, open = 0, dug = 0, inFight = 0;
    run(330, () => {
      const now = engine().tunnel?.dug ?? 0; if (sappers.engaged && now > dug) inFight++; dug = now;
      if (riders.mz < 66) out++; if (siege().gate.state === 'door') open++; return false;
    });
    expect(out).toBeGreaterThan(30); expect(out / 30).toBeLessThan(110); expect(open / 30).toBeLessThan(150);
    expect(inFight).toBeGreaterThan(30); expect(engine().tunnel!.dug).toBeGreaterThan(0.5);
  }, 60_000);

  it.each([['the attacker', 0], ['the holder', 1]] as const)('ends though %s only waits', (_, idle) => {
    const FEW = [at('rr_legate', 0, -160), at('heavy', -30, -110), at('heavy', 30, -110), at('skirm', 0, -80)], INSIDE = [at('al_palm', -30, 90), at('al_axe', 30, 90), at('skirm', 0, 110)];
    begin(FEW, INSIDE, { gate: 300 }, 4, [idle !== 0, idle !== 1]);
    if (!idle) { run(200); expect(units().filter(u => u.side === 1).every(u => u.mz > 60)).toBe(true); }
    run(1800); expect(SIM.S.over).toBe(true);
  }, 60_000);

  it('the door shuts though the crew of the ram stands right before it and the garrison right behind it', () => {
    begin([at('heavy', 0, 20)], [at('al_palm', 0, 76), at('heavy', 0, 280, 20)], RAM); calm(); SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(120, () => engine().state === 'working'); run(2);
    const crew = units()[0]!.soldiers.filter(s => Math.abs(s.z - 66) < 3).length; expect(crew).toBeGreaterThan(0);
    const g = siege().gate as unknown as { state: string; doorT: number }; g.state = 'door'; g.doorT = SIM.S.t; run(4); expect(g.state).toBe('shut');
  });

  it('when the gate falls the units that worked at it go in, one that holds stays, and nobody goes in alone', () => {
    const rest = [at('heavy', 90, -20), at('heavy', 0, -250)];
    begin([at('heavy', -20, 20), at('heavy', 20, 10), ...rest], FAR, { gate: 60 }); calm(); const [a, b, hold] = units();
    SIM.orderSiege!([a!, b!], { kind: 'gate' }); run(200, () => siege().gate.state === 'down'); expect(siege().gate.state).toBe('down'); const stood = hold!.mz;
    run(60); expect(a!.mz).toBeGreaterThan(75); expect(b!.mz).toBeGreaterThan(75); expect(hold!.mz).toBeCloseTo(stood, 0);
    begin([at('heavy', -20, 20), ...rest], FAR, { gate: 60 }); calm(); SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(200, () => siege().gate.state === 'down'); run(30);
    expect(siege().gate.state).toBe('down'); expect(units()[0]!.mz).toBeLessThan(66);
  });

  it('the computer does not let the ram stand about while its sappers dig', () => {
    page(5, { gate: 600, ram: true, roof: true }, [true, true]); const [ram, roof] = siege().engines; run(120);
    expect(ram!.kind).toBe('ram'); expect(66 - ram!.z).toBeLessThan(45); expect(roof!.z).toBeGreaterThan(0);
    run(200, () => siege().gate.state === 'down'); expect(siege().gate.state).toBe('down'); expect(roof!.tunnel!.dug).toBeGreaterThan(0.2);
  }, 60_000);

  it('nobody but its crew walks through the ram, and a unit that is sent past it gets past', () => {
    begin([at('heavy', 0, -40), at('rr_marine', 80, -40)], FAR, RAM); calm(); const [a, b] = units(), has = engine().unit === a!.id ? a! : b!, other = has === a ? b! : a!;
    SIM.orderDrop!([has]); SIM.orderMove([has], -120, -100, true); const e = engine(); SIM.orderMove([other], e.x, e.z - 35, true); run(60);
    SIM.orderMove([other], e.x, e.z + 40, true); let within = 0; // straight over it
    run(70, () => { for (const s of SIM.S.soldiers) if (s.alive && !s.job && Math.hypot(s.x - e.x, s.z - e.z) < 1.9) within++; return false; });
    expect(within).toBe(0); expect(other.mz - e.z).toBeGreaterThan(30); for (const s of other.soldiers) expect(Math.hypot(s.x - other.mx, s.z - other.mz)).toBeLessThan(25);
  });

  it('says that a fire is out before it says that the ram burns again', () => {
    begin([at('heavy', 0, 30)], FAR, RAM); calm(); SIM.orderSiege!([units()[0]!], { kind: 'gate' }); run(120, () => engine().state === 'working'); run(2);
    SIM.orderFire!(1); run(20); SIM.orderFire!(1); run(5);
    expect(SIM.S.events.filter(e => ['fire', 'doused'].includes(e.kind)).map(e => e.text)).toEqual(['The ram is on fire!', 'The ram: the fire is out', 'The ram is on fire again!']);
  });
});

describe('what a player\'s units do by themselves', () => {
  const RAM: SiegeSpec = { gate: 600, ram: true }, engine = () => siege().engines[0]!, calm = () => { (siege().gate as unknown as Gate2).stoneT = 1e9; }, fallen = (s = 200) => { run(s, () => siege().gate.state === 'down'); expect(siege().gate.state).toBe('down'); };
  const arrows = (u: Inner) => u.soldiers.reduce((n, s) => n + (s.alive ? (s as unknown as { ammo: number }).ammo : 0), 0), break_ = () => { (siege().gate as { strength: number }).strength = 0; SIM.step(); };

  it.each([[[0, 1, 2]], [[2, 1, 0]]])('the ram\'s unit, a legion and bowmen, sent to the gate in one order (%j): the first two go in when it falls', list => {
    begin([at('heavy', 0, 25), at('heavy', 35, 10), at('archer', 0, -60)], FAR, { gate: 100, ram: true }); calm(); const us = units(), ram = us.find(u => u.tow)!;
    expect(ram).toBe(us[0]); SIM.orderSiege!(list.map(i => us[i]!), { kind: 'gate' }); fallen(); run(50);
    expect(us[0]!.mz).toBeGreaterThan(75); expect(us[1]!.mz).toBeGreaterThan(75); expect(us[2]!.mz).toBeLessThan(0);
  });

  it.each([['beyond the gate', 110], ['to the gate itself', 66]])('riders sent %s wait out of bowshot, come up before it falls, and then ride in', (_, z) => {
    begin([at('heavy', 0, 20), at('rr_horse', 60, -40)], [at('archer', 0, 110), at('archer', 60, 110), at('heavy', 0, 280, 20)], { gate: 300 }); calm(); const [a, horse] = units();
    SIM.orderSiege!([a!], { kind: 'gate' }); SIM.orderMove([horse!], 0, z, false); run(90); expect(66 - horse!.mz).toBeGreaterThan(75); expect(horse!.n).toBeGreaterThan(horse!.start * 0.9);
    fallen(); expect(66 - horse!.mz).toBeLessThan(55); run(25); expect(horse!.mz).toBeGreaterThan(75);
  });

  it('nobody goes in alone by the small door that stands open for a sally', () => {
    begin([at('rr_horse', 0, 20)], [at('al_palm', 0, 110), at('heavy', 0, 280, 20)], { gate: 600, trial: true }); calm(); const horse = units()[0]!, g = siege().gate as unknown as { state: string; doorT: number }; let inside = 0;
    g.state = 'door'; g.doorT = SIM.S.t; SIM.orderBreach!(-110, 66); expect((SIM.S.nav as Ways).gates[0]!.shut).toBeFalsy(); // the ways are worked out again when a wall falls, now with the door open
    SIM.orderMove([horse], 0, 120, true); run(40, () => { g.doorT = SIM.S.t; for (const s of horse.soldiers) if (s.alive && s.z > 66.5 && Math.abs(s.x) < 15) inside++; return false; });
    expect(inside).toBe(0); expect(horse.n).toBe(horse.start);
  });

  it('bowmen sent to the gate keep their arrows until their friends are there, and then keep the watch down', () => {
    begin([at('archer', 0, -50), at('heavy', 0, -120)], FAR); const [bows, a] = units(); SIM.orderSiege!([bows!], { kind: 'gate' }); const full = arrows(bows!); run(100); expect(arrows(bows!)).toBe(full);
    SIM.orderSiege!([a!], { kind: 'gate' }); run(150, () => siege().gate.eta !== null); run(5); let up = 0; run(60, () => { if (siege().gate.watch) up++; return false; });
    expect(up / 30).toBeLessThan(15); expect(arrows(bows!)).toBeGreaterThan(full * 0.5);
  });

  it('foot that is sent at an enemy inside runs to the broken gate', () => {
    begin([at('heavy', 0, -20)], [at('al_palm', 0, 130)]); break_(); SIM.orderAttack([units()[0]!], units()[1]!); run(25); expect(units()[0]!.mz).toBeGreaterThan(50);
  });

  it('the garrison goes at an enemy who has come in near it, but not a unit that is far off, told to halt or to guard', () => {
    begin([at('heavy', 0, 40), at('heavy', 0, 10)], [at('al_palm', 0, 130), at('al_palm', -110, 190), at('al_palm', 34, 128), at('al_palm', -34, 128), at('heavy', 0, 290, 20)]); break_();
    const [a, b, near, far, halted, guards] = units(); SIM.orderHalt([halted!]); SIM.setGuard([guards!], true); SIM.orderMove([a!, b!], 0, 90, true); let went = false;
    run(14, () => { went ||= near!.order.kind === 'attack'; for (const u of [far!, halted!, guards!]) expect(u.order.kind).toBe('hold'); return false; });
    expect(went).toBe(true); expect(far!.mz).toBeGreaterThan(180);
  });

  it('a sally waits behind the door while the ram is far out, and turns back when it is being cut down', () => {
    begin([at('heavy', 0, -60), at('heavy', -45, 5), at('heavy', 45, 5), at('heavy', 0, -90)], [at('rr_horse', 0, 110), at('heavy', 0, 280, 20)], RAM); const riders = units()[4]!, ram = units().find(u => u.tow)!; if (ram !== units()[0]) SIM.orderSiege!([units()[0]!], { kind: 'engine', id: 0 });
    expect(SIM.siegeWork!(riders, { kind: 'engine', id: 0 })).toEqual({ does: 'sally', eta: null, waits: true });
    SIM.orderSiege!([riders], { kind: 'engine', id: 0 }); run(25); expect(riders.order.does).toBe('sally'); expect(riders.mz).toBeGreaterThan(66); expect(siege().gate.state).toBe('shut');
    SIM.orderSiege!([units()[0]!], { kind: 'gate' }); let out = 0; run(170, () => { if (riders.mz < 60 && !out) expect(SIM.siegeWork!(riders, { kind: 'engine', id: 0 })).not.toHaveProperty('waits'); if (riders.mz < 60 && !out++) SIM.orderAttack([units()[1]!, units()[2]!], riders); if (riders.order.kind === 'move') SIM.orderHalt([units()[1]!, units()[2]!]); return false; }); // nobody hunts them to the door
    expect(out).toBeGreaterThan(30); expect(riders.mz).toBeGreaterThan(66); expect(riders.n).toBeGreaterThan(10);
  });

  it('the time an engine still rolls is counted to where its unit was sent', () => {
    begin([at('heavy', 0, -160)], FAR, RAM); SIM.orderMove([units()[0]!], 60, -20, false); run(8); const from = SIM.S.t, said = engine().eta!; let least = 1e9;
    run(300, () => { if (engine().eta !== null && SIM.S.t < from + 60) least = Math.min(least, engine().eta!); return engine().state === 'idle'; });
    const took = SIM.S.t - from; expect(said / took).toBeGreaterThan(0.85); expect(said / took).toBeLessThan(1.15); expect(least).toBeGreaterThan(said - 75);
  });

  it('what is promised for a tunnel is kept when nobody disturbs it, and the attacker hears when they dig against him', () => {
    begin([at('heavy', -40, -60)], [at('heavy', 0, 280, 20), at('al_palm', 60, 200)], { gate: 600, roof: true }); const [a, , ear] = units(), wall = { kind: 'wall', x: -55, z: 60 } as const, said = SIM.siegeWork!(a!, wall)!.eta!;
    SIM.orderSiege!([a!], wall); run(600, () => { if (engine().state === 'ready') SIM.orderLight!(0); return !!siege().breaches.length; }); expect(SIM.S.t / said).toBeGreaterThan(0.9); expect(SIM.S.t / said).toBeLessThan(1.1);
    begin([at('heavy', -40, -60)], [at('heavy', 0, 280, 20), at('al_palm', 60, 200)], { gate: 600, roof: true }); const [c, , d] = units(); SIM.orderSiege!([c!], wall); run(300, () => !!engine().tunnel && engine().tunnel!.dug > 0.4); const T = engine().tunnel!; void ear;
    SIM.orderMove([d!], T.tx, T.tz + 8, true); run(150, () => engine().tunnel!.countered); expect(engine().tunnel!.countered).toBe(true);
    run(20); expect(SIM.S.events.filter(e => e.kind === 'heard' && e.side === 0).map(e => e.text)).toEqual(['They dig against the sappers']);
  });
});

it('a siege with every order plays again exactly from its log', () => {
  const cfg = begin([at('heavy', -30, -20), at('heavy', 40, -20), at('archer', 0, -60), at('rr_marine', -80, -20)], [at('rr_horse', 0, 120), at('al_palm', -30, 100), at('archer', 0, 150)], { gate: 300, ram: true, roof: true, trial: true }, 7);
  const [a, b, bows, c, horse, palm] = units() as [Inner, Inner, Inner, Inner, Inner, Inner];
  const plan: Record<number, () => void> = { 1: () => SIM.orderSiege!([a, b, bows], { kind: 'gate' }), 40: () => SIM.orderFire!(1), 45: () => SIM.orderSiege!([horse], { kind: 'engine', id: 0 }), 50: () => SIM.orderDrop!([a, b]), 60: () => SIM.orderSiege!([c], { kind: 'engine', id: 0 }), 75: () => SIM.orderBreach!(-70, 66), 80: () => SIM.orderMove([a], -70, 110, true), 90: () => SIM.orderMove([palm], -70, 90, true) };
  for (let i = 0; i < 150 * 30; i++) { if (i % 30 === 0) plan[i / 30]?.(); SIM.step(); }
  const end = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
  expect(log.length).toBeGreaterThan(10); expect(siege().breaches).toHaveLength(1);
  SIM.replay(cfg, JSON.parse(JSON.stringify(log)) as typeof log, ticks); expect(SIM.hash()).toBe(end);
});
