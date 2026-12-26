// What makes an order worth giving (#369): men who hold their place, men with a friend behind them, and men hit in the side by a fresh army.
import { describe, expect, it } from 'vitest';
import type { ArmyOrder, Side, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { BACKED, SET, SET_TIME, STRUCK, STRUCK_TIME } from '../../src/sim/generals';
import { ABREAST, armies, begin, config, holding, run, unitsOf, view, type Mids } from './generals-kit';

const heart = (u: Unit): number => (u as unknown as { heart?: number }).heart ?? 0;
const foot = (sd: Side, i: number) => unitsOf(sd, i).filter(u => u.T.cls === 'inf' && u.state === 'ready');
const least = (sd: Side, i: number) => Math.min(...foot(sd, i).map(heart));

describe('set and backed', () => {
  it('men who have stood in their place for a while are steadier, and no longer when they march', () => {
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); run(SET_TIME - 3); expect(foot(0, 1).every(u => heart(u) === 0)).toBe(true);
    run(SET_TIME + 25); expect(foot(0, 1).every(u => heart(u) === SET)).toBe(true); expect(view(0, 1)).toMatchObject({ set: true, backed: false, struck: 0 }); expect(unitsOf(0, 1).filter(u => u.T.cls !== 'inf').every(u => heart(u) === 0)).toBe(true);
    SIM.orderArmy!(0, 1, { kind: 'advance', x: 0, z: -40 }); run(SIM.S.t + 3); expect(foot(0, 1).every(u => heart(u) === 0)).toBe(true);
  });
  it('a friend in support steadies the army before him, and only that one', () => {
    const mids: Mids = [[-190, 110], [0, 110], [0, 205]]; begin(config(1, armies(0, mids, [...holding(0, mids).slice(0, 2), { kind: 'support', friend: 1 }]), armies(1, ABREAST, holding(1)))); run(SET_TIME + 25);
    expect(foot(0, 1).every(u => heart(u) === SET + BACKED)).toBe(true); expect(view(0, 1)).toMatchObject({ set: true, backed: true }); expect(view(0, 0).backed).toBe(false); expect(foot(0, 0).every(u => heart(u) === SET)).toBe(true); expect(foot(0, 2).every(u => heart(u) === 0)).toBe(true);
    SIM.orderArmy!(0, 2, { kind: 'advance', x: 200, z: -200 }); run(SIM.S.t + 3); expect(foot(0, 1).every(u => heart(u) === SET)).toBe(true);
  });
});

describe('struck', () => {
  /** Own army 1 holds against enemy army 0 for a while; then the other one gets its order. */
  const second = (o: ArmyOrder, foe = armies(1, [[0, 110]], [{ kind: 'attack', foe: 0 }]), seed = 1): void => {
    const mids: Mids = [[0, 110], [-170, 150]]; begin(config(seed, armies(0, mids, holding(0, mids)), foe)); SIM.setAI(1, !foe.commands);
    run(300, () => unitsOfFoe().some(u => (u as unknown as { engaged: boolean }).engaged && u.T.cls === 'inf')); run(SIM.S.t + 15); SIM.orderArmy!(0, 1, o);
  };
  const unitsOfFoe = () => SIM.S.units.filter(u => u.side === 1);
  it('an army in a fight that a fresh one hits in the side loses heart, and finds it again', () => {
    second({ kind: 'round', foe: 0, hand: 'left' }); let low = 0, at = 0; run(SIM.S.t + 130, () => { const h = Math.min(...unitsOfFoe().map(heart)); if (h < low) { low = h; at = SIM.S.t; } return low < 0 && SIM.S.t > at + 3; });
    // his general says it, and the screen can show it
    expect(SIM.S.reports!.filter(r => r.kind === 'struck').map(r => [r.side, r.army, r.other])).toEqual([[1, 0, 1]]); expect(view(1, 0).struck).toBeGreaterThan(0.9); expect(view(0, 0).struck).toBe(0);
    expect(low).toBeLessThan(-STRUCK * 0.9); expect(foot(0, 0).every(u => heart(u) >= 0)).toBe(true);
    run(at + STRUCK_TIME + 2); expect(unitsOfFoe().filter(u => u.state === 'ready').every(u => heart(u) > -0.5)).toBe(true);
  });
  it('one that comes on against his front does not do that', () => {
    const mids: Mids = [[0, 110]]; begin(config(1, armies(0, mids), armies(1, mids))); let low = 0; run(150, () => { low = Math.min(low, least(0, 0), least(1, 0)); }); expect(low).toBe(0);
  });
  it('counts against an enemy without generals too', () => {
    const { commands: _, ...one } = armies(1, [[0, 110]]); second({ kind: 'round', foe: 0, hand: 'left' }, one); let low = 0; run(SIM.S.t + 200, () => { low = Math.min(low, ...unitsOfFoe().map(heart)); return low < 0; }); expect(low).toBeLessThan(0);
  });
  it('nobody has a heart without `commands`', () => {
    SIM.init({ seed: 1 }); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start(); run(120); expect(SIM.S.units.every(u => !('heart' in u))).toBe(true);
  });
});
