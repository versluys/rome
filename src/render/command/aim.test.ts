import { describe, expect, it } from 'vitest';
import { backOf, orderFor, sameMark } from './aim';
import { beside } from './labels';
import { hull, inside, leave, reach, strike, together, type P } from './geometry';
import { placesOf } from './stands';
import { byArmy, verdictOfArmies } from '../hud/overlays';

// Side 0 stands in the south and looks north; side 1 the other way.
const south = { x: 100, z: -140, facing: 0 }, north = { x: -50, z: 140, facing: Math.PI };

describe('what a tap means while an army is picked', () => {
  it('is the order the target names', () => {
    expect(orderFor({ on: 'own', army: 1 }, 1, south)).toEqual({ kind: 'hold', x: 100, z: -140 });
    expect(orderFor({ on: 'own', army: 2 }, 1, south)).toEqual({ kind: 'support', friend: 2 });
    expect(orderFor({ on: 'foe', army: 0 }, 1, south)).toEqual({ kind: 'attack', foe: 0 });
    expect(orderFor({ on: 'round', army: 0, hand: 'left' }, 1, south)).toEqual({ kind: 'round', foe: 0, hand: 'left' });
  });
  it('is to take ground ahead of the army and to fall back behind it, for both sides', () => {
    expect(orderFor({ on: 'ground', x: 0, z: 20 }, 0, south).kind).toBe('advance'); expect(orderFor({ on: 'ground', x: 0, z: -300 }, 0, south).kind).toBe('fallBack');
    expect(orderFor({ on: 'ground', x: 0, z: 20 }, 0, north).kind).toBe('advance'); expect(orderFor({ on: 'ground', x: 0, z: 300 }, 0, north).kind).toBe('fallBack');
  });
  it('falls back behind the army and never off the field', () => {
    expect(backOf(south, 500)).toMatchObject({ kind: 'fallBack', z: -250 }); expect(backOf(north, 500)).toMatchObject({ z: 250 }); expect(backOf({ ...south, z: -450 }, 500)).toMatchObject({ z: -475 });
  });
  it('knows when the pointer still means the same', () => {
    expect(sameMark({ on: 'foe', army: 1 }, { on: 'foe', army: 1 })).toBe(true); expect(sameMark({ on: 'foe', army: 1 }, { on: 'own', army: 1 })).toBe(false);
    expect(sameMark({ on: 'round', army: 1, hand: 'left' }, { on: 'round', army: 1, hand: 'right' })).toBe(false); expect(sameMark(null, { on: 'foe', army: 1 })).toBe(false);
  });
});

describe('the ways round an enemy army', () => {
  it('stand at its flanks, but never over its name, also when he looks from the other side', () => {
    expect(beside({ x: 500, w: 150 }, 300, 720, 90)).toEqual([300, 720]); expect(beside({ x: 500, w: 150 }, 480, 520, 90)).toEqual([376, 624]); expect(beside({ x: 500, w: 150 }, 520, 480, 90)).toEqual([624, 376]);
  });
});

describe('shapes on the ground', () => {
  const box: P[] = [[-10, -5], [10, -5], [10, 5], [-10, 5]];
  it('round an army hold all its points', () => { const h = hull(box, 3); for (const [x, z] of [...box, [0, 0], [12, 0]] as P[]) expect(inside(h, x, z)).toBe(true); expect(inside(h, 14, 0)).toBe(false); });
  it('let one unit far away stand by itself', () => { const near = Array.from({ length: 9 }, (_, i) => ({ x: i * 20, z: 0 })); expect(together([...near, { x: 900, z: 300 }])).toEqual(near); expect(together(near)).toHaveLength(9); });
  it('start an arrow at the edge of the army', () => { const p = leave([[0, 0], [100, 0]], hull(box, 0)); expect(p[0]![0]).toBeGreaterThan(9); expect(p[p.length - 1]).toEqual([100, 0]); });
  it('measure how far it reaches as somebody sees it', () => { const r = reach(box, 0, 0, Math.PI / 2); expect(r.ahead).toBeCloseTo(10); expect(r.right).toBeCloseTo(5); });
  it('find the ground under a look, and none in the sky', () => { const H = (x: number): number => (x > 50 ? 10 : 0), p = strike({ x: 0, y: 30, z: 0 }, { x: 0.8, y: -0.6, z: 0 }, H)!; expect(p[0]).toBeCloseTo(40, 1); expect(strike({ x: 0, y: 30, z: 0 }, { x: 0.8, y: 0.6, z: 0 }, H)).toBeNull(); });
});

describe('how the armies stand', () => {
  const home: P[] = [[-300, -140], [0, -140], [300, -140]];
  it('has every army once, and the one behind supports the one before it', () => {
    for (const k of ['side', 'behind', 'left', 'right'] as const) { const p = placesOf(k, home, -1, 200); expect(p.map(q => q.army).sort()).toEqual([0, 1, 2]); for (const q of p) if (q.order) { expect(q.at[1]).toBe(-340); expect(q.order.kind).toBe('support'); } expect(p.filter(q => q.order)).toHaveLength(k === 'side' ? 0 : 1); }
  });
});

describe('the results of a grand battle', () => {
  it('have one line for each general, with all his men', () => {
    const u = (side: 0 | 1, army: number, killed: number) => ({ side, army, name: 'x', start: 40, killed, fled: 1, n: 39 - killed, kills: 3 }), got = byArmy([u(0, 0, 5), u(0, 0, 6), u(0, 1, 7), u(1, 0, 8)], [['Marcelo', 'Aurelio'], ['Segomar']]);
    expect(got.map(r => [r.side, r.name, r.start, r.killed, r.fled, r.n, r.kills])).toEqual([[0, 'Marcelo', 80, 11, 2, 67, 6], [0, 'Aurelio', 40, 7, 1, 32, 3], [1, 'Segomar', 40, 8, 1, 31, 3]]);
  });
  it('count men who were still running as fled, not as left', () => {
    const u = (state: 'ready' | 'routing', n: number) => ({ side: 1 as const, army: 0, name: 'x', start: 40, killed: 10, fled: 30 - n, n, kills: 0, state });
    expect(byArmy([u('ready', 25), u('routing', 20)], [[], ['Hakon']])[0]).toMatchObject({ start: 80, killed: 20, fled: 35, n: 25 });
  });
  it('are named by how much of the winner still stands, for both sides alike', () => {
    const end = (n: number, winner: 0 | 1 | -1) => ({ winner, tick: 0, units: [{ side: 0 as const, name: 'a', start: 100, killed: 0, fled: 0, n: winner === 0 ? n : 0, kills: 0 }, { side: 1 as const, name: 'b', start: 100, killed: 0, fled: 0, n: winner === 1 ? n : 0, kills: 0 }] });
    expect([90, 64, 40, 20].map(n => verdictOfArmies(end(n, 0), 0))).toEqual(['Heroic Victory', 'Clear Victory', 'Close Victory', 'Pyrrhic Victory']);
    expect([90, 64, 40, 20].map(n => verdictOfArmies(end(n, 1), 0))).toEqual(['Crushing Defeat', 'Clear Defeat', 'Narrow Defeat', 'Narrow Defeat']); expect(verdictOfArmies(end(0, -1), 0)).toBe('Mutual Ruin');
  });
});
