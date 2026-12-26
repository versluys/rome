// A side that fights as several armies, each under its own general (#369): who belongs to whom, what each general has of his own,
// what the interface reads, and that the new orders are logged and replayed like the others.
import { describe, expect, it } from 'vitest';
import { ARMIES } from '../../src/data/units';
import type { Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { ABREAST, armies, config, run, unitsOf, view } from './generals-kit';

interface Inner extends Unit { capShock: number; order: { kind: string; x: number; z: number; target?: Unit }; engaged: boolean; host: number }
const inner = (u: Unit) => u as Inner;

describe('several armies on a side', () => {
  it('each unit knows its army, and the interface reads one view for each', () => {
    SIM.init(config(1));
    expect(SIM.S.commands!.map(c => c.length)).toEqual([3, 3]); expect(SIM.S.reports).toEqual([]);
    for (const sd of [0, 1] as const) for (const i of [0, 1, 2]) {
      const v = view(sd, i); expect(v.general).toBe(`General ${sd}${i}`); expect(v.state).toBe('waiting'); expect(v.men).toBe(280); expect(v.start).toBe(280); expect(v.balance).toBe(0.5);
      for (const u of unitsOf(sd, i)) { expect(u.army).toBe(i); expect(u.side).toBe(sd); expect(u.inHand).toBe(false); }
      expect(Math.abs(v.x - ABREAST[i]![0])).toBeLessThan(10);
    }
    expect(view(0, 1).order).toEqual({ kind: 'attack', foe: 1 });
  });
  it('a side without them has none, and its units have no army', () => {
    SIM.init({ seed: 1 }); expect(SIM.S.commands).toEqual([[], []]); expect(SIM.S.units.every(u => !('army' in u))).toBe(true);
    SIM.init(config(1, armies(0), ARMIES[1])); expect(SIM.S.commands!.map(c => c.length)).toEqual([3, 0]);
    SIM.setAI(1, true); SIM.start(); let met = false; run(120, () => (met ||= view(0, 1).foe === 0)); expect(met).toBe(true); // he is one army
  });
  it('a general supports the friend he stands behind, and does what the army list says first', () => {
    SIM.init(config(1, armies(0, [[-190, 110], [0, 110], [0, 240]]), armies(1, ABREAST, [{ kind: 'hold', x: -190, z: 120 }])));
    expect(view(0, 2).order).toEqual({ kind: 'support', friend: 1 }); expect(view(1, 0).order).toEqual({ kind: 'hold', x: -190, z: 120 });
  });
  it('the death of a general shocks his own army only, and an officer of his guard takes over there', () => {
    SIM.init(config(3)); SIM.start(); run(2);
    const cap = unitsOf(0, 1).find(u => u.T.cls === 'cap')! as unknown as { capSoldier: { hp: number; alive: boolean; x: number; z: number }; soldiers: { x: number; z: number }[] };
    // put him alone among the enemy
    const foe = unitsOf(1, 1).find(u => u.T.cls === 'inf')!; cap.capSoldier.hp = 1; let dead = false;
    run(120, () => { if (cap.capSoldier.alive && !dead) { const s = foe.soldiers.find(o => o.alive); if (s) { cap.capSoldier.x = s.x + 1; cap.capSoldier.z = s.z; } } dead = (SIM.S.capDead as boolean[])[inner(unitsOf(0, 1)[0]!).host]!; return dead; });
    expect(dead).toBe(true);
    for (const i of [0, 1, 2]) for (const u of unitsOf(0, i)) expect(inner(u).capShock > 0).toBe(i === 1);
    expect(SIM.S.events.some(e => e.text === 'General 01 is dead')).toBe(true); expect(SIM.S.events.some(e => e.text.startsWith('General 00'))).toBe(false);
  });
  it('an army without a general\'s unit is led by its strongest foot under the name in the list', () => {
    const kit = [['heavy', 0, 0, 40], ['heavy', 30, 0, 60], ['archer', 0, 30, 24]] as const;
    SIM.init(config(1, armies(0, ABREAST, [], {}, kit))); const lead = (SIM.S.captain as Unit[])[inner(unitsOf(0, 2)[0]!).host]!;
    expect(lead.start).toBe(60); expect((lead as unknown as { capSoldier: { officer: string } }).capSoldier.officer).toBe('General 02');
  });
  it('a stand ends for the army that lost half its men, and not for the others', () => {
    SIM.init(config(2, armies(0, ABREAST, [], { stand: true }))); SIM.start();
    const stands = () => [0, 1, 2].map(i => (SIM.S.stand as boolean[])[inner(unitsOf(0, i)[0]!).host]!); let seen = false;
    expect(stands()).toEqual([true, true, true]);
    run(700, () => { const s = stands(), dead = [0, 1, 2].map(i => unitsOf(0, i).reduce((n, u) => n + u.killed, 0)); s.forEach((on, i) => { if (!on) expect(dead[i]).toBeGreaterThanOrEqual(140); if (!on && s.some(o => o)) seen = true; }); return seen; });
    expect(seen).toBe(true);
  });
});

describe('orders to a general', () => {
  it('are carried out without setAI, go to the units he leads and are logged', () => {
    SIM.init(config(1)); SIM.start(); SIM.orderArmy!(0, 1, { kind: 'advance', x: 0, z: -60 });
    expect(view(0, 1).order).toEqual({ kind: 'advance', x: 0, z: -60 }); expect(view(0, 1).state).toBe('marching'); expect(view(0, 1).eta).toBeGreaterThan(10);
    expect(SIM.S.orderLog.at(-1)).toEqual({ tick: 0, kind: 'orderArmy', args: [0, 1, { kind: 'advance', x: 0, z: -60 }] });
    const z = view(0, 1).z; run(15); expect(view(0, 1).z).toBeGreaterThan(z + 15);
  });
  it('a preview changes nothing and is not logged', () => {
    const play = (peek: boolean) => { SIM.init(config(4)); SIM.start(); run(60, () => { if (peek && SIM.S.tick % 50 === 0) for (const o of [{ kind: 'attack', foe: 2 }, { kind: 'hold', x: 50, z: -50 }, { kind: 'support', friend: 0 }, { kind: 'round', foe: 0, hand: 'left' }] as const) SIM.previewArmy!(0, 1, o); }); return [SIM.hash(), SIM.S.orderLog.length]; };
    expect(play(true)).toEqual(play(false));
  });
  it('an order that makes no sense is refused, and he keeps the one he has', () => {
    SIM.init(config(1)); SIM.start(); const was = view(0, 1).order;
    expect(SIM.previewArmy!(0, 1, { kind: 'support', friend: 1 }).refused).toBe('itself');
    SIM.orderArmy!(0, 1, { kind: 'support', friend: 1 }); expect(view(0, 1).order).toEqual(was); expect(SIM.S.reports!.at(-1)).toMatchObject({ side: 0, army: 1, kind: 'cannot' });
  });
  it('every new order replays from the log, also after a trip through JSON', () => {
    const cfg = config(5); SIM.init(cfg); SIM.placeArmy!(0, 2, 0, -300); SIM.orderArmy!(0, 0, { kind: 'hold', x: -190, z: -90 }); SIM.start();
    run(200, () => {
      const s = SIM.S.tick / 30;
      if (s === 5) SIM.orderArmy!(0, 1, { kind: 'round', foe: 0, hand: 'left' }); if (s === 20) SIM.orderArmy!(0, 2, { kind: 'support', friend: 1 });
      if (s === 60) { const us = unitsOf(0, 0).slice(0, 3); SIM.takeUnits!(us); SIM.orderMove(us, -100, 0, true); } if (s === 90) SIM.giveBack!(unitsOf(0, 0).filter(u => u.inHand));
      if (s === 80) SIM.orderArmy!(0, 1, { kind: 'fallBack', x: 0, z: -200 }); if (s === 100) SIM.captainRally(0, 1); if (s === 120) SIM.setAI(1, true);
    });
    const end = SIM.hash(), reports = JSON.stringify(SIM.S.reports), log = JSON.parse(JSON.stringify(SIM.S.orderLog)), ticks = SIM.S.tick;
    expect(new Set(log.map((o: { kind: string }) => o.kind)).size).toBe(8);
    SIM.replay(cfg, log, ticks); expect(SIM.hash()).toBe(end); expect(JSON.stringify(SIM.S.reports)).toBe(reports);
  });
  it('placeArmy moves the army as it stands, into its zone and not onto a friend', () => {
    SIM.init(config(1)); const off = () => unitsOf(0, 2).map(u => [u.mx - view(0, 2).x, u.mz - view(0, 2).z]), was = off();
    SIM.placeArmy!(0, 2, -30, -330); expect(view(0, 2).x).toBeCloseTo(-30, -1); expect(view(0, 2).z).toBeLessThan(-290);
    off().forEach((p, i) => { expect(p[0]).toBeCloseTo(was[i]![0]!, 0); expect(p[1]).toBeCloseTo(was[i]![1]!, 0); });
    SIM.placeArmy!(0, 2, view(0, 1).x, view(0, 1).z); // there stands another
    for (const u of unitsOf(0, 2)) for (const o of unitsOf(0, 1)) expect(Math.hypot(u.mx - o.mx, u.mz - o.mz)).toBeGreaterThan(8);
    SIM.start(); const x = view(0, 2).x; SIM.placeArmy!(0, 2, 200, -200); expect(view(0, 2).x).toBe(x);
  });
});
