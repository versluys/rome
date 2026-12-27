// What a general says before he goes is what then happens (#369): the time to the first blow, whether there is a way round, and what he is doing now.
import { describe, expect, it } from 'vitest';
import type { ArmyOrder, Side, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { ABREAST, armies, begin, config, holding, run, said, unitsOf, view } from './generals-kit';

const engaged = (u: Unit) => (u as unknown as { engaged: boolean }).engaged;
const foot = (sd: Side, i: number) => unitsOf(sd, i).filter(u => u.T.cls === 'inf' && u.state === 'ready');
const WAYS: ArmyOrder[] = [0, 1, 2].flatMap(foe => (['left', 'right'] as const).map(hand => ({ kind: 'round' as const, foe, hand })));
const strikes = (i: number): number => { const t0 = SIM.S.t; run(t0 + 300, () => foot(0, i).some(engaged)); return SIM.S.t - t0; };

describe('the time to the first blow', () => {
  it('counts that the enemy comes too, before the battle and in it', () => {
    for (const at of [0, 1, 20]) {
      SIM.init(config(2)); SIM.setAI(0, false); SIM.setAI(1, false); const o = { kind: 'attack', foe: 1 } as const; let eta = SIM.previewArmy!(0, 1, o).eta!;
      SIM.start(); if (at) { const v = view(0, 1); SIM.orderArmy!(0, 1, { kind: 'hold', x: v.x, z: v.z }); run(at); eta = SIM.previewArmy!(0, 1, o).eta!; SIM.orderArmy!(0, 1, o); }
      const took = strikes(1); expect(took).toBeGreaterThan(20); expect(Math.abs(took - eta)).toBeLessThan(12);
    }
  });
  it('counts it too when the enemy has no generals', () => {
    const { commands: _, ...one } = armies(1, [[0, 110]]); begin(config(1, armies(0, [[0, 110]]), one)); SIM.setAI(1, true); run(12, () => { if (SIM.S.tick === 1) SIM.orderArmy!(0, 0, { kind: 'hold', x: 0, z: -124 }); });
    const walks = SIM.S.units.filter(u => u.side === 1 && u.T.cls === 'inf').some(u => u.mz < 100), eta = SIM.previewArmy!(0, 0, { kind: 'attack', foe: 0 }).eta!; SIM.orderArmy!(0, 0, { kind: 'attack', foe: 0 });
    expect(walks).toBe(true); expect(Math.abs(strikes(0) - eta)).toBeLessThan(15);
  });
});

describe('the way round', () => {
  it('is refused to an army that is in a fight, and not to one that stands beside it', () => {
    let tied = 0;
    for (const seed of [1, 2]) {
      begin(config(seed)); run(200, () => foot(0, 1).filter(engaged).length >= 3); expect(foot(0, 1).some(engaged)).toBe(true); const was = view(0, 1).order;
      for (const o of WAYS) { tied++; expect(SIM.previewArmy!(0, 1, o).refused).toBe('busy'); }
      SIM.orderArmy!(0, 1, WAYS[0]!); expect(view(0, 1).order).toEqual(was);
    }
    expect(tied).toBe(12);
  });
  it('once he has said yes he does not give up in the first seconds, though a fight is close by', () => {
    // his friend fights before him; he is close enough to it to count as fighting himself, but his foot is free
    let asked = 0; const hot = () => { const G = (SIM.S as unknown as { generals: { side: number; i: number; hot: boolean; hotT: number }[] }).generals.find(g => !g.side && g.i === 2)!; return G.hot && SIM.S.t - G.hotT > 12; };
    for (const seed of [9, 11]) {
      SIM.init(config(seed)); SIM.setAI(0, false); SIM.setAI(1, true); SIM.placeArmy!(0, 2, view(0, 1).x, view(0, 1).z - 130); SIM.start();
      for (const i of [0, 1]) SIM.orderArmy!(0, i, { kind: 'hold', x: view(0, i).x, z: view(0, i).z }); SIM.orderArmy!(0, 2, { kind: 'support', friend: 1 });
      let way: ArmyOrder | undefined; run(180, () => { if (SIM.S.tick % 30 || !hot()) return false; way = WAYS.find(o => !SIM.previewArmy!(0, 2, o).refused); return !!way; });
      if (!way) continue;
      asked++; SIM.orderArmy!(0, 2, way); const t = SIM.S.t; run(t + 12); expect(said(0, 2, 'cannot').filter(r => r.t >= t)).toEqual([]);
      expect(view(0, 2).order.kind === 'round' || said(0, 2, 'done').some(r => r.t >= t)).toBe(true);
    }
    expect(asked).toBeGreaterThan(1);
  });
});

describe('the strike into the flank', () => {
  // two hold, the third stands behind one of them and goes round the enemy who fights him
  const NEW: ArmyOrder = { kind: 'round', foe: 0, hand: 'left' };
  const stand = (seed: number) => {
    SIM.init(config(seed, armies(0, [[-190, 110], [0, 110], [-190, 240]]))); SIM.setAI(0, false); SIM.setAI(1, true);
    for (const i of [0, 1]) SIM.orderArmy!(0, i, { kind: 'hold', x: view(0, i).x, z: view(0, i).z }); SIM.orderArmy!(0, 2, { kind: 'support', friend: 0 }); SIM.start();
    run(200, () => view(1, 0).foe !== null && ['even', 'winning', 'losing', 'help'].includes(view(1, 0).state));
  };
  const wants = () => (SIM.S as unknown as { generals: { side: number; i: number; wants: { kind: string }[] }[] }).generals.find(g => !g.side && g.i === 2)!.wants.map(w => w.kind);
  it('comes, and about when he said', () => {
    let struck = 0, asked = 0; const off: number[] = [];
    for (const seed of [4, 5, 6, 7]) for (const late of [0, 20]) {
      stand(seed); run(SIM.S.t + late); const p = SIM.previewArmy!(0, 2, NEW), t = SIM.S.t; expect(p.refused).toBeUndefined(); asked++; SIM.orderArmy!(0, 2, NEW);
      run(t + 200, () => view(0, 2).order.kind !== 'round'); if (!wants().includes('done') && !said(0, 2, 'done').some(r => r.t >= t)) continue;
      struck++; off.push(Math.abs(p.eta! - (SIM.S.t - t)) / (SIM.S.t - t));
    }
    expect(asked).toBe(8); expect(struck).toBeGreaterThanOrEqual(6); expect(off.sort((a, b) => a - b)[off.length >> 1]!).toBeLessThan(0.25);
  });
  it('is refused to a reserve whose men are on their way into the fight already', () => {
    let seen = 0;
    for (const seed of [4, 5]) {
      stand(seed); const goes = () => foot(0, 2).filter(u => { const o = (u as unknown as { order: { kind: string; target?: Unit } }).order; return !engaged(u) && o.kind === 'attack' && !!o.target && Math.hypot(o.target.mx - u.mx, o.target.mz - u.mz) < 55; }).length;
      run(SIM.S.t + 150, () => goes() > foot(0, 2).length * 0.3); if (goes() <= foot(0, 2).length * 0.3) continue;
      seen++; expect(SIM.previewArmy!(0, 2, NEW).refused).toBe('busy');
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('what he is doing', () => {
  it('changes with the order, not a second later', () => {
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); expect([0, 1, 2].some(i => view(0, i).state === 'waiting')).toBe(false);
    begin(config(1)); expect([0, 1, 2].map(i => view(0, i).state)).toEqual(['marching', 'marching', 'marching']); expect(view(0, 1).eta).toBeGreaterThan(20);
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); run(60, () => view(0, 0).state === 'inPlace' && view(0, 2).state === 'inPlace'); expect(view(0, 0).state).toBe('inPlace');
    SIM.orderArmy!(0, 0, { kind: 'advance', x: -190, z: -30 }); expect(view(0, 0).state).toBe('marching'); expect(view(0, 0).eta).toBeGreaterThan(20);
    SIM.orderArmy!(0, 2, { kind: 'hold', x: view(0, 2).x, z: view(0, 2).z }); expect(view(0, 2).state).toBe('inPlace'); // he stands there already
  });
});
