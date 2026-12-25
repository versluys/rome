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
    a.run(45, () => { if (!a.us().some(u => u.engaged)) empty++; });
    for (const u of w.out) { expect(u.state).toBe('ready'); expect(a.z(u), `${u.name} is out`).toBeLessThan(40); }
    expect(w.in.filter(u => (u as Inner).engaged).length).toBe(w.in.length);
    expect(empty).toBeLessThan(2 * 30);
  });
  it('a second press at once does nothing more', () => {
    const a = siege(0, 5, 3, 1);
    a.run(400, () => !!swap(a.us()));
    const w = swap(a.us())!; SIM.orderNextWave!(a.us());
    const was = a.us().map(u => u.order);
    for (let i = 0; i < 5; i++) { a.run(0.4); const again = SIM.nextWave!(a.us()); if (again) for (const u of [...again.out, ...again.in]) expect([...w.out, ...w.in]).not.toContain(u); }
    a.us().forEach((u, i) => { if (!w.out.includes(u)) expect(u.order).toBe(was[i]); }); // those called out leave when their relief is there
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
  it('is not offered without a gate, before the fight, or without a reserve', () => {
    SIM.init({ seed: 1 }); SIM.start(); expect(SIM.nextWave!(units().filter(u => u.side === 0))).toBeNull();
    const a = siege(0, 4, 2, 1); expect(SIM.nextWave!(a.us())).toBeNull(); expect(SIM.nextWave!([])).toBeNull();
    const all = siege(0, 2, 2, 1); all.run(90); expect(all.us().some(u => u.engaged)).toBe(true); expect(SIM.nextWave!(all.us())).toBeNull();
  });

  // Render's finding: four legions stood where they had deployed, 130 m and more from the gate, and the button never came while two were ground down in it.
  const DEPLOYED = 200;
  it('is there for reserves that stand where they deployed, leaves no hole in the gate, and wins ground', () => {
    const fight = (press: boolean) => {
      const a = siege(0, 6, 3, 2, 2, DEPLOYED); let empty = 0, met = false, first: string[] = [], late = 0;
      a.run(420, () => {
        const inside = a.us().some(u => u.engaged); met ||= inside; if (met && !inside && units().some(u => u.side === 1 && u.state === 'ready' && Math.hypot(u.mx, u.mz - 60) < 45)) empty++;
        if (!press || SIM.S.tick % 30) return;
        const w = SIM.nextWave!(a.us()); if (!w) return;
        if (!first.length) { first = w.in.map(u => u.name); late = SIM.S.t; }
        SIM.orderNextWave!(a.us());
      });
      return { empty, first, late, dead: units().filter(u => u.side === 1).reduce((n, u) => n + u.killed, 0), worst: Math.min(...a.us().map(u => u.n)) };
    };
    const without = fight(false), waves = fight(true);
    console.log('two in the gate, four deployed 200 m off, 420 s: alone', without, 'with the button', waves);
    expect(waves.first.length).toBeGreaterThan(0); expect(waves.late).toBeLessThan(90);
    expect(waves.empty).toBeLessThan(3 * 30); expect(waves.dead).toBeGreaterThan(without.dead * 1.3);
  });
  /** Two units fight at the gate until one is tired; the reserve waits far off with the orders `give` gives it. */
  const worn = (give: (r: Inner[]) => void) => {
    const a = siege(0, 3, 3, 1, 2, DEPLOYED), rest = a.us().slice(2); give(rest);
    a.run(400, () => a.us().slice(0, 2).some(u => u.engaged && u.n <= 0.75 * u.start));
    return { a, r: rest[0]!, w: SIM.nextWave!(a.us()) };
  };
  it('does not pull a distant unit that has an order of its own, stands on Guard or was told to halt', () => {
    expect(worn(() => {}).w!.in).toHaveLength(1);
    expect(worn(r => SIM.setGuard(r, true)).w).toBeNull();
    expect(worn(r => SIM.orderHalt(r)).w).toBeNull();
    const m = worn(() => {}); SIM.orderMove([m.r], 250, -250, false); m.a.run(1); expect(SIM.nextWave!(m.a.us())).toBeNull();
  });
  it('whatever the moment of the press, nobody leaves before the relief is close', () => {
    for (let k = 0; k < 10; k++) {
      const p = worn(() => {}); p.a.run((k + 0.5) / 30);
      const w = SIM.nextWave!(p.a.us())!, t = w.out[0] as Inner, by = w.in[0]!; SIM.orderNextWave!(p.a.us());
      expect(p.a.run(90, () => t.order.kind === 'move'), `press ${k}`).toBe(true);
      expect(Math.hypot(by.mx, by.mz - 60), `press ${k}`).toBeLessThan(60);
    }
  });
  it('the tired fight on until the relief is close, stay if it is lost, and an order of the player wins', () => {
    const go = () => { const p = worn(() => {}), t = p.w!.out[0] as Inner; SIM.orderNextWave!(p.a.us()); p.a.run(8); return { ...p, t }; };
    const ok = go(); expect(ok.t.engaged).toBe(true); expect(ok.t.order.kind).not.toBe('move'); // the relief has 200 m to run
    expect(SIM.nextWave!(ok.a.us())).toBeNull(); // the same units are not called twice
    ok.a.run(90, () => ok.t.order.kind === 'move'); expect(ok.t.order.kind).toBe('move'); expect(Math.hypot(ok.r.mx, ok.r.mz - 60)).toBeLessThan(45);
    const lost = go(); SIM.orderMove([lost.r], 250, -250, false); lost.a.run(60); expect(lost.t.order.kind).not.toBe('move');
    const own = go(); SIM.orderAttack([own.t], units().find(u => u.side === 1 && u.state === 'ready')!); own.a.run(70); expect(own.t.order.kind).not.toBe('move');
  });
});
