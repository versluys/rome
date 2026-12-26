// Setting up before the battle starts (issue #124): zones, placeAt and orderPlace. A unit stands where it is put at
// once, men and all, never outside its zone or on closed ground, and the battle replays exactly from its order log.
import { describe, expect, it } from 'vitest';
import type { ArmySpec, BattleConfig, DeployZone, Ground, StampedOrder, Unit, Wall } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { formationSlot } from '../../src/sim/battle';
import { spot, type Body } from '../../src/sim/deploy';
import { readGround } from '../../src/sim/ground';

interface Inner extends Unit { a: number; ta: number; cx: number; cz: number; homeX: number; homeZ: number; high: number; files: number; curFiles: number; slim: number; wade: number; engaged: boolean; order: { kind: string } }
const units = (side?: number) => (SIM.S.units as unknown as Inner[]).filter(u => side === undefined || u.side === side);
const named = (n: string) => units().find(u => u.name === n)!;
const zone = (u: Unit): DeployZone => SIM.S.zones![u.side];
const place = (u: Unit, x: number, z: number, facing?: number, files?: number) => SIM.orderPlace!(u, x, z, facing, files);
const placeAt = (u: Unit, x: number, z: number, facing?: number) => SIM.placeAt!(u, x, z, facing);
const run = (seconds: number) => { const end = SIM.S.t + seconds; while (!SIM.S.over && SIM.S.t < end) SIM.step(); };
const men = () => SIM.S.soldiers.map(s => [s.x, s.z]);
const saved = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const make = (h: (x: number, z: number) => number, wet?: (x: number, z: number) => number): Ground => {
  const n = 129, height: number[] = [], water: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * 5 - 320, z = 320 - j * 5; height.push(Math.round(h(x, z) * 100)); water.push(wet ? wet(x, z) : 0); }
  return { n, cell: 5, height, ...(wet && { water }) };
};
/** A steep hill round (-150, -150) and a lake round (100, -200), both in the zone of side 0. */
const ROUGH = make((x, z) => 40 * Math.max(0, 1 - Math.hypot(x + 150, z + 150) / 60), (x, z) => (Math.hypot(x - 100, z + 200) < 40 ? 2 : 0));
/** Half of a city wall as the campaign has it, mirrored: a gate of 30 m in the south. */
const EAST = [[15, 66], [130, 66], [200, 136], [200, 320]] as const;
const CITY: Wall[] = [1, -1].flatMap(m => [0, 1, 2].map(i => ({ x1: m * EAST[i]![0], z1: EAST[i]![1], x2: m * EAST[i + 1]![0], z2: EAST[i + 1]![1] })));
const inCity = (x: number, z: number) => z > 66 && Math.abs(x) < Math.min(200, z + 64);
const garrison: ArmySpec = { name: 'Garrison', captain: '', stand: true, units: [['warband', -40, 85], ['warband', 40, 85], ['archer', 0, 115], ['hc_riders', 0, 140]].map(([t, x, z]) => ({ t: t as string, n: `${t} ${x}`, x: x as number, z: z as number })) };
const SIEGE: BattleConfig = { seed: 4, walls: CITY, armies: [SIM.ARMIES[0]!, garrison] };
/** Points all over the field and outside it, and facings, always the same ones. */
const tries = Array.from({ length: 120 }, (_, i) => [-340 + (i * 7919) % 680, -340 + (i * 104729) % 680, i * 0.37] as const);

