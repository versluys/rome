// How a general carries out each of the six orders (#369), what he tells, and what he leaves alone.
import { describe, expect, it } from 'vitest';
import type { ArmyOrder, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { ABREAST, armies, begin, config, holding, run, said, unitsOf, view, type Mids } from './generals-kit';

interface Inner extends Unit { engaged: boolean; order: { kind: string; x: number; z: number } }
const inner = (us: readonly Unit[]) => us as readonly Inner[];
const foot = (us: readonly Unit[]) => inner(us).filter(u => u.T.cls === 'inf' && u.state === 'ready');
/** Everybody holds. Then own army `i` gets the order. */
const order = (o: ArmyOrder, i = 1, seed = 1, mids: Mids = ABREAST) => { begin(config(seed, armies(0, mids, holding(0, mids)), armies(1, ABREAST, holding(1)))); run(1); const p = SIM.previewArmy!(0, i, o); SIM.orderArmy!(0, i, o); return p; };
/** Seconds from the order until `done` holds. */
const until = (limit: number, done: () => boolean) => { const t0 = SIM.S.t; let t = -1; run(t0 + limit, () => { if (done()) t = SIM.S.t - t0; return t >= 0; }); return t; };
const near = (took: number, eta: number | null) => { expect(took).toBeGreaterThan(0); expect(eta).not.toBeNull(); expect(Math.abs(took - eta!)).toBeLessThan(Math.max(12, eta! * 0.25)); };

describe('the six orders', () => {
  it('advance: takes the ground in the time he said, tells it and holds it', () => {
    const p = order({ kind: 'advance', x: 30, z: -20 }); near(until(150, () => said(0, 1, 'done').length > 0), p.eta);
    expect(Math.hypot(view(0, 1).x - 30, view(0, 1).z + 20)).toBeLessThan(15); expect(view(0, 1).order).toMatchObject({ kind: 'hold' });
  });
  it('hold: stands in place and is not drawn out of it by an enemy who attacks', () => {
    begin(config(2, armies(0, ABREAST, holding(0)), armies(1, ABREAST, [holding(1)[0]!, { kind: 'attack', foe: 1 }, holding(1)[2]!]))); expect(until(60, () => view(0, 1).state === 'inPlace')).toBeGreaterThan(0);
    const { x, z } = view(0, 1); run(170); expect(said(0, 1, 'met').length).toBe(1); expect(Math.hypot(view(0, 1).x - x, view(0, 1).z - z)).toBeLessThan(35);
  });
  it('attack: meets the army he was sent at, in the time he said, and stops when it is broken', () => {
    const p = order({ kind: 'attack', foe: 1 }); near(until(200, () => foot(unitsOf(0, 1)).some(u => u.engaged)), p.eta); expect(view(0, 1).foe).toBe(1);
    begin(config(3, armies(0, ABREAST, [{ kind: 'attack', foe: 1 }, { kind: 'attack', foe: 1 }, { kind: 'attack', foe: 1 }]), armies(1, ABREAST, holding(1)))); expect(until(500, () => view(1, 1).state === 'broken')).toBeGreaterThan(0);
    run(SIM.S.t + 35); expect([0, 1, 2].every(i => view(0, i).state === 'broken' || view(0, i).order.kind === 'hold')).toBe(true); expect([0, 1, 2].some(i => said(0, i, 'done').length > 0)).toBe(true);
  });
  it('attack: goes in too when an enemy who only stands there has skirmishers out beside his line, with nothing left to throw', () => {
    const kit = [['heavy', -34, 0, 40], ['heavy', 0, 0, 40], ['heavy', 34, 0, 40], ['rr_legate', 0, 42, 16], ['skirm', 88, -30, 20]] as const, mids: Mids = [[0, 110]];
    begin(config(1, armies(0, mids, [{ kind: 'attack', foe: 0 }], {}, kit.slice(0, 4)), armies(1, mids, holding(1, mids), {}, kit)));
    for (const s of unitsOf(1, 0).find(u => u.T.cls === 'skirm')!.soldiers as unknown as { ammo: number }[]) s.ammo = 0;
    expect(until(150, () => foot(unitsOf(0, 0)).some(u => u.engaged))).toBeGreaterThan(0);
  });
  it('attack: goes after an enemy who leaves while the javelins fly', () => {
    const mids: Mids = [[0, 110]]; begin(config(1, armies(0, mids, [{ kind: 'attack', foe: 0 }]), armies(1, mids, holding(1, mids)))); expect(until(150, () => view(0, 0).state === 'even')).toBeGreaterThan(0);
    for (const u of unitsOf(1, 0) as unknown as { mx: number; mz: number; cz: number; soldiers: { z: number }[] }[]) { u.cz += 150; u.mz += 150; for (const s of u.soldiers) s.z += 150; } SIM.orderArmy!(1, 0, { kind: 'hold', x: 0, z: 300 });
    const z = view(0, 0).z; run(SIM.S.t + 40); expect(view(0, 0).z).toBeGreaterThan(z + 30);
  });
  it('round: left and right are two ways, wide of the enemy, and the last leg comes in from that side', () => {
    begin(config(1, armies(0, [[0, 110]]), armies(1, [[0, 110]], holding(1, [[0, 110]])))); const [l, r] = (['left', 'right'] as const).map(hand => SIM.previewArmy!(0, 0, { kind: 'round', foe: 0, hand })); const e = view(1, 0);
    for (const [p, s] of [[l!, -1], [r!, 1]] as const) { // he looks north, so his right is the east
      expect(p.refused).toBeUndefined(); expect(p.path.length).toBeGreaterThan(2); const q = p.path, end = q.at(-1)!, before = q.at(-2)!;
      expect((end[0] - e.x) * s).toBeGreaterThan(100); expect(Math.abs(end[1] - e.z)).toBeLessThan(40); expect((before[0] - e.x) * s).toBeGreaterThan((end[0] - e.x) * s - 1);
      const straight = Math.hypot(end[0] - q[0]![0], end[1] - q[0]![1]), way = q.reduce((d, a, i) => (i ? d + Math.hypot(a[0] - q[i - 1]![0], a[1] - q[i - 1]![1]) : 0), 0); expect(way).toBeGreaterThan(straight * 1.05);
    }
    expect(l!.path).not.toEqual(r!.path); expect(l!.path.some((a, i) => a[0] * (r!.path[i]?.[0] ?? 0) > 100)).toBe(false);
  });
  it('round: he keeps his men together on the way, strikes in the time he said and then it is an attack', () => {
    const o = { kind: 'round', foe: 0, hand: 'left' } as const, p = order(o, 0); let wide = 0;
    near(until(250, () => { const us = foot(unitsOf(0, 0)), v = view(0, 0); if (v.order.kind === 'round' && v.state === 'marching') wide = Math.max(wide, ...us.map(u => Math.hypot(u.mx - v.x, u.mz - v.z))); return us.some(u => u.engaged); }), p.eta);
    expect(wide).toBeLessThan(90); run(SIM.S.t + 60); expect(view(0, 0).order).toEqual({ kind: 'attack', foe: 0 });
  });
  it('round: no way between two armies that stand close, and he says so', () => {
    const tight: Mids = [[-190, 110], [0, 110], [190, 110]]; begin(config(1, armies(0, tight, holding(0)), armies(1, tight, holding(1)))); const was = view(0, 1).order;
    expect(SIM.previewArmy!(0, 1, { kind: 'round', foe: 1, hand: 'left' })).toEqual({ eta: null, path: [], refused: 'closed' });
    SIM.orderArmy!(0, 1, { kind: 'round', foe: 1, hand: 'left' }); expect(view(0, 1).order).toEqual(was); expect(said(0, 1, 'cannot').length).toBe(1);
  });
  it('support: stands behind his friend, and goes in when the friend is in trouble', () => {
    const p = order({ kind: 'support', friend: 1 }, 2), before = said(0, 2, 'inPlace').length; near(until(200, () => said(0, 2, 'inPlace').length > before), p.eta); expect(view(0, 1).z - view(0, 2).z).toBeGreaterThan(70); expect(Math.abs(view(0, 1).x - view(0, 2).x)).toBeLessThan(25);
    SIM.orderArmy!(1, 0, { kind: 'attack', foe: 1 }); SIM.orderArmy!(1, 1, { kind: 'attack', foe: 1 }); expect(until(300, () => said(0, 2, 'relieves').length > 0)).toBeGreaterThan(0);
    expect(said(0, 2, 'relieves')[0]!.other).toBe(1); expect(until(60, () => foot(unitsOf(0, 2)).some(u => u.engaged))).toBeGreaterThan(0); expect(view(0, 2).order.kind).toBe('support');
  });
  it('fallBack: with the enemy near he goes back line by line, and stands at the new place', () => {
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, [holding(1)[0]!, { kind: 'attack', foe: 1 }, holding(1)[2]!]))); expect(until(100, () => foot(unitsOf(1, 1)).some(u => u.mz < 0))).toBeGreaterThan(0);
    const o = { kind: 'fallBack', x: 0, z: -250 } as const, p = SIM.previewArmy!(0, 1, o); SIM.orderArmy!(0, 1, o); let ticks = 0, covered = 0;
    near(until(200, () => { if (view(0, 1).order.kind === 'fallBack') { ticks++; if (foot(unitsOf(0, 1)).some(u => u.order.kind === 'hold')) covered++; } return said(0, 1, 'done').length > 0; }), p.eta);
    expect(covered / ticks).toBeGreaterThan(0.7); expect(view(0, 1).z).toBeLessThan(-215);
  });
});

