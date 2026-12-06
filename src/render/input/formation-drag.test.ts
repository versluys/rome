import { describe, expect, it } from 'vitest';
import { DEPLOY_GAP, angleTo, layoutLine, lineFacing, type DeployUnit } from './formation-drag';

const unit = (id: number, n: number, mx: number, mz = 0, sp = 1): DeployUnit => ({ id, n, sp, rk: 1, mx, mz });

describe('right-drag deployment layout', () => {
  it('faces away from the camera, across the line', () => {
    // Camera looks north (+z); a line drawn west to east faces north.
    expect(lineFacing(-10, 0, 10, 0, 0, 1)).toBeCloseTo(0);
    // Drawn east to west, still north.
    expect(lineFacing(10, 0, -10, 0, 0, 1)).toBeCloseTo(0);
    // Camera looks east; a line drawn north to south faces east (PI/2).
    expect(lineFacing(0, 10, 0, -10, 1, 0)).toBeCloseTo(Math.PI / 2);
  });

  it('sizes a single unit to the line, front rank on the line', () => {
    const [p] = layoutLine([unit(0, 120, 0)], -15, 0, 15, 0, 0);
    expect(p!.files).toBe(30);
    expect(p!.depth).toBe(4);
    // Facing north (+z): four ranks 1 m apart, so the centre is 1.5 m behind the front rank.
    expect(p!.x).toBeCloseTo(0); expect(p!.z).toBeCloseTo(-1.5);
  });

  it('keeps files between 4 and the unit size', () => {
    expect(layoutLine([unit(0, 120, 0)], 0, 0, 1, 0, 0)[0]!.files).toBe(4);
    expect(layoutLine([unit(0, 20, 0)], -100, 0, 100, 0, 0)[0]!.files).toBe(20);
  });

  it('shares the line in proportion to unit width and keeps left-to-right order', () => {
    // Facing north, right is +x. Unit 1 stands west of unit 0, so it takes the west end.
    const ps = layoutLine([unit(0, 100, 50), unit(1, 50, -50)], -75, 0, 75 + DEPLOY_GAP, 0, 0);
    const byId = new Map(ps.map(p => [p.id, p]));
    expect(byId.get(1)!.x).toBeLessThan(byId.get(0)!.x);
    expect(byId.get(0)!.files).toBe(Math.round(byId.get(1)!.files * 2));
    for (const p of ps) expect(p.face).toBe(0);
  });

  it('normalises angles', () => {
    expect(angleTo(0, 3 * Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
    expect(angleTo(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });
});
