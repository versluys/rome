// Flat-top hex math for the campaign grid (axial q, r as in the pipeline; see pipeline/README.md).
// Positions are in projected metres: x east, y north. Row and r grow southward, so north is -r.

const SQRT3 = Math.sqrt(3);

/** Centre of hex q, r in projected metres. `radius` is centre to corner (meta.radiusM). */
export function hexCenter(q: number, r: number, radius: number): [number, number] {
  return [radius * 1.5 * q, -radius * SQRT3 * (r + q / 2)];
}

/** The axial hex containing projected point x, y. */
export function hexAt(x: number, y: number, radius: number): [number, number] {
  const fq = ((2 / 3) * x) / radius;
  const fr = ((-1 / 3) * x + (SQRT3 / 3) * -y) / radius;
  // Cube rounding (Red Blob Games): round all three, then fix the one that moved most.
  const fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q + 0, r + 0];
}

/** The six corners of a flat-top hex around cx, cy, counter-clockwise from east. */
export function hexCorners(cx: number, cy: number, radius: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    out.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  return out;
}