describe('what a general tells', () => {
  it('no more than one thing in 15 s unless it is urgent, and broken is the last word', () => {
    for (const seed of [1, 2, 3]) {
      begin(config(seed)); let gone = 0; run(420);
      for (const sd of [0, 1] as const) for (const i of [0, 1, 2]) {
        const all = said(sd, i); all.forEach((r, k) => { if (k && !['help', 'broken', 'fellBack'].includes(r.kind)) expect(r.t - all[k - 1]!.t).toBeGreaterThanOrEqual(14.9); });
        const help = all.filter(r => r.kind === 'help'); help.forEach((r, k) => { if (k) expect(r.t - help[k - 1]!.t).toBeGreaterThanOrEqual(59.9); });
        const b = all.findIndex(r => r.kind === 'broken'); if (b >= 0) { gone++; expect(b).toBe(all.length - 1); expect(view(sd, i).state).toBe('broken'); }
      }
      expect(gone).toBeGreaterThan(0);
    }
  });
});

describe('units in the player\'s hand', () => {
  it('are left alone by the general until he gets them back, and he asks for those that are forgotten', () => {
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1))); const us = foot(unitsOf(0, 1)).slice(0, 2); SIM.takeUnits!(us); SIM.orderMove(us, 0, -60); expect(us.every(u => u.inHand)).toBe(true);
    SIM.orderArmy!(0, 1, { kind: 'fallBack', x: 0, z: -300 }); let bad = 0; run(45, () => { for (const u of us) if (u.order.kind === 'attack') bad++; });
    expect(bad).toBe(0); for (const u of us) expect(u.mz).toBeGreaterThan(-90); expect(view(0, 1).z).toBeLessThan(-150);
    run(75); expect(said(0, 1, 'asksBack').length).toBeGreaterThan(0);
    SIM.giveBack!(us); expect(us.some(u => u.inHand)).toBe(false); run(SIM.S.t + 20); expect(us.some(u => u.order.kind !== 'hold' || u.engaged || u.state !== 'ready' || u.mz < -100)).toBe(true);
  });
});
