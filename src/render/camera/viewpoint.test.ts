import { describe, expect, it } from 'vitest';
import { SIM } from '../../sim';
import { viewOf, type UnitView } from '../sim-view';
import { Viewpoint, ZoomPush, type Ridden } from './viewpoint';

type Fake = { -readonly [K in Exclude<keyof Ridden, 'soldiers'>]: Ridden[K] } & { soldiers: { alive: boolean; vx: number; vz: number; x: number; z: number }[] };

/** A line of men along x, facing +z, standing on its anchor. */
function line(n: number): Fake {
  const soldiers = Array.from({ length: n }, (_, i) => ({ alive: true, vx: 0, vz: 0, x: i - (n - 1) / 2, z: 0 }));
  const u: Fake = { state: 'ready', mx: 0, mz: 0, cx: 0, cz: 0, a: 0, curFiles: n, T: { sp: 1 }, soldiers };
  return u;
}
function centre(u: Fake): void {
  const l = u.soldiers.filter(s => s.alive);
  u.mx = l.reduce((a, s) => a + s.x, 0) / l.length; u.mz = l.reduce((a, s) => a + s.z, 0) / l.length;
}

describe('first-person viewpoint', () => {
  it('starts at the centroid of the living men', () => {
    const u = line(20); u.soldiers.slice(0, 6).forEach(s => { s.alive = false; }); centre(u);
    const v = new Viewpoint(u);
    expect(u.mx).toBeCloseTo(3);
    expect(v.at(0)).toEqual([u.mx, u.mz]);
    for (let i = 0; i < 90; i++) v.advance(1 / 30);
    expect(v.x).toBeCloseTo(3); // and stays there
  });

  it('does not move when a flank dies', () => {
    const u = line(20), v = new Viewpoint(u);
    u.soldiers.slice(0, 8).forEach(s => { s.alive = false; }); centre(u);
    expect(u.mx).toBeCloseTo(4); // the centroid jumps 4 m
    for (let i = 0; i < 150; i++) v.advance(1 / 30);
    expect(Math.abs(v.x)).toBeLessThan(1e-6);
  });

  it('glides when the sim re-centres the anchor, and never jumps', () => {
    const u = line(20), v = new Viewpoint(u);
    u.cx = 5; u.soldiers.forEach(s => { s.x += 5; }); centre(u);
    let far = 0;
    for (let i = 0; i < 150; i++) { const x = v.x; v.advance(1 / 30); far = Math.max(far, Math.abs(v.x - x)); }
    expect(far).toBeLessThan(0.35);
    expect(v.x).toBeCloseTo(5, 1);
  });

  it('goes with the men when they leave the anchor behind', () => {
    const u = line(20), v = new Viewpoint(u);
    for (let i = 0; i < 300; i++) { u.soldiers.forEach(s => { s.vx = 6; s.x += 0.2; }); centre(u); v.advance(1 / 30); }
    expect(u.mx).toBeCloseTo(60);
    expect(Math.abs(u.mx - v.x)).toBeLessThan(6.5);
  });

  it('is drawn between ticks where the men are drawn', () => {
    const u = line(4), v = new Viewpoint(u);
    for (const s of u.soldiers) { s.vz = 2; s.z += 2 / 30; }
    u.cz = 2 / 30; centre(u); v.advance(1 / 30);
    expect(v.at(0)[1]).toBeCloseTo(2 / 30); expect(v.at(-1 / 30)[1]).toBeCloseTo(0);
  });

  it('stays inside every unit through a whole battle, without a jolt', () => {
    const S = viewOf(SIM.init({ seed: 7 })); SIM.setAI(0, true); SIM.start();
    const vs = S.units.map((u: UnitView) => ({ u, v: new Viewpoint(u) }));
    let ticks = 0, lost = 0, fastest = 0;
    for (let i = 0; i < 30 * 420 && !S.over; i++) {
      SIM.step(SIM.DT);
      for (const { u, v } of vs) {
        if (!SIM.active(u)) continue;
        const x = v.x, z = v.z; v.advance(SIM.DT);
        fastest = Math.max(fastest, Math.hypot(v.x - x, v.z - z) / SIM.DT - (u.T.run ?? 0));
        if (u.state !== 'ready') continue;
        let near = Infinity; for (const s of u.soldiers) if (s.alive) near = Math.min(near, Math.hypot(s.x - v.x, s.z - v.z));
        ticks++; if (near > 6) lost++;
      }
    }
    expect(fastest).toBeLessThan(8); // never faster than the men can run plus the glide
    expect(lost / ticks).toBeLessThan(0.005); // a unit fighting in two halves can have nobody in its middle
  });
});

describe('zooming past the limit', () => {
  it('needs a deliberate push', () => {
    const p = new ZoomPush(1.7, 700);
    expect(p.push(1.2, 0)).toBe(false); expect(p.push(1.2, 100)).toBe(false);
    expect(p.push(1.2, 200)).toBe(true); // 1.2 cubed is 1.73
    expect(p.push(1.2, 300)).toBe(false); // it fires once, then starts over
  });
  it('starts over after a pause or a turn back', () => {
    const p = new ZoomPush(1.7, 700);
    p.push(1.5, 0); expect(p.push(1.5, 1000)).toBe(false);
    p.push(0.9, 1100); expect(p.push(1.5, 1200)).toBe(false); expect(p.push(1.5, 1300)).toBe(true);
  });
});