describe('the zones', () => {
  it.each([['open field', {}], ['real ground', { ground: ROUGH }]] as [string, BattleConfig][])('%s: two equal halves that hold both default armies, out of bowshot of each other', (_, cfg) => {
    SIM.init({ seed: 1, ...cfg });
    const [a, b] = SIM.S.zones!;
    expect(a).toEqual({ x1: -300, z1: -300, x2: 300, z2: -75 }); expect(b).toEqual({ x1: -300, z1: 75, x2: 300, z2: 300 });
    for (const army of SIM.ARMIES.entries()) for (const u of army[1].units) { const z = SIM.S.zones![army[0]]!; expect(u.x).toBeGreaterThan(z.x1); expect(u.x).toBeLessThan(z.x2); expect(u.z).toBeGreaterThan(z.z1); expect(u.z).toBeLessThan(z.z2); }
    const bows = units(0).filter(u => u.T.cls === 'archer'), front = Math.min(...units(1).map(u => u.cz));
    for (const u of bows) expect(front - placeAt(u, 0, 100)!.z).toBeGreaterThan(u.T.mis!.range);
  });
  it('move up with an army list that starts nearer to the middle, and stay on their own halves', () => {
    const one = (z: number): ArmySpec => ({ name: 'A', captain: '', units: [{ t: 'heavy', n: 'A', x: 0, z }] });
    SIM.init({ seed: 1, armies: [one(-30), one(40)] });
    const [a, b] = SIM.S.zones!;
    expect(a.z2).toBeGreaterThan(-30); expect(a.z2).toBeLessThan(-20); expect(b.z1).toBe(-a.z2);
    SIM.init({ seed: 1, armies: [one(5), one(5)] });
    expect(SIM.S.zones![0].z2).toBeLessThan(0); expect(SIM.S.zones![1].z1).toBeGreaterThan(0);
  });
  it('with a city wall the defender has all the ground inside, and nobody can be put on the other side', () => {
    SIM.init(SIEGE);
    expect(SIM.S.zones![0]).toEqual({ x1: -300, z1: -300, x2: 300, z2: -75 });
    expect(SIM.S.zones![1]).toEqual({ x1: -195, z1: 70, x2: 195, z2: 300 });
    for (const u of units()) for (const [x, z, a] of tries) { const p = placeAt(u, x, z, a)!; expect(inCity(p.x, p.z), `${u.name} ${p.x} ${p.z}`).toBe(u.side === 1); }
  });
});

describe('placeAt', () => {
  it('gives the point itself where there is room, and the nearest edge of the zone otherwise', () => {
    SIM.init({ seed: 1 });
    const u = named('Legion I');
    expect(placeAt(u, 30, -200)).toEqual({ x: 30, z: -200 });
    const p = placeAt(u, 30, 200)!; expect(p.x).toBe(30); expect(p.z).toBeLessThan(-75); expect(p.z).toBeGreaterThan(-80);
    const side = placeAt(u, 30, 200, Math.PI / 2)!; expect(side.z).toBeLessThan(-85); // turned sideways it needs more room behind the line
    for (const v of units()) expect(placeAt(v, v.cx, v.cz)).toEqual({ x: v.cx, z: v.cz }); // the default places are allowed
  });
  it('changes nothing and rolls no dice, and is null once the battle has started', () => {
    const cfg = { seed: 5, ground: ROUGH }, end = () => { SIM.setAI(0, true); SIM.start(); run(20); return SIM.hash(); };
    SIM.init(cfg); const before = JSON.stringify(SIM.S.units.map(u => { const { soldiers, T, F, ...rest } = u as unknown as Record<string, unknown>; return rest; }), (k, v) => (k === 'capSoldier' ? undefined : v));
    const plain = end();
    SIM.init(cfg);
    for (const u of units()) for (const [x, z, a] of tries) placeAt(u, x, z, a);
    expect(JSON.stringify(SIM.S.units.map(u => { const { soldiers, T, F, ...rest } = u as unknown as Record<string, unknown>; return rest; }), (k, v) => (k === 'capSoldier' ? undefined : v))).toBe(before);
    expect(SIM.S.orderLog).toHaveLength(0);
    expect(end()).toBe(plain);
    expect(placeAt(units()[0]!, 0, -150)).toBeNull();
  });
  it('is null for a point that is no number, and stays put when asked for its own answer', () => {
    SIM.init({ seed: 1, ground: ROUGH });
    expect(placeAt(units()[0]!, NaN, 0)).toBeNull(); expect(placeAt(units()[0]!, 0, Infinity)).toBeNull();
    for (const u of units(0)) for (const [x, z, a] of tries) { const p = placeAt(u, x, z, a)!, q = placeAt(u, p.x, p.z, a)!; expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.01); }
  });
  it('puts a unit into a gap between steep slopes that is narrower than the unit, in the middle of it', () => {
    const ridge = make((x, z) => Math.min(30 * Math.max(0, 1 - Math.abs(z + 150) / 40), 40 * Math.max(0, Math.min(1, (Math.abs(x) - 7) / 40))));
    const land = readGround(ridge, 320, [[-100, -250], [100, 200]])!, b: Body = { side: 0, a: 0, men: 80, files: 20, least: 5, sp: 1.15, rk: 1.35, rad: 0.4 };
    const p = spot(b, 3, -150, { x1: -300, z1: -300, x2: 300, z2: -75 }, land, null, 290)!;
    expect(Math.abs(p[0])).toBeLessThan(4); expect(Math.abs(p[1] + 150)).toBeLessThan(6);
    SIM.init({ seed: 1, ground: ridge }); SIM.setAI(1, false); const u = named('Legion II'), files = u.files;
    place(u, 3, -150); expect(u.files).toBeLessThan(13); expect(u.slim).toBe(files); // it remembers how wide it wants to be
    for (const s of u.soldiers) expect(Math.abs(s.x)).toBeLessThan(8);
    const z = u.cz; SIM.start(); run(10); expect(Math.hypot(u.cx, u.cz - z)).toBeLessThan(4);
    SIM.init({ seed: 1, ground: ridge }); const v = named('Legion II'); place(v, 3, -150); place(v, 200, -250); expect(v.files).toBe(files); expect(v.slim).toBe(0);
  });
  it('is quick enough to call for 20 units at every move of the pointer', () => {
    SIM.init({ seed: 1, ground: ROUGH });
    const us = units(0), t0 = performance.now(); let n = 0;
    for (let k = 0; k < 3; k++) for (const u of us) for (const [x, z, a] of tries) { placeAt(u, x, z, a); n++; }
    const ms = (performance.now() - t0) / n * 20;
    console.log(`placeAt: ${ms.toFixed(3)} ms for 20 units`); expect(ms).toBeLessThan(4);
  });
});

