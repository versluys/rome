// Right-drag deployment (issue #62): the player drags a line on the ground and the selected units
// spread along it, facing across it, each with a front rank sized to its share of the line.
// This file only computes where each unit goes. The orders it turns into are in actions.ts
// (deploy), and they are ordinary logged sim orders: orderMove, turnUnits and setWidth.

/** What the layout needs to know about a unit. */
export interface DeployUnit {
  readonly id: number;
  /** Men in the unit now. */ readonly n: number;
  /** Metres between files and between ranks, in the unit's current formation. */ readonly sp: number; readonly rk: number;
  /** Where the unit stands now, to keep units from crossing each other on the way. */ readonly mx: number; readonly mz: number;
}

/** Where one unit should end up. */
export interface Placement {
  readonly id: number;
  readonly x: number; readonly z: number;
  /** Facing, radians, in the sim's convention: forward is (sin face, cos face). */ readonly face: number;
  /** Men in the front rank, at least 4 (the sim's minimum) and at most the unit's men. */ readonly files: number;
  /** Footprint for the drag preview, metres. */ readonly width: number; readonly depth: number;
}

/** Metres left between neighbouring units on the line. */
export const DEPLOY_GAP = 3;

/** Formation spacing factors the sim uses for each formation (sp across, rk front to back). */
export function formSpacing(form: string, loose: boolean): { sp: number; rk: number } {
  if (form === 'testudo') return { sp: 0.78, rk: 0.8 };
  if (form === 'wall') return { sp: 0.85, rk: 0.9 };
  if (form === 'phalanx') return { sp: 0.9, rk: 0.9 };
  return loose ? { sp: 1.75, rk: 1.35 } : { sp: 1, rk: 1 };
}

/**
 * The facing for a line from a to b: across the line, toward the side the camera looks at.
 * camFx, camFz is the camera's forward direction on the ground.
 */
export function lineFacing(ax: number, az: number, bx: number, bz: number, camFx: number, camFz: number): number {
  let nx = bz - az, nz = -(bx - ax);
  if (nx * camFx + nz * camFz < 0) { nx = -nx; nz = -nz; }
  return Math.atan2(nx, nz);
}

/**
 * Spread units along the line from a to b, all facing `face`. Each unit gets a share of the line
 * in proportion to its natural width (men times spacing), units keep their left-to-right order,
 * and DEPLOY_GAP metres are left between neighbours. The line is where the front rank stands:
 * the sim places a unit by its centre, so each placement sits half a block behind the line.
 */
export function layoutLine(units: readonly DeployUnit[], ax: number, az: number, bx: number, bz: number, face: number): Placement[] {
  if (!units.length) return [];
  const L = Math.hypot(bx - ax, bz - az);
  const rx = Math.cos(face), rz = -Math.sin(face); // the right hand of a unit facing `face`
  const fx = Math.sin(face), fz = Math.cos(face); // its forward direction
  // Walk the line from the left end to the right end, as seen facing forward.
  let sx = ax, sz = az, ex = bx, ez = bz;
  if ((bx - ax) * rx + (bz - az) * rz < 0) { sx = bx; sz = bz; ex = ax; ez = az; }
  const dx = L > 1e-6 ? (ex - sx) / L : rx, dz = L > 1e-6 ? (ez - sz) / L : rz;
  const sorted = [...units].sort((p, q) => (p.mx * rx + p.mz * rz) - (q.mx * rx + q.mz * rz) || p.id - q.id);
  const natural = sorted.map(u => Math.max(1, u.n) * u.sp), total = natural.reduce((a, b) => a + b, 0);
  const usable = Math.max(0, L - DEPLOY_GAP * (sorted.length - 1));
  const out: Placement[] = [];
  let at = 0;
  sorted.forEach((u, i) => {
    const share = usable * natural[i]! / total;
    const files = Math.max(4, Math.min(Math.max(4, u.n), Math.round(share / u.sp)));
    const front = Math.min(files, Math.max(1, u.n));
    const width = front * u.sp, depth = Math.ceil(Math.max(1, u.n) / front) * u.rk;
    const c = at + share / 2, back = (depth - u.rk) / 2;
    out.push({ id: u.id, x: sx + dx * c - fx * back, z: sz + dz * c - fz * back, face, files, width, depth });
    at += share + DEPLOY_GAP;
  });
  return out;
}

/** Signed angle from a to b, in -PI..PI. */
export function angleTo(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
