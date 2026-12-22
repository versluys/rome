// Write 4 x 4 world matrices straight into thin-instance buffers at offset o (column layout Babylon expects).

/** Translate to (x, y, z) and turn by yaw a about the vertical axis. */
export function setY(b: Float32Array, o: number, x: number, y: number, z: number, a: number): void {
  const c = Math.cos(a), s = Math.sin(a);
  b[o] = c; b[o + 1] = 0; b[o + 2] = -s; b[o + 3] = 0; b[o + 4] = 0; b[o + 5] = 1; b[o + 6] = 0; b[o + 7] = 0;
  b[o + 8] = s; b[o + 9] = 0; b[o + 10] = c; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
}

/** Stand at (x, y, z) facing yaw a, tilted by k (0 upright to 1) onto a slope that rises gx per metre east and gz per metre north. */
export function setG(b: Float32Array, o: number, x: number, y: number, z: number, a: number, gx: number, gz: number, k: number): void {
  const ux0 = -gx * k, uz0 = -gz * k, ul = Math.hypot(ux0, 1, uz0), ux = ux0 / ul, uy = 1 / ul, uz = uz0 / ul, s = Math.sin(a), c = Math.cos(a), d = s * ux + c * uz;
  let fx = s - ux * d, fy = -uy * d, fz = c - uz * d; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  b[o] = uy * fz - uz * fy; b[o + 1] = uz * fx - ux * fz; b[o + 2] = ux * fy - uy * fx; b[o + 3] = 0; b[o + 4] = ux; b[o + 5] = uy; b[o + 6] = uz; b[o + 7] = 0;
  b[o + 8] = fx; b[o + 9] = fy; b[o + 10] = fz; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
}

/** Scale by (sx, sy, sz) and translate to (x, y, z), no turn (a dust puff). */
export function setS(b: Float32Array, o: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
  b[o] = sx; b[o + 1] = 0; b[o + 2] = 0; b[o + 3] = 0; b[o + 4] = 0; b[o + 5] = sy; b[o + 6] = 0; b[o + 7] = 0;
  b[o + 8] = 0; b[o + 9] = 0; b[o + 10] = sz; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
}

/** Yaw, then roll by r about the forward axis (a horse falling on its side). */
export function setYR(b: Float32Array, o: number, x: number, y: number, z: number, yaw: number, r: number): void {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), c = Math.cos(r), s = Math.sin(r);
  b[o] = c * cy; b[o + 1] = s; b[o + 2] = -c * sy; b[o + 3] = 0; b[o + 4] = -s * cy; b[o + 5] = c; b[o + 6] = s * sy; b[o + 7] = 0;
  b[o + 8] = sy; b[o + 9] = 0; b[o + 10] = cy; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
}

/** Yaw, then pitch by p (a soldier falling forward or back, a missile in flight). */
export function setYP(b: Float32Array, o: number, x: number, y: number, z: number, yaw: number, p: number): void {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(p), sp = Math.sin(p);
  b[o] = cy; b[o + 1] = 0; b[o + 2] = -sy; b[o + 3] = 0; b[o + 4] = sp * sy; b[o + 5] = cp; b[o + 6] = sp * cy; b[o + 7] = 0;
  b[o + 8] = cp * sy; b[o + 9] = -sp; b[o + 10] = cp * cy; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
}
