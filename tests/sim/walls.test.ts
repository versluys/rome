// Walls with a gate (issue #301). Nobody walks through a wall, in the ranks, in a fight, in a chase or in
// flight; a unit sent to the other side finds the gate, files through and forms up again; battles end.
import { describe, expect, it } from 'vitest';
import type { ArmySpec, BattleConfig, Unit, Wall } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { blocked, buildNav, open, route, slide, walk } from '../../src/sim/walls';

interface Inner extends Unit { a: number; files: number; curFiles: number; capShock: number; engaged: boolean; moving: boolean; order: { kind: string } }
const units = () => SIM.S.units as unknown as Inner[];
const at = (t: string, x: number, z: number, men?: number) => ({ t, n: t, x, z, ...(men !== undefined && { men }) });
const army = (us: ReturnType<typeof at>[], stand = false): ArmySpec => ({ name: 'A', captain: '', stand, units: us });
const line = (z: number, gap: number, x = 0): Wall[] => [{ x1: -320, z1: z, x2: x - gap / 2, z2: z }, { x1: x + gap / 2, z1: z, x2: 320, z2: z }];
/** A city wall of six pieces: a half ring with the gate to the south, open to the northern edge of the field. */
const RING: Wall[] = [[-15, 60, -70, 68], [-70, 68, -130, 120], [-130, 120, -150, 320], [15, 60, 70, 68], [70, 68, 130, 120], [130, 120, 150, 320]].map(([x1, z1, x2, z2]) => ({ x1: x1!, z1: z1!, x2: x2!, z2: z2! }));
const begin = (cfg: BattleConfig, ai0 = false, ai1 = false) => { SIM.init(cfg); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start(); };

/** Plain geometry, on purpose not the Sim's own: did a man's step cross the wall? */
const cross = (w: Wall, a: number[], b: number[]) => {
  const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return o(w.x1, w.z1, w.x2, w.z2, a[0]!, a[1]!) * o(w.x1, w.z1, w.x2, w.z2, b[0]!, b[1]!) < 0
    && o(a[0]!, a[1]!, b[0]!, b[1]!, w.x1, w.z1) * o(a[0]!, a[1]!, b[0]!, b[1]!, w.x2, w.z2) < 0;
};
/** Steps to `seconds`, or the end, and counts every man in every tick whose step crossed a wall. */
function watch(walls: readonly Wall[], seconds: number, each?: () => void) {
  let crossed = 0;
  const was = SIM.S.soldiers.map(s => [s.x, s.z]);
  while (!SIM.S.over && SIM.S.t < seconds) {
    SIM.step(); each?.();
    SIM.S.soldiers.forEach((s, i) => { const now = [s.x, s.z]; if (s.alive) for (const w of walls) if (cross(w, was[i]!, now)) crossed++; was[i] = now; });
  }
  return crossed;
}

describe('the geometry of walls', () => {
  it('finds the gate, blocks the wall and leads round by the gate', () => {
    const n = buildNav(line(60, 30, 40), 320)!;
    expect(n.gates).toHaveLength(1);
    expect(n.gates[0]!.x).toBeCloseTo(40); expect(n.gates[0]!.width).toBeCloseTo(30);
    expect(blocked(n, 0, 0, 0, 100)).toBe(true);
    expect(blocked(n, 40, 0, 40, 100)).toBe(false);
    expect(open(n, 40, 0, 40, 100)).toBe(false); // free, but through a gate
    expect(open(n, 0, 0, 100, 50)).toBe(true);
    expect(route(n, 0, 0, 0, 100)).toMatchObject({ gate: 0 });
    expect(walk(n, 0, 0, 0, 100)).toBeCloseTo(128, 0);
    expect(blocked(n, -319, 0, -330, 100)).toBe(true); // the edge of the field closes the end
  });
  it('leads round the corners of a ring, and a small slip between two pieces is no gate', () => {
    const slip = RING.map((w, i) => i === 1 ? { ...w, x1: w.x1 - 0.7, z1: w.z1 + 0.5 } : w), n = buildNav(slip, 320)!;
    expect(n.gates).toHaveLength(1);
    let [x, z] = [-220, 250], stops = 0; // from outside, north-west, into the city
    for (let h = route(n, x, z, 0, 200); h && stops < 9; h = route(n, x, z, 0, 200)) { [x, z] = h.gate < 0 ? [h.x, h.z] : [h.x, h.z + 2]; stops++; }
    expect(blocked(n, x, z, 0, 200)).toBe(false);
    expect(stops).toBeGreaterThan(1);
  });
  it('slides a man along a wall, never through it', () => {
    const n = buildNav(line(60, 30), 320)!;
    slide(n, 100, 58, 101, 63); expect([n.x, n.z]).toEqual([101, 58.5]);
    slide(n, 0, 58, 0, 63); expect([n.x, n.z]).toEqual([0, 63]);
    expect(buildNav([], 320)).toBeNull(); expect(buildNav(undefined, 320)).toBeNull();
  });
});

