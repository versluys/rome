// Flat strips laid on the relief, for roads and region borders. A strip is a center line cut into
// short pieces and widened into rows of vertices that each take the ground's height, so it bends over
// ridges instead of cutting through them.

export interface Ribbon { positions: number[]; colors: number[]; indices: number[] }
export type Rgba = readonly [number, number, number, number];

/** One lengthwise row of a strip: how far it sits from the center (fraction of the half width) and its color. */
export interface Row { at: number; color: Rgba }

/** Cut a line into pieces no longer than `step`, keeping its own corners. */
export function resample(line: readonly (readonly [number, number])[], step: number): [number, number][] {
  const out: [number, number][] = [];
  line.forEach(([x, z], i) => {
    if (i) {
      const [px, pz] = line[i - 1]!;
      const n = Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / step));
      for (let k = 1; k < n; k++) out.push([px + ((x - px) * k) / n, pz + ((z - pz) * k) / n]);
    }
    out.push([x, z]);
  });
  return out;
}

/** Append one strip. `half` gives the half width (km) at each point, so an edge can waver. `climb`
 * caps how far (km) its edges may rise above its center, so water lies near level and steep banks hide its edges. */
export function addRibbon(out: Ribbon, line: readonly [number, number][], rows: readonly Row[], half: (i: number) => number, groundY: (x: number, z: number) => number, lift: number, climb = Infinity): void {
  const n = line.length, m = rows.length;
  if (n < 2) return;
  const base = out.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const [ax, az] = line[Math.max(0, i - 1)]!, [bx, bz] = line[Math.min(n - 1, i + 1)]!, [x, z] = line[i]!;
    const len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len, nz = (bx - ax) / len, h = half(i), top = groundY(x, z) + climb;
    for (const row of rows) {
      const px = x + nx * h * row.at, pz = z + nz * h * row.at;
      out.positions.push(px, Math.min(groundY(px, pz), top) + lift, pz);
      out.colors.push(...row.color);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < m - 1; k++) {
    const a = base + i * m + k, b = a + 1, c = a + m, d = c + 1;
    out.indices.push(a, b, c, b, d, c);
  }
}
