// The height of the ground, remembered on a grid (#369). The open field's height is a sum of waves that takes a while to work
// out, and a big battle asks for it tens of thousands of times a frame. The waves are longer than 100 m, so on a grid of 2 m
// a man stands less than a centimetre from where he would. Each point is worked out the first time somebody stands near it.
type HeightFn = (x: number, z: number) => number;
const CELL = 2;

/** `H` on a grid over a field `half` metres to each side of the middle. Outside it, `H` itself. */
export function gridded(H: HeightFn, half: number): HeightFn {
  const n = Math.ceil(2 * half / CELL) + 1, v = new Float32Array(n * n).fill(NaN);
  const at = (i: number, j: number): number => { const k = j * n + i; let h = v[k]!; if (h !== h) h = v[k] = H(i * CELL - half, j * CELL - half); return h; };
  return (x, z) => {
    const fx = (x + half) / CELL, fz = (z + half) / CELL, i = Math.floor(fx), j = Math.floor(fz);
    if (!(i >= 0 && j >= 0 && i < n - 1 && j < n - 1)) return H(x, z);
    const u = fx - i, w = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}