describe('orders through a gate', () => {
  it.each(['heavy', 'warband', 'skirm', 'archer', 'rr_horse', 'rr_legate'])('%s goes through, forms up again and stands where it was sent', t => {
    const W = line(20, 25);
    begin({ seed: 3, matchup: true, armies: [army([at(t, -90, -40)]), army([at('heavy', 250, -280, 10)])], walls: W });
    const u = () => units()[0]!, files = u().files;
    SIM.setSkirm([u()], false); SIM.setFire([u()], false);
    SIM.orderMove([u()], -110, 90, false);
    let narrow = 99;
    expect(watch(W, 240, () => { narrow = Math.min(narrow, u().curFiles); })).toBe(0);
    expect(Math.hypot(u().mx + 110, u().mz - 90)).toBeLessThan(4);
    expect(u().order.kind).toBe('hold');
    expect(u().files).toBe(files); expect(u().curFiles).toBe(files);
    expect(narrow * u().T.sp).toBeLessThan(25);
    for (const s of u().soldiers) expect(s.z).toBeGreaterThan(21);
  });

  it('a group sent in from outside a ring all gets in, and nobody is ordered into the wall', () => {
    const ts = ['heavy', 'heavy', 'rr_marine', 'archer', 'skirm'];
    begin({ seed: 5, armies: [army(ts.map((t, i) => at(t, -100 + i * 50, -20))), army([at('heavy', 290, -290)])], walls: RING });
    SIM.setSkirm(units().slice(0, 5), false); SIM.setFire(units().slice(0, 5), false);
    SIM.orderMove(units().slice(0, 5), 0, 150, true);
    expect(watch(RING, 240)).toBe(0);
    for (const u of units().slice(0, 5)) { expect(u.mz, u.name).toBeGreaterThan(90); expect(Math.abs(u.mx), u.name).toBeLessThan(145); }
  });

  it('no blow, no charge and no chase reaches through a wall', () => {
    const W = line(0, 30, 280);
    begin({ seed: 2, armies: [army([at('heavy', 0, -5), at('rr_horse', 60, -8)]), army([at('warband', 0, 5), at('hc_riders', 60, 8)])], walls: W });
    const [a, b, c, d] = units() as [Inner, Inner, Inner, Inner];
    SIM.orderAttack([a], c); SIM.orderAttack([b], d);
    expect(watch(W, 12, () => { for (const u of units()) { expect(u.engaged).toBe(false); expect(u.killed).toBe(0); } })).toBe(0);
    expect(a.mx).toBeGreaterThan(8); // off to the gate
  });

  it('men who run from inside a city get off the field through the gate', () => {
    begin({ seed: 8, armies: [army([at('heavy', -60, 150), at('archer', 60, 200)]), army([at('heavy', 0, 280)])], walls: RING });
    for (const u of units().slice(0, 2)) u.capShock = 99;
    expect(watch(RING, 5)).toBe(0);
    const was = SIM.S.soldiers.map(s => [s.x, s.z]); let crossed = 0; // on after the battle is over
    for (let i = 0; i < 200 * 30; i++) { SIM.step(); SIM.S.soldiers.forEach((s, k) => { const now = [s.x, s.z]; if (s.alive) for (const w of RING) if (cross(w, was[k]!, now)) crossed++; was[k] = now; }); }
    expect(crossed).toBe(0);
    for (const u of units().slice(0, 2)) expect([u.n, u.fled, u.state]).toEqual([0, u.start, 'gone']);
  });
});

const BIG = [at('al_noon', 0, -170), at('skirm', -90, -80), at('skirm', 90, -80), at('al_palm', -74, -110), at('al_axe', -26, -110), at('al_palm', 23, -110), at('al_quarry', 74, -110), at('al_kiln', 123, -120), at('al_shade', -32, -140), at('al_shade', 32, -140)];

