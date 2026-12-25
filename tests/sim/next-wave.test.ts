// The next wave at a gate (issue #319): one order calls the tired units out of the gate fight and sends fresh
// ones in at the same enemy. The button asks `nextWave` a few times a second what would happen.
import { describe, expect, it } from 'vitest';
import type { ArmySpec, BattleConfig, Unit, Wall } from '../../src/shared/battle';
import { SIM } from '../../src/sim';

interface Inner extends Unit { engaged: boolean; order: { kind: string; target?: Unit } }
const units = () => SIM.S.units as unknown as Inner[];
/** A city wall of six pieces with a gate 30 m wide to the south, open to the northern edge of the field. */
const RING = [[-15, 60, -70, 68], [-70, 68, -130, 120], [-130, 120, -150, 320], [15, 60, 70, 68], [70, 68, 130, 120], [130, 120, 150, 320]] as const;
/** `count` units of heavy foot of army `side` before a gate that `foes` units hold. The first `first` attack, the others wait 45 m from the gate or `far` off. With side 1 the field is turned half round. */
function siege(side: 0 | 1, count: number, foes: number, seed: number, first = 2, wait = 45) {
  const f = side ? -1 : 1, spec = (n: number, x: (i: number) => number, z: (i: number) => number, stand: boolean): ArmySpec =>
    ({ name: 'army', captain: '', stand, units: Array.from({ length: n }, (_, i) => ({ t: 'heavy', n: `u${i}`, x: x(i) * f, z: z(i) * f })) });
  const mine = spec(count, i => (i < first ? -13 + 26 * i : -70 + 28 * (i - first)), i => (i < first ? 10 : 60 - wait), false), his = spec(foes, i => -26 + 52 * i / Math.max(1, foes - 1), () => 100, true);
  const walls: Wall[] = RING.map(([x1, z1, x2, z2]) => ({ x1: x1 * f, z1: z1 * f, x2: x2 * f, z2: z2 * f }));
  const cfg: BattleConfig = { seed, walls, armies: side ? [his, mine] : [mine, his] };
  SIM.init(cfg); SIM.setAI(0, side === 1); SIM.setAI(1, side === 0); SIM.start();
  const us = () => units().filter(u => u.side === side), foe = () => units().find(u => u.side !== side && u.state === 'ready')!;
  SIM.orderAttack(us().slice(0, first), foe());
  return { cfg, us, z: (u: Unit) => u.mz * f, run: (s: number, each?: () => boolean | void) => { const end = SIM.S.t + s; while (!SIM.S.over && SIM.S.t < end) { SIM.step(); if (each?.()) return true; } return false; } };
}
const swap = (us: readonly Unit[]) => { const w = SIM.nextWave!(us); return w && w.out.length ? w : null; };

describe('the next wave at a gate (#319)', () => {
  it.each([[0, 1], [0, 2], [1, 3]] as const)('army %i, seed %i: the tired come out, fresh ones take their places, and the gate is never empty', (side, seed) => {
    const a = siege(side, 5, 3, seed);
    // as many go in as there is room for, before anybody is tired
    expect(a.run(90, () => !!SIM.nextWave!(a.us()))).toBe(true);
    const more = SIM.nextWave!(a.us())!;
    expect(more.out).toHaveLength(0); expect(more.in.length).toBeGreaterThan(0);
    // then nothing is offered until somebody is worn
    expect(a.run(400, () => !!swap(a.us()))).toBe(true);
    const w = swap(a.us())!;
    for (const u of w.out) { expect((u as Inner).engaged).toBe(true); expect(u.n / u.start <= 0.8 || u.morale < 5 || u.mlabel === 'Wavering').toBe(true); }
    for (const u of w.in) { expect((u as Inner).engaged).toBe(false); expect(a.z(u)).toBeLessThan(60); }
    expect(w.in.length).toBeGreaterThanOrEqual(w.out.length);
    SIM.orderNextWave!(a.us());
    for (const u of w.in) { const e = (u as Inner).order.target as Inner; expect(e.engaged).toBe(true); expect(Math.hypot(e.mx, e.mz - (side ? -60 : 60))).toBeLessThan(50); } // the enemy who fights there
    let empty = 0;
    a.run(30, () => { if (!a.us().some(u => u.engaged)) empty++; });
    for (const u of w.out) { expect(u.state).toBe('ready'); expect(a.z(u), `${u.name} is out`).toBeLessThan(40); }
    expect(w.in.filter(u => (u as Inner).engaged).length).toBe(w.in.length);
    expect(empty).toBeLessThan(4 * 30);
  });
  it('a second press at once does nothing more', () => {
    const a = siege(0, 5, 3, 1);
    a.run(400, () => !!swap(a.us()));
    const w = swap(a.us())!; SIM.orderNextWave!(a.us());
    const was = a.us().map(u => u.order);
    for (let i = 0; i < 5; i++) { a.run(0.4); const again = SIM.nextWave!(a.us()); if (again) for (const u of [...again.out, ...again.in]) expect([...w.out, ...w.in]).not.toContain(u); }
    a.us().forEach((u, i) => expect(u.order).toBe(was[i]));
  });
  it('asking changes nothing, and the order plays again exactly', () => {
    const play = (ask: boolean) => {
      const a = siege(0, 5, 3, 4); let next = 0;
      a.run(300, () => { if (ask) SIM.nextWave!(a.us()); if (SIM.S.tick >= next) { next = SIM.S.tick + 300; SIM.orderNextWave!(a.us()); } });
      return { hash: SIM.hash(), cfg: a.cfg, log: [...SIM.S.orderLog], ticks: SIM.S.tick };
    };
    const quiet = play(false), asked = play(true);
    expect(asked.hash).toBe(quiet.hash);
    expect(quiet.log.filter(o => o.kind === 'orderNextWave').length).toBeGreaterThan(10); // one press is one order
    SIM.replay(quiet.cfg, JSON.parse(JSON.stringify(quiet.log)), quiet.ticks);
    expect(SIM.hash()).toBe(quiet.hash);
  });
  it('is not offered without a gate, before the fight, or with nobody fresh near', () => {
    SIM.init({ seed: 1 }); SIM.start(); expect(SIM.nextWave!(units().filter(u => u.side === 0))).toBeNull();
    const a = siege(0, 4, 2, 1); expect(SIM.nextWave!(a.us())).toBeNull(); expect(SIM.nextWave!([])).toBeNull();
    const far = siege(0, 4, 2, 1, 2, 330);
    let offered = false; far.run(150, () => { offered ||= !!SIM.nextWave!(far.us()); });
    expect(far.us().some(u => u.engaged)).toBe(true); expect(offered).toBe(false);
  });
});