describe('orderPlace', () => {
  it('puts the unit and all its men there at once, facing the right way, and nobody walks afterwards', () => {
    SIM.init({ seed: 2 }); SIM.setAI(1, false);
    const u = named('Legion II'); SIM.orderMove([u], 200, -100, false);
    place(u, -120, -220, 1.2, 16);
    expect([u.cx, u.cz, u.mx, u.mz, u.homeX, u.homeZ]).toEqual([-120, -220, -120, -220, -120, -220]);
    expect([u.a, u.ta, u.files, u.curFiles, u.order.kind]).toEqual([1.2, 1.2, 16, 16, 'hold']);
    expect(u.high).toBe(SIM.H(-120, -220));
    for (const s of u.soldiers) { const p = formationSlot(u, s); expect(Math.hypot(p[0] - s.x, p[1] - s.z)).toBeLessThan(1); expect(s.a).toBe(1.2); }
    SIM.start(); run(20);
    expect(Math.hypot(u.mx + 120, u.mz + 220)).toBeLessThan(1); expect(u.a).toBeCloseTo(1.2);
  });
  it('on its own default place leaves the battle exactly as it was', () => {
    for (const cfg of [{ seed: 3 }, { ...SIEGE }]) {
      const end = () => { SIM.setAI(0, true); SIM.start(); run(40); return SIM.hash(); };
      SIM.init(cfg); const plain = end();
      SIM.init(cfg); for (const u of units()) place(u, u.cx, u.cz, u.a);
      expect(end()).toBe(plain);
    }
  });
  it('stands exactly where placeAt said, and no man starts outside the zone, on steep ground, in deep water or behind the wall', () => {
    for (const cfg of [{ seed: 1, ground: ROUGH }, SIEGE, { ...SIEGE, ground: ROUGH }]) {
      SIM.init(cfg); const L = (SIM.S as unknown as { land: { n: number; shut: Uint8Array } | null }).land; let bad = 0;
      for (const u of units()) for (const [x, z, a] of tries) {
        const p = placeAt(u, x, z, a)!; place(u, x, z, a);
        expect([u.cx, u.cz]).toEqual([p.x, p.z]);
        const q = zone(u);
        for (const s of u.soldiers) if (s.x < q.x1 || s.x > q.x2 || s.z < q.z1 || s.z > q.z2 || (cfg.walls && inCity(s.x, s.z) !== (u.side === 1)) || (L && L.shut[Math.round((s.z + 320) / 5) * L.n + Math.round((s.x + 320) / 5)])) bad++;
      }
      expect(bad).toBe(0);
    }
  });
  it('does nothing after the start, or with a point that is no number', () => {
    SIM.init({ seed: 1 }); const was = men();
    place(units()[1]!, NaN, -100); expect(men()).toEqual(was);
    SIM.start(); place(units()[1]!, 0, -200); expect(men()).toEqual(was);
  });
  it('takes any angle and keeps the width within what the men allow', () => {
    SIM.init({ seed: 1 }); const u = named('Legion I');
    place(u, 0, -200, 1 + 200 * Math.PI, 500); expect(u.a).toBeCloseTo(1, 6); expect(u.files).toBe(80);
    place(u, 0, -200, NaN, 1); expect(u.a).toBeCloseTo(1, 6); expect(u.files).toBe(4);
  });
});