describe('battles at a gate', () => {
  const cases: [string, Wall[], number, ArmySpec, ArmySpec][] = [
    ['547 against a garrison of 160 that makes a stand, 30 m gate', line(60, 30), 1, army(BIG), army([at('heavy', -26, 100), at('heavy', 26, 100)], true)],
    ['a ring with riders and archers inside', RING, 2, army(BIG), army([at('heavy', 0, 100), at('rr_horse', -50, 110), at('archer', 0, 130), at('skirm', 30, 100)], true)],
    ['no stand: the defenders come out to fight', line(60, 26), 3, army([at('heavy', -30, -110), at('warband', 30, -110), at('hc_riders', 90, -110)]), army([at('warband', -30, 110), at('ta_dust', 50, 110), at('heavy', 20, 110)])],
  ];
  it.each(cases)('%s: nobody crosses the wall, and the battle ends', (_, walls, seed, a, b) => {
    begin({ seed, armies: [a, b], walls }, true, true);
    let inside = false;
    expect(watch(walls, 1500, () => { inside ||= units().some(u => u.side === 0 && u.mz > 66 && Math.abs(u.mx) < 40); })).toBe(0);
    expect(SIM.S.over).toBe(true);
    if (b.stand) {
      expect(inside).toBe(true);
      const g = units().filter(u => u.side === 1);
      for (const u of g) expect(u.n + u.killed + u.fled).toBe(u.start);
    }
  });

  it('a battle with walls and a stand plays again exactly from its order log', () => {
    const cfg: BattleConfig = { seed: 11, armies: [army([at('heavy', -30, -60), at('rr_horse', 40, -60), at('archer', 0, -90)]), army([at('warband', 0, 100), at('archer', 0, 130)], true)], walls: line(50, 30) };
    begin(cfg, false, true);
    for (let i = 0; i < 100 * 30; i++) {
      const mine = units().filter(u => u.side === 0 && u.state === 'ready');
      if (i === 30) SIM.orderMove(mine, 0, 90, true);
      if (i === 900) SIM.setWidth(mine, -4);
      if (i === 1500) SIM.orderAttack(mine, units()[3]!);
      SIM.step();
    }
    const end = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
    SIM.replay(cfg, log, ticks);
    expect(SIM.hash()).toBe(end);
    SIM.replay({ ...cfg, walls: [] }, log, ticks);
    expect(SIM.hash()).not.toBe(end);
  });
});

