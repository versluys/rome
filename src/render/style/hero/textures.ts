// Procedural textures for the hero soldiers (issue #73). Owned by the Art agent.
// Everything is generated at load from seeded noise: no image files, nothing to download.
// Each material gets an albedo, a normal map (from a height field) and an ORM map
// (red = ambient occlusion, green = roughness, blue = metalness), all tiling seamlessly.

export type Tex = { size: number; data: Uint8Array };
type Field = Float32Array;

const fract = (x: number) => x - Math.floor(x);
function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tiling value noise with `cells` lattice cells across the tile. */
export function noise(size: number, cells: number, seed: number, stretchY = 1): Field {
  const out = new Float32Array(size * size), cy = Math.max(1, Math.round(cells / stretchY));
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cy, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
      const x0 = ix % cells, x1 = (ix + 1) % cells, y0 = iy % cy, y1 = (iy + 1) % cy;
      const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
      out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}

/** Fractal noise: octaves of tiling value noise, normalised to 0..1. */
export function fbm(size: number, cells: number, oct: number, seed: number, stretchY = 1): Field {
  const out = new Float32Array(size * size);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = noise(size, cells << o, seed + o * 17, stretchY);
    for (let i = 0; i < out.length; i++) out[i] = out[i]! + n[i]! * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / tot;
  return out;
}

/** Normal map (tangent space, +Y up in the green channel) from a tiling height field. */
export function normalMap(h: Field, size: number, strength: number): Tex {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x + size - 1) % size)]!, r = h[y * size + ((x + 1) % size)]!;
      const u = h[((y + size - 1) % size) * size + x]!, dn = h[((y + 1) % size) * size + x]!;
      let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= il; ny *= il; nz *= il;
      const i = (y * size + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  return { size, data: d };
}

/** RGBA texture from a per-pixel function. */
export function paint(size: number, f: (x: number, y: number, i: number) => [number, number, number, number?]): Tex {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x, c = f(x, y, i), k = i * 4;
      d[k] = clamp255(c[0]); d[k + 1] = clamp255(c[1]); d[k + 2] = clamp255(c[2]); d[k + 3] = clamp255(c[3] ?? 1);
    }
  }
  return { size, data: d };
}
const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
// sRGB albedo helpers: colours are authored in sRGB 0..1.
export type C3 = [number, number, number];
export const hexc = (h: string): C3 => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const lerpc = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface MatTex { albedo: Tex; normal: Tex; orm: Tex }

// ---------------------------------------------------------------- metals
/** Hand-worked metal: hammer dimples, fine polish streaks, darker grime in low spots. */
export function metalTex(size: number, base: C3, dark: C3, rough: [number, number], metal: number, seed: number, dimples = 1): MatTex {
  const big = fbm(size, 4, 4, seed), streak = fbm(size, 8, 3, seed + 5, 8), h = new Float32Array(size * size);
  // hammer dimples: random shallow cups on a jittered grid
  const cells = 14, rr = size / cells;
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const px = (cx + hash(cx, cy, seed)) * rr, py = (cy + hash(cx, cy, seed + 1)) * rr, rad = rr * (0.5 + 0.5 * hash(cx, cy, seed + 2));
      for (let y = Math.floor(py - rad); y <= py + rad; y++) {
        for (let x = Math.floor(px - rad); x <= px + rad; x++) {
          const dx = x - px, dy = y - py, dd = (dx * dx + dy * dy) / (rad * rad);
          if (dd < 1) { const i = ((y + size) % size) * size + ((x + size) % size); h[i] = h[i]! - (1 - dd) * (1 - dd) * dimples; }
        }
      }
    }
  }
  for (let i = 0; i < h.length; i++) h[i] = h[i]! * 0.6 + big[i]! * 0.8 + streak[i]! * 0.25;
  return {
    albedo: paint(size, (_x, _y, i) => { const t = Math.pow(big[i]!, 1.5) * 0.7 + streak[i]! * 0.3; return lerpc(base, dark, 1 - t * 1.25); }),
    normal: normalMap(h, size, 2.2),
    orm: paint(size, (_x, _y, i) => [1, rough[0] + (rough[1] - rough[0]) * (1 - big[i]!) * (0.6 + streak[i]! * 0.6), metal]),
  };
}