describe('other orders before the start show at once', () => {
  const settled = (u: Inner) => { for (const s of u.soldiers) { const p = formationSlot(u, s); expect(Math.hypot(p[0] - s.x, p[1] - s.z), u.name).toBeLessThan(1); expect(s.a).toBe(u.a); } };
  it('width, facing, loose order and the shield formations', () => {
    SIM.init({ seed: 1 }); const u = named('Legion II'), span = () => Math.max(...u.soldiers.map(s => s.x)) - Math.min(...u.soldiers.map(s => s.x));
    const w0 = span(); SIM.setWidth([u], 8); expect(u.curFiles).toBe(28); expect(span()).toBeGreaterThan(w0 + 8); settled(u);
    const w1 = span(); SIM.setLoose([u], true); expect(span()).toBeGreaterThan(w1 * 1.6); settled(u);
    SIM.setSpecial([u], true); expect(span()).toBeLessThan(w1); settled(u);
    SIM.turnUnits([u], Math.PI / 2); expect(u.a).toBeCloseTo(Math.PI / 2); expect(span()).toBeLessThan(10); settled(u);
    expect(u.order.kind).toBe('hold');
  });
  it('a preset stands complete inside the zone, also from its very edge', () => {
    for (const kind of ['line', 'double', 'missiles']) {
      SIM.init({ seed: 1 }); const us = units(0);
      for (const u of us) place(u, 280, -80);
      SIM.applyPreset(us, kind);
      for (const u of us) { settled(u); expect(u.order.kind).toBe('hold'); const q = zone(u); for (const s of u.soldiers) expect(s.x > q.x1 && s.x < q.x2 && s.z > q.z1 && s.z < q.z2, `${kind} ${u.name}`).toBe(true); }
      for (const a of us) for (const b of us) if (a !== b) expect(Math.hypot(a.cx - b.cx, a.cz - b.cz), `${kind}: ${a.name} and ${b.name}`).toBeGreaterThan(8);
    }
  });
  /** How far the man furthest out stands over the edge of his side's zone, metres. Below 0: all are inside. */
  const over = (u: Inner) => { const q = zone(u); return Math.max(...u.soldiers.map(s => Math.max(q.x1 - s.x, s.x - q.x2, q.z1 - s.z, s.z - q.z2))); };
  it('never push a man over the edge of the zone, however wide the unit gets', () => {
    const cases: [string, (u: Inner) => void][] = [
      ['turn right twice', u => { SIM.turnUnits([u], Math.PI / 4); SIM.turnUnits([u], Math.PI / 4); }],
      ['wider ten times, then turned', u => { for (let i = 0; i < 10; i++) SIM.setWidth([u], 4); SIM.turnUnits([u], Math.PI / 2); }],
      ['wide shields down, then loose', u => { SIM.setSpecial([u], true); SIM.setWidth([u], 60); SIM.turnUnits([u], Math.PI / 2); SIM.setSpecial([u], false); SIM.setLoose([u], true); }],
    ];
    for (const [name, order] of cases) for (const at of ['default', 'front', 'side', 'back']) {
      SIM.init({ seed: 1 });
      for (const u of units()) { const s = u.side ? 1 : -1; if (at !== 'default') place(u, at === 'side' ? 299 : 0, s * (at === 'front' ? 0 : at === 'back' ? 299 : 150)); }
      for (const u of units()) { order(u); expect(over(u), `${name}, ${at}: ${u.name}`).toBeLessThan(0); settled(u); }
    }
  });
  const rough = make((x, z) => 14 * Math.sin(x / 23) * Math.cos(z / 19), (x, z) => (Math.hypot(x - 100, z + 150) < 40 ? 2 : 0));
  it.each([['open field', {}], ['city', SIEGE], ['a hill and a lake', { ground: ROUGH }], ['broken ground', { ground: rough }], ['city on broken ground', { ...SIEGE, ground: rough }]] as [string, BattleConfig][])('%s: after any row of orders every man is inside his zone and on open ground', (_, cfg) => {
    let r = 12345; const q = () => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return r / 0x7fffffff; };
    for (let round = 0; round < 6; round++) {
      SIM.init({ seed: round + 1, ...cfg }); const L = (SIM.S as unknown as { land: { n: number; shut: Uint8Array } | null }).land, done: string[] = [];
      const free = units().filter(u => over(u) < 0); // broken ground can move a unit over the line before the player has touched anything
      for (let k = 0; k < 150; k++) {
        const u = free[Math.floor(q() * free.length)]!, us = [u], pick = Math.floor(q() * 8), army = free.filter(o => o.side === u.side && q() < 0.7);
        const [x, z, a] = [q() * 700 - 350, q() * 700 - 350, q() * 7 - 3.5];
        if (pick < 2) SIM.turnUnits(us, a); else if (pick === 2) SIM.setWidth(us, Math.round(q() * 40 - 12)); else if (pick === 3) SIM.setLoose(us, q() < 0.6); else if (pick === 4) SIM.setSpecial(us, q() < 0.6);
        else if (pick === 5) place(u, x, z, a, q() < 0.3 ? Math.round(q() * 110) : undefined); else if (pick === 6) place(u, x, z); else if (q() < 0.5) SIM.applyPreset(army, ['line', 'double', 'missiles'][Math.floor(q() * 3)]!);
        done.push(`${u.name} ${pick}`);
        for (const o of pick === 7 ? army : us) {
          expect(over(o), `${o.name} after ${done.slice(-6).join(', ')}`).toBeLessThan(0);
          for (const s of o.soldiers) {
            if (cfg.walls && inCity(s.x, s.z) !== (o.side === 1)) throw new Error(`${o.name}: a man behind the wall after ${done.slice(-6).join(', ')}`);
            if (L && L.shut[Math.round((s.z + 320) / 5) * L.n + Math.round((s.x + 320) / 5)]) throw new Error(`${o.name}: a man on closed ground after ${done.slice(-6).join(', ')}`);
          }
        }
      }
    }
  });
  it('a unit that starts squeezed on bad ground does not jump away for a new formation, and does not cross the line either', () => {
    // a trough 12 m wide between steep slopes, open only far behind: the unit starts at its front end, close to the line
    const trough = make((x, z) => (z > -60 || z < -200 ? 0 : 40 * Math.max(0, Math.min(1, (Math.abs(x) - 6) / 40)))), one = (z: number): ArmySpec => ({ name: 'A', captain: '', units: [{ t: 'heavy', n: 'A', x: 0, z }] });
    SIM.init({ seed: 1, ground: trough, armies: [one(-90), one(110)] }); const u = units(0)[0]!;
    for (const order of [() => SIM.setSpecial([u], true), () => SIM.setSpecial([u], false), () => SIM.setLoose([u], true), () => SIM.setLoose([u], false), () => SIM.setWidth([u], 8)]) {
      order(); expect(Math.hypot(u.cx, u.cz + 90)).toBeLessThan(30); expect(over(u)).toBeLessThan(0);
    }
  });
  it('a unit too wide for a small walled place is made narrower until it fits', () => {
    const wall = (x1: number, z1: number, x2: number, z2: number): Wall => ({ x1, z1, x2, z2 }), one = (z: number): ArmySpec => ({ name: 'A', captain: '', units: [{ t: 'warband', n: 'A', x: 0, z }] });
    SIM.init({ seed: 1, armies: [one(-110), one(150)], walls: [wall(-40, 100, -10, 100), wall(10, 100, 40, 100), wall(-40, 100, -40, 200), wall(40, 100, 40, 200), wall(-40, 200, 40, 200)] });
    const u = units(1)[0]!; SIM.setWidth([u], 80);
    expect(u.files).toBeLessThan(73); expect(u.files).toBeGreaterThan(40); expect(over(u)).toBeLessThan(0); settled(u);
    SIM.setLoose([u], true); expect(over(u)).toBeLessThan(0);
    place(u, 0, 150, Math.PI / 2, 110); expect(over(u)).toBeLessThan(0); for (const s of u.soldiers) expect(Math.abs(s.x) < 40 && s.z > 100 && s.z < 200).toBe(true);
  });
  it('do not pull a unit into the zone that an army list put outside it', () => {
    const one = (x: number, z: number): ArmySpec => ({ name: 'A', captain: '', units: [{ t: 'heavy', n: 'A', x, z }] });
    SIM.init({ seed: 1, armies: [one(0, 60), one(0, 120)] }); const u = units(0)[0]!;
    SIM.setSpecial([u], true); expect([u.cx, u.cz]).toEqual([0, 60]);
  });
});