describe('a group that the player sends through a gate (#315)', () => {
  const EIGHT = ['heavy', 'heavy', 'rr_marine', 'heavy', 'archer', 'heavy', 'archer', 'skirm'].map((t, i) => at(t, -75 + (i % 4) * 50, -20 - 30 * Math.floor(i / 4)));
  const part = (a: number, b: number) => { const d = Math.abs(b - a) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
  /** Sends side 0 to (0, z), again every `again` seconds, and adds up how far each unit turns. */
  function send(z: number, again: number, seconds: number, foes = [at('heavy', 0, 300, 10)]) {
    begin({ seed: 4, armies: [army(EIGHT), army(foes, true)], walls: RING }, false, foes.length > 1);
    const mine = () => units().filter(u => u.side === 0 && u.state === 'ready'), turned = new Map<Inner, number>(), was = new Map<Inner, number>();
    let next = 0;
    while (!SIM.S.over && SIM.S.t < seconds && !mine().every(u => u.mz > 66)) {
      if (SIM.S.t >= next) { SIM.orderMove(mine(), 0, z, false); next = SIM.S.t + again; }
      SIM.step();
      for (const u of mine()) { turned.set(u, (turned.get(u) ?? 0) + part(was.get(u) ?? u.a, u.a)); was.set(u, u.a); }
    }
    return { inside: mine().filter(u => u.mz > 66).length, turns: Math.max(...turned.values()) / (2 * Math.PI) };
  }
  it('files through like a column, without turning in circles', () => {
    const r = send(150, 1e9, 220);
    expect(r.inside).toBe(8);
    expect(r.turns).toBeLessThan(0.6);
  });
  it('gets in as well when he taps again and again, and when he taps just behind the gate', () => {
    expect(send(150, 8, 260).inside).toBe(8);
    expect(send(85, 1e9, 220).inside).toBe(8);
  });
  it('does not churn while the first unit fights in the gate', () => {
    const r = send(150, 15, 150, [at('warband', -20, 90), at('warband', 25, 90), at('archer', 0, 130)]);
    expect(r.turns).toBeLessThan(1);
    const front = units().filter(u => u.side === 0 && u.engaged);
    expect(front.length).toBeGreaterThan(0); // a new order does not make him turn his back on the enemy in the gate
  });
  // Eric, Dec 24: "I do not like having the whole army queue up at a gate and let each unit die off in turn."
  const FOOT = ['heavy', 'warband', 'rr_marine', 'heavy', 'heavy', 'warband', 'heavy', 'rr_marine'].map((t, i) => at(t, -75 + (i % 4) * 50, -20 - 30 * Math.floor(i / 4)));
  /** Eight units of foot against a garrison of two. Counts, while they fight: units in the fight, how much of the gap has men in it, charges. */
  function storm(order: (us: Inner[], foe: Inner) => void, again = 1e9) {
    begin({ seed: 1, armies: [army(FOOT), army([at('heavy', -26, 100), at('heavy', 26, 100)], true)], walls: RING }, false, true);
    const side = (k: number) => units().filter(u => u.side === k && u.state === 'ready'), was = new Map<Inner, number>(), turned = new Map<Inner, number>();
    let next = 0, n = 0, fighting = 0, filled = 0, m = 0; const charged = new Set<Inner>();
    const crossed = watch(RING, 300, () => {
      if (SIM.S.t >= next && side(1).length) { order(side(0), side(1)[0]!); next = SIM.S.t + again; }
      for (const u of side(0)) { turned.set(u, (turned.get(u) ?? 0) + part(was.get(u) ?? u.a, u.a)); was.set(u, u.a); if (u.soldiers.some(s => (s as unknown as { chg: number }).chg > 0)) charged.add(u); }
      if (SIM.S.tick % 10) return;
      const f = side(0).filter(u => u.engaged).length; if (f) { n++; fighting += f; }
      const x = SIM.S.soldiers.filter(s => s.alive && s.side === 0 && Math.abs(s.z - 60) < 4 && Math.abs(s.x) < 13.5).map(s => Math.floor((s.x + 13.5) / 2.7));
      if (x.length > 40) { m++; filled += new Set(x).size / 10; }
    });
    return { crossed, over: SIM.S.over, winner: SIM.S.winner, fighting: fighting / n, filled: filled / m, charged: charged.size, turns: Math.max(...turned.values()) / (2 * Math.PI) };
  }
  it.each<[string, (us: Inner[], foe: Inner) => void, number, number]>([
    ['an attack on the men who hold it', (us, foe) => SIM.orderAttack(us, foe), 1e9, 8],
    ['a run to a place behind it', us => SIM.orderMove(us, 0, 150, true), 1e9, 6],
    ['the same run, ordered again and again', us => SIM.orderMove(us, 0, 150, true), 8, 6],
  ])('storms a gate together and does not queue: %s', (_, order, again, charges) => {
    const r = storm(order, again);
    expect(r.crossed).toBe(0);
    expect([r.over, r.winner]).toEqual([true, 0]);
    expect(r.fighting).toBeGreaterThan(4); // it was under two when they went in one after another
    expect(r.filled).toBeGreaterThan(0.85);
    expect(r.charged).toBeGreaterThanOrEqual(charges);
    expect(r.turns).toBeLessThan(1);
  });
  /** Units of foot of army `side` storm a gate held by `foes` units of army 1 - side. With side 1 the whole field is turned half round. */
  function assault(count: number, foes: number, side: 0 | 1, seed: number) {
    const f = side ? -1 : 1, turn = (us: ReturnType<typeof at>[]) => us.map(u => ({ ...u, x: u.x * f, z: u.z * f }));
    const foot = ['heavy', 'warband', 'rr_marine', 'heavy'], mine = army(turn(Array.from({ length: count }, (_, i) => at(foot[i % 4]!, -75 + (i % 4) * 50, 10 - 25 * Math.floor(i / 4)))));
    const his = army(turn(Array.from({ length: foes }, (_, i) => at('heavy', -26 + i * 52 / Math.max(1, foes - 1), 100))), true);
    begin({ seed, armies: side ? [his, mine] : [mine, his], walls: RING.map(w => ({ x1: w.x1 * f, z1: w.z1 * f, x2: w.x2 * f, z2: w.z2 * f })) }, side === 1, side === 0);
    const us = () => units().filter(u => u.side === side && u.state === 'ready');
    return { us, z: (u: Inner) => u.mz * f, go: (list: Inner[], z: number) => SIM.orderMove(list, 0, z * f, true) };
  }
  /** The share of these men who stand deep inside a neighbour of their own army: nearer than 0.7 of both bodies. */
  function deep(men: { x: number; z: number; side: number }[], side: number) {
    const all = SIM.S.soldiers.filter(s => s.alive && s.side === side && s.state !== 'rout');
    return men.filter(s => all.some(o => o !== s && Math.hypot(o.x - s.x, o.z - s.z) < 0.7 * 0.8)).length / men.length;
  }
  it.each([[0, 1], [1, 2]] as const)('the units of army %i that do not fit in the gate yet wait in places of their own, close behind, and move up', (side, seed) => {
    const a = assault(12, 2, side, seed), fought = new Set<Inner>();
    a.go(a.us(), 150);
    let looks = 0, fighting = 0, heap = 0, near = 1e9, far = -1e9;
    watch([], 100, () => {
      for (const u of a.us()) if (u.engaged) fought.add(u);
      if (SIM.S.t < 20 || SIM.S.tick % 30) return;
      const wait = a.us().filter(u => !u.engaged && !u.moving && a.z(u) < 60), men = wait.flatMap(u => u.soldiers.filter(s => s.alive));
      looks++; fighting += a.us().filter(u => u.engaged).length; heap += men.length ? deep(men, side) : 0;
      wait.forEach((u, i) => { far = Math.max(far, 60 - a.z(u)); for (const o of wait.slice(i + 1)) near = Math.min(near, Math.hypot(u.mx - o.mx, u.mz - o.mz)); });
    });
    expect(near).toBeGreaterThan(8); // up to eight units stood on one spot
    expect(near).toBeLessThan(40); // and there were some to look at
    expect(far).toBeLessThan(60);
    expect(heap / looks).toBeLessThan(0.03); // more than half of the men who waited stood inside a neighbour
    expect(fighting / looks).toBeGreaterThan(5);
    expect(fought.size).toBeGreaterThan(8);
  });
  it.each([[0, 1], [1, 2]] as const)('tired units of army %i that are called back once get out while the others press in', (side, seed) => {
    const a = assault(8, 3, side, seed);
    a.go(a.us(), 150);
    watch([], 60);
    const tired = a.us().filter(u => u.engaged).filter((_, i) => i % 2 === 0), rest = a.us().filter(u => !tired.includes(u));
    expect(tired.length).toBeGreaterThan(1);
    a.go(tired, -60);
    const end = SIM.S.t + 30;
    let pressed = 0, k = 0;
    watch([], end, () => { k++; if (rest.some(u => u.engaged)) pressed++; });
    for (const u of tired) { expect(u.state, u.name).toBe('ready'); expect(a.z(u), u.name).toBeLessThan(40); }
    expect(pressed / k).toBeGreaterThan(0.9); // the others kept the enemy busy
  });
  it('a unit called back turns its line round only when it is out of the gate', () => {
    const a = assault(5, 2, 0, 3);
    a.go(a.us(), 150);
    watch([], 60);
    const u = a.us().find(o => o.engaged && a.z(o) > 62)!, was = u.a;
    a.go([u], -60);
    let turned = 0;
    watch([], SIM.S.t + 30, () => { if (a.z(u) > 60) turned = Math.max(turned, part(was, u.a)); });
    expect(turned).toBeLessThan(0.3);
    expect(a.z(u)).toBeLessThan(40);
  });
  it('archers who wait leave the way to a stormed gate free', () => {
    begin({ seed: 2, armies: [army([at('archer', 0, -70), at('heavy', -40, 0), at('heavy', 40, 0)]), army([at('heavy', -26, 100), at('heavy', 26, 100)], true)], walls: RING }, false, true);
    SIM.orderMove(units().slice(0, 3), 0, 150, true);
    watch(RING, 60);
    expect(units().slice(1, 3).some(u => u.engaged)).toBe(true);
    expect(units()[0]!.mz).toBeLessThan(60);
    expect(Math.abs(units()[0]!.mx)).toBeGreaterThan(15);
  });
  it('a stop behind a gate that a unit can see through its gap is a way through the gate', () => {
    const n = buildNav(RING, 320)!;
    expect(route(n, 15, 47, 20, 160)).toMatchObject({ gate: 0 });
  });
});