/** Riveted mail: rows of interlinked rings, offset every other row. One tile holds 16 x 16 rings. */
export function mailTex(size: number, seed: number): MatTex {
  const rings = 16, cell = size / rings, h = new Float32Array(size * size), ao = new Float32Array(size * size).fill(0.35);
  const grime = fbm(size, 4, 3, seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let best = 0, occ = 0.25;
      // check nearby ring centres (rows alternate by half a cell)
      for (let ry = -1; ry <= 1; ry++) {
        const row = Math.floor(y / cell) + ry, off = (row & 1) * 0.5;
        for (let rx = -1; rx <= 1; rx++) {
          const col = Math.floor(x / cell - off) + rx;
          const cx = (col + 0.5 + off) * cell, cy = (row + 0.5) * cell;
          let dx = x - cx, dy = (y - cy) * 1.15;
          dx -= Math.round(dx / size) * size; dy -= Math.round(dy / size) * size;
          const d = Math.sqrt(dx * dx + dy * dy) / cell, ringR = 0.48, w = 0.13;
          const t = 1 - Math.abs(d - ringR) / w;
          if (t > 0) {
            // rings lean: upper half of each ring sits higher, so the row above overlaps the row below
            const lean = 0.6 + 0.4 * (dy < 0 ? 1 : 0.55);
            const v = Math.sqrt(t) * lean;
            if (v > best) { best = v; occ = 0.55 + 0.45 * v; }
          }
        }
      }
      h[y * size + x] = best; ao[y * size + x] = occ;
    }
  }
  return {
    albedo: paint(size, (_x, _y, i) => { const g = 0.36 + 0.3 * h[i]! - grime[i]! * 0.12; return [g * 0.95, g * 0.93, g * 0.9]; }),
    normal: normalMap(h, size, 5),
    orm: paint(size, (_x, _y, i) => [ao[i]!, 0.32 + (1 - h[i]!) * 0.35 + grime[i]! * 0.15, h[i]! > 0.05 ? 1 : 0.6]),
  };
}

// ---------------------------------------------------------------- cloth, leather, wood, skin, hair
/** Wool twill: a diagonal weave with soft fibre noise. `stripes` paints a sett (plaid) if given. */
export function clothTex(size: number, base: C3, seed: number, stripes?: { sett: [C3, number][]; scale: number }): MatTex {
  const fib = fbm(size, 16, 3, seed), blot = fbm(size, 3, 3, seed + 9), h = new Float32Array(size * size);
  const threads = 64;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * threads, v = (y / size) * threads;
      const warp = Math.floor(u), weft = Math.floor(v), over = ((warp + weft) % 4) < 2; // 2/2 twill
      const fu = fract(u), fv = fract(v);
      const thread = over ? Math.sin(Math.PI * fu) : Math.sin(Math.PI * fv);
      h[y * size + x] = thread * 0.7 + fib[y * size + x]! * 0.5 + (over ? 0.15 : 0);
    }
  }
  let settCol: ((p: number) => C3) | null = null;
  if (stripes) {
    const total = stripes.sett.reduce((s, [, w]) => s + w, 0);
    settCol = (p: number) => {
      let q = fract(p) * total * 2; if (q > total) q = 2 * total - q; // mirrored sett, like a real tartan
      for (const [c, w] of stripes.sett) { if (q < w) return c; q -= w; }
      return stripes.sett[0]![0];
    };
  }
  return {
    albedo: paint(size, (x, y, i) => {
      let c = base;
      if (settCol) {
        const a = settCol((x / size) * stripes!.scale), b = settCol((y / size) * stripes!.scale);
        const u = Math.floor((x / size) * threads), v = Math.floor((y / size) * threads), over = ((u + v) % 4) < 2;
        c = over ? lerpc(a, b, 0.3) : lerpc(b, a, 0.3);
      }
      const k = 0.8 + 0.25 * h[i]! - 0.12 * blot[i]!;
      return [c[0] * k, c[1] * k, c[2] * k];
    }),
    normal: normalMap(h, size, 1.6),
    orm: paint(size, (_x, _y, i) => [0.75 + 0.25 * h[i]!, 0.82 + 0.15 * fib[i]!, 0]),
  };
}