describe('a battle with placements', () => {
  const setUp = () => {
    const us = units(0);
    us.forEach((u, i) => place(u, -260 + i * 30, -90 - (i % 3) * 40, i % 2 ? 0.3 : undefined, i % 4 ? undefined : 12));
    SIM.setWidth(us.slice(1, 3), 4); SIM.turnUnits(us.slice(3, 5), -0.4); SIM.setLoose(us.slice(5, 6), true); SIM.setSpecial(us.slice(3, 4), true); SIM.applyPreset(us.slice(2, 7), 'double');
    place(us[0]!, 0, 0); place(us[1]!, 10, -140); place(us[2]!, 10, -140);
  };
  it.each([['open field', { seed: 6 }], ['city', SIEGE], ['real ground', { seed: 7, ground: ROUGH }]] as [string, BattleConfig][])('%s: replays exactly, also from a log that was saved', (_, cfg) => {
    SIM.init(cfg); setUp();
    const ready = SIM.hash(), first = saved(SIM.S.orderLog) as StampedOrder[];
    SIM.replay(saved(cfg), first, 0); expect(SIM.hash()).toBe(ready); expect(SIM.S.orderLog).toHaveLength(first.length); // not started yet
    SIM.start(); SIM.step();
    for (let i = 0; i < 90 * 30; i++) { if (i === 300) SIM.orderMove(units(0).slice(1, 5), 40, 20, true); if (i === 600) SIM.setAI(0, true); SIM.step(); }
    const hash = SIM.hash(), log = saved(SIM.S.orderLog) as StampedOrder[], ticks = SIM.S.tick;
    SIM.replay(saved(cfg), log, ticks); expect(SIM.hash()).toBe(hash);
  }, 30_000);
  it('two units on top of each other step apart within seconds, stay calm, and obey orders', () => {
    SIM.init({ seed: 1 }); SIM.setAI(1, false);
    const a = named('Legion I'), b = named('Legion II'); place(a, 0, -200); place(b, 0, -200);
    SIM.start(); run(10);
    const all = [...a.soldiers, ...b.soldiers], was = all.map(s => [s.x, s.z]);
    for (const s of all) for (const o of all) if (s !== o) expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThan(0.4);
    for (const s of all) expect(Math.hypot(s.x, s.z + 200)).toBeLessThan(16); // nobody was thrown out of the crowd
    run(5); all.forEach((s, i) => expect(Math.hypot(s.x - was[i]![0]!, s.z - was[i]![1]!)).toBeLessThan(0.3));
    SIM.orderMove([b], 60, -200, false); run(60);
    expect(b.mx).toBeGreaterThan(57); expect(Math.abs(a.mx)).toBeLessThan(1); expect([a.n, b.n]).toEqual([80, 80]);
  });
});
