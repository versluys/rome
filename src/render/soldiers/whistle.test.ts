import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import type { Projectile } from '../sim-view';
import { Whistle } from './whistle';

const arrow = (whistle: boolean): Projectile => ({ x: 0, y: 2, z: 0.8, vx: 0, vy: 3, vz: 27, kind: 0, ...(whistle && { whistle }) }) as unknown as Projectile;

describe('the arrow that whistles (#359)', () => {
  it('leaves rings in the air that fade, and is gone when it has come down', () => {
    const s = new Scene(new NullEngine()), w = new Whistle(s), a = arrow(true), m = s.getMeshByName('whistle')! as unknown as { thinInstanceCount: number };
    expect([w.hears(a), w.hears(arrow(false))]).toEqual([true, false]);
    for (let t = 0; t < 0.5; t += 0.05) w.frame([a], t); expect(m.thinInstanceCount).toBeGreaterThan(6);
    for (let t = 0.5; t < 1.6; t += 0.05) w.frame([], t); expect(m.thinInstanceCount).toBe(0);
  });
});
