// The camera over real ground (#229): it stays above the hills, looks over what stands between it and its target, and
// starts a battle from where both armies can be seen. Arithmetic only.
type HeightFn = (x: number, z: number) => number;
export interface View { x: number; z: number; alpha: number; beta: number; radius: number }

/** How far the camera keeps from the ground, metres. */
const ROOM = 3.5;
/** The steepest it may look down to see over a hill. */
const LOWEST = 0.35;

/** The eye of a view whose target stands `up` metres over the ground. */
function eyeOf(H: HeightFn, v: View, beta = v.beta, up = 1): [number, number, number] {
  const s = Math.sin(beta) * v.radius;
  return [v.x + s * Math.cos(v.alpha), H(v.x, v.z) + up + v.radius * Math.cos(beta), v.z + s * Math.sin(v.alpha)];
}
/** Nothing of the ground between two points, but for the last bit before the first. */
export function sees(H: HeightFn, ax: number, ay: number, az: number, bx: number, by: number, bz: number, room = 0): boolean {
  const n = Math.max(8, Math.min(48, Math.ceil(Math.hypot(bx - ax, bz - az) / 7)));
  for (let i = 1; i <= n; i++) { const t = i / n; if (H(ax + (bx - ax) * t, az + (bz - az) * t) + room * t > ay + (by - ay) * t) return false; }
  return true;
}
/** How much the view has to tilt down to clear the ground between target and eye, radians. 0 when it is clear already. */
export function dipFor(H: HeightFn, v: View): number {
  const y = H(v.x, v.z) + 1.5;
  for (let d = 0; v.beta - d > LOWEST; d += 0.03) { const [ex, ey, ez] = eyeOf(H, v, v.beta - d); if (sees(H, v.x, y, v.z, ex, ey, ez, ROOM)) return d; }
  return Math.max(0, v.beta - LOWEST);
}

/** Half the height of the picture as the tangent of an angle, and the parts of it the bars cover at the top and the bottom. */
export interface Frame { readonly tan: number; readonly top: number; readonly bottom: number }
/** The view at the start: `home`, or as little farther out and higher as it takes to see the middle of every unit. */
export function startView(H: HeightFn, home: View, units: readonly { readonly mx: number; readonly mz: number }[], frame: Frame): View {
  let best = home, most = -1;
  const tries: View[] = [];
  for (const r of [1, 1.12, 1.25, 1.4, 1.6, 1.8, 2.05]) for (const b of [0, 0.08, 0.16, 0.25, 0.35, 0.46]) tries.push({ ...home, radius: home.radius * r, beta: home.beta - b });
  const cost = (v: View): number => (v.radius / home.radius - 1) * 1.1 + (home.beta - v.beta) * 1.6;
  for (const v of tries.sort((a, b) => cost(a) - cost(b))) {
    const [ex, ey, ez] = eyeOf(H, v);
    if (dipFor(H, v) > 0) continue;
    const down = Math.PI / 2 - v.beta;
    const seen = units.filter(u => {
      const y = H(u.mx, u.mz) + 1.6, a = Math.atan2(ey - y, Math.hypot(u.mx - ex, u.mz - ez)) - down, at = Math.tan(a) / frame.tan; // -1 at the top of the picture, 1 at the bottom
      return at > -1 + 2 * frame.top && at < 1 - 2 * frame.bottom && sees(H, u.mx, y, u.mz, ex, ey, ez);
    }).length;
    if (seen > most) { most = seen; best = v; }
    if (seen === units.length) break;
  }
  return best;
}