export function leatherTex(size: number, base: C3, seed: number): MatTex {
  const crease = fbm(size, 6, 5, seed), pore = noise(size, 128, seed + 3), wear = fbm(size, 3, 3, seed + 7);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = Math.abs(crease[i]! - 0.5) * 2 * 0.8 + pore[i]! * 0.15;
  return {
    albedo: paint(size, (_x, _y, i) => { const k = 0.7 + 0.45 * h[i]! + 0.25 * (wear[i]! - 0.5); return [base[0] * k, base[1] * k, base[2] * k]; }),
    normal: normalMap(h, size, 2.5),
    orm: paint(size, (_x, _y, i) => [0.8 + 0.2 * h[i]!, 0.55 + 0.3 * (1 - wear[i]!), 0]),
  };
}

export function woodTex(size: number, base: C3, seed: number): MatTex {
  const warp = fbm(size, 4, 4, seed), fine = fbm(size, 32, 2, seed + 4, 16);
  const ring = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; ring[i] = fract((x / size) * 9 + warp[i]! * 2.5) ; ring[i] = Math.pow(ring[i]!, 3) * 0.6 + fine[i]! * 0.5;
  }
  return {
    albedo: paint(size, (_x, _y, i) => { const k = 0.75 + 0.35 * ring[i]!; return [base[0] * k, base[1] * k * 0.97, base[2] * k * 0.92]; }),
    normal: normalMap(ring, size, 1.4),
    orm: paint(size, (_x, _y, i) => [1, 0.6 + 0.25 * ring[i]!, 0]),
  };
}

/** Skin: low-frequency colour mottling (warmer cheeks come from geometry tint) and fine pores. */
export function skinTex(size: number, base: C3, seed: number): MatTex {
  const mott = fbm(size, 5, 4, seed), pore = noise(size, 160, seed + 2), fine = fbm(size, 40, 2, seed + 6);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = fine[i]! * 0.5 - pore[i]! * 0.35;
  return {
    albedo: paint(size, (_x, _y, i) => { const m = mott[i]! - 0.5; return [base[0] * (1 + m * 0.18), base[1] * (1 + m * 0.08 - 0.03 * pore[i]!), base[2] * (1 - m * 0.05)]; }),
    normal: normalMap(h, size, 1.2),
    orm: paint(size, (_x, _y, i) => [1, 0.52 + 0.12 * fine[i]! + 0.1 * pore[i]!, 0]),
  };
}

/** Hair or horsehair: long strands running along v. */
export function hairTex(size: number, base: C3, tip: C3, seed: number): MatTex {
  const strand = fbm(size, 48, 3, seed, 24), clump = fbm(size, 8, 2, seed + 3, 8);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = strand[i]! * 0.8 + clump[i]! * 0.4;
  return {
    albedo: paint(size, (_x, y, i) => { const c = lerpc(base, tip, Math.pow(strand[i]!, 2) * 0.8 + (y / size) * 0.0); const k = 0.65 + 0.6 * h[i]!; return [c[0] * k, c[1] * k, c[2] * k]; }),
    normal: normalMap(h, size, 3),
    orm: paint(size, (_x, _y, i) => [0.6 + 0.4 * h[i]!, 0.45 + 0.2 * (1 - strand[i]!), 0]),
  };
}

/** Packed earth and trodden grass for the display ground. */
export function groundTex(size: number, seed: number): MatTex {
  const a = fbm(size, 6, 5, seed), b = fbm(size, 24, 3, seed + 8), pebble = noise(size, 90, seed + 2);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = a[i]! * 0.6 + b[i]! * 0.5 + (pebble[i]! > 0.82 ? (pebble[i]! - 0.82) * 4 : 0);
  const earth = hexc('#5b4a36'), dry = hexc('#7d6a4a'), grass = hexc('#4d5a2c');
  return {
    albedo: paint(size, (_x, _y, i) => {
      let c = lerpc(earth, dry, b[i]!);
      c = lerpc(c, grass, Math.max(0, Math.min(1, (a[i]! - 0.45) * 3)) * 0.85);
      const k = 0.75 + 0.4 * h[i]!; return [c[0] * k, c[1] * k, c[2] * k];
    }),
    normal: normalMap(h, size, 3),
    orm: paint(size, (_x, _y, i) => [0.8 + 0.2 * h[i]!, 0.88, 0]),
  };
}
