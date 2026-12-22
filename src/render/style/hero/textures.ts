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
    albedo: paint(size, (_x, _y, i) => { const t = Math.pow(big[i]!, 1.5) * 0.7 + streak[i]! * 0.3, pit = Math.max(0, -h[i]! - 0.2); return lerpc(base, dark, Math.max(0, 0.5 - t) * 0.5 + pit * 0.6); }),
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
    albedo: paint(size, (_x, _y, i) => { const g = 0.46 + 0.34 * h[i]! - grime[i]! * 0.12; return [g * 0.95, g * 0.93, g * 0.9]; }),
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

// ---------------------------------------------------------------- eyes and painted shields
const smoothstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Eyeball: v runs from the back of the eye (0) to the front (1). Sclera, iris with fibres, pupil. */
export function eyeTex(size: number, iris: C3, seed: number): MatTex {
  const fib = fbm(size, 32, 2, seed, 0.25);
  const albedo = paint(size, (x, y, i) => {
    const v = y / size, vein = Math.max(0, fib[i]! - 0.62) * 0.8;
    let c: C3 = [0.86 - vein * 0.2, 0.82 - vein * 0.5, 0.78 - vein * 0.5];
    const irisT = smoothstep(0.855, 0.87, v), pupil = smoothstep(0.94, 0.948, v), limbal = Math.exp(-Math.pow((v - 0.864) / 0.007, 2));
    const fibre = 0.8 + 0.25 * Math.sin((x / size) * Math.PI * 2 * 60 + fib[i]! * 6) + (v - 0.86) * 3;
    c = lerpc(c, [iris[0] * fibre, iris[1] * fibre, iris[2] * fibre], irisT);
    c = lerpc(c, [0.03, 0.025, 0.02], Math.max(pupil, limbal * 0.7));
    return c;
  });
  return { albedo, normal: normalMap(new Float32Array(size * size), size, 1), orm: paint(size, () => [1, 0.1, 0]) };
}

/** Painting helper for shield devices: signed-distance layers over a field, then paint wear and grime. */
type Dist = (x: number, y: number) => number;
type Layer = { d: Dist; c: C3 };
function painted(size: number, aspect: number, field: C3, layers: Layer[], seed: number, wearAmt: number, edgeOf: Dist): MatTex {
  const grain = fbm(size, 6, 4, seed), chip = fbm(size, 24, 3, seed + 3), streak = fbm(size, 4, 3, seed + 9, 6), fine = noise(size, 200, seed + 4);
  const h = new Float32Array(size * size), ao = new Float32Array(size * size), rough = new Float32Array(size * size);
  const aa = 1.2 / size;
  const albedo = paint(size, (px, py, i) => {
    const x = px / size, y = 1 - py / size;
    let c = field, ridge = 0;
    for (const L of layers) {
      const d = L.d(x, y);
      c = lerpc(c, L.c, smoothstep(aa, -aa, d));
      ridge = Math.max(ridge, Math.exp(-Math.pow(d / 0.0025, 2)));
    }
    // wear: chips showing the pale gesso, rubbed edges, grime toward the bottom
    const edge = Math.max(0, -edgeOf(x, y));
    const chipped = chip[i]! + smoothstep(0.06, 0, edge) * 0.2 > 0.8 - wearAmt * 0.06;
    const grime = Math.max(0, (0.45 - y) * 0.35) + Math.max(0, streak[i]! - 0.5) * 0.5 + smoothstep(0.05, 0, edge) * 0.35;
    if (chipped) c = lerpc(c, [0.6, 0.53, 0.42], 0.85);
    const k = 1 - grime * wearAmt * 0.4 + (grain[i]! - 0.5) * 0.1 + (fine[i]! - 0.5) * 0.04;
    h[i] = grain[i]! * 0.2 + fine[i]! * 0.05 + (chipped ? -0.25 : 0) + ridge * 0.1;
    ao[i] = 1 - grime * 0.3;
    rough[i] = chipped ? 0.85 : 0.42 + grain[i]! * 0.18 + grime * 0.25;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  return { albedo, normal: normalMap(h, size, 2.5), orm: paint(size, (_x, _y, i) => [ao[i]!, rough[i]!, 0]) };
}

/** Southland shield outline, metres: an oval with a waist, so it reads apart from the other three by shape alone. */
export const SUN_SHIELD = { w: 0.64, h: 1.06 } as const;
/** Radius of the waisted outline at angle ph (0 = the right-hand notch). */
export function waisted(ph: number): number {
  const c = Math.cos(ph), s = Math.sin(ph), e = 1 / Math.hypot(c / (SUN_SHIELD.w / 2), s / (SUN_SHIELD.h / 2));
  return e * (1 - 0.3 * Math.exp(-Math.pow(Math.atan2(Math.abs(s), Math.abs(c)) / 0.3, 2)));
}

/** Southland shield: linen white, a sun-yellow rim, and a sixteen-rayed sun round the boss. */
export function shieldSun(size: number, seed: number): MatTex {
  const white = hexc('#efe8d2'), sun = hexc('#e8b020'), deep = hexc('#a8720e'), { w, h } = SUN_SHIELD;
  const pol = (x: number, y: number) => { const dx = (x - 0.5) * w, dy = (y - 0.5) * h; return [Math.hypot(dx, dy), Math.atan2(dy, dx)] as const; };
  const rel: Dist = (x, y) => { const [r, a] = pol(x, y); return r - waisted(a); }; // metres outside the rim
  const rim: Dist = (x, y) => { const d = rel(x, y); return Math.max(d, -0.042 - d); };
  const line: Dist = (x, y) => Math.abs(rel(x, y) + 0.056) - 0.0032;
  const rays = (r1: number, wd: number, ph: number, grow: number): Dist => (x, y) => {
    const [r, a] = pol(x, y), k = Math.PI / 4, q = (((a + ph) / k) % 1 + 1) % 1 - 0.5, off = Math.abs(q) * k * r;
    return Math.max(off - (wd * (1 - (r - 0.085) / (r1 - 0.085)) + grow), 0.08 - r, r - r1 - grow);
  };
  const P0 = Math.PI / 8, ring: Dist = (x, y) => Math.abs(pol(x, y)[0] - 0.094) - 0.011;
  return painted(size, h / w, white, [
    { d: rim, c: sun }, { d: line, c: deep }, { d: rays(0.152, 0.017, 0, 0.004), c: deep }, { d: rays(0.152, 0.017, 0, 0), c: sun },
    { d: rays(0.205, 0.024, P0, 0.004), c: deep }, { d: rays(0.205, 0.024, P0, 0), c: sun }, { d: ring, c: sun },
  ], seed, 0.5, rel);
}

type P2 = [number, number];
/** Closed smooth outline through the points, `k` steps per span; a point given twice stays a corner. */
function outline(pts: P2[], k: number): P2[] {
  const N = pts.length, out: P2[] = [];
  for (let i = 0; i < N; i++) {
    const a = pts[(i + N - 1) % N]!, b = pts[i]!, c = pts[(i + 1) % N]!, d = pts[(i + 2) % N]!;
    if (b[0] === c[0] && b[1] === c[1]) continue;
    for (let j = 0; j < k; j++) { const t = j / k, f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t); out.push([f(0), f(1)]); }
  }
  return out;
}
/** Signed distance to a closed polygon, negative inside; far points return a cheap bound. */
function polyDist(p: P2[]): Dist {
  const x0 = Math.min(...p.map(q => q[0])), x1 = Math.max(...p.map(q => q[0])), y0 = Math.min(...p.map(q => q[1])), y1 = Math.max(...p.map(q => q[1]));
  return (x, y) => {
    const bx = Math.max(x0 - x, x - x1, y0 - y, y - y1); if (bx > 0.03) return bx;
    let d = Infinity, s = 1;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[i]!, [cx, cy] = p[j]!, ex = cx - ax, ey = cy - ay, wx = x - ax, wy = y - ay, t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
      d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
      if ((ay > y) !== (cy > y) && x < ((cx - ax) * (y - ay)) / (cy - ay) + ax) s = -s;
    }
    return s * Math.sqrt(d);
  };
}

/** Basin shield: obsidian black, a turquoise rim, and a horse's head and mane. An original device. */
export function shieldHorse(size: number, seed: number): MatTex {
  const black = hexc('#1d1d22'), turq = hexc('#2aa39a'), pale = hexc('#c9c6bb');
  const S = 0.27, at = (q: P2): P2 => [0.5 - q[0] * S + 0.012, 0.5 + q[1] * S], D = (pts: P2[], k = 6) => polyDist(outline(pts.map(at), k));
  const head = D([
    [-0.92, -0.72], [-0.92, -0.72], [-0.8, -0.3], [-0.62, 0.12], [-0.38, 0.48], [-0.12, 0.72], [-0.05, 0.77], [-0.05, 0.77], [-0.02, 0.94], [0.05, 1.08], [0.05, 1.08], [0.16, 0.92], [0.2, 0.76], [0.2, 0.76],
    [0.34, 0.62], [0.52, 0.32], [0.72, 0.0], [0.88, -0.2], [0.91, -0.36], [0.8, -0.47], [0.66, -0.44], [0.62, -0.5], [0.5, -0.47], [0.38, -0.3], [0.2, -0.2], [0.04, -0.16], [-0.06, -0.3], [-0.04, -0.58], [0.1, -0.98], [0.1, -0.98], [-0.42, -0.94],
  ]);
  const locks: Dist[] = [];
  const neck: P2[] = [[-0.03, 0.8], [-0.24, 0.66], [-0.42, 0.48], [-0.57, 0.28], [-0.69, 0.06], [-0.79, -0.16], [-0.87, -0.4], [-0.94, -0.62]];
  for (let i = 0; i < neck.length - 1; i++) {
    const [ax, ay] = neck[i]!, [cx, cy] = neck[i + 1]!, dx = cx - ax, dy = cy - ay, l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l, o = 0.045, L = 0.27;
    const a: P2 = [ax + nx * o, ay + ny * o], c: P2 = [cx + nx * o - dx * 0.12, cy + ny * o - dy * 0.12], tip: P2 = [cx + nx * L + dx * 0.55, cy + ny * L + dy * 0.55], mid: P2 = [ax + nx * 0.2 + dx * 0.25, ay + ny * 0.2 + dy * 0.25];
    locks.push(D([a, a, mid, tip, tip, [cx + nx * 0.12 + dx * 0.1, cy + ny * 0.12 + dy * 0.1], c, c], 5));
  }
  const fore = D([[0.12, 0.86], [0.12, 0.86], [0.3, 0.8], [0.5, 0.58], [0.5, 0.58], [0.34, 0.68], [0.2, 0.74], [0.2, 0.74]], 5);
  const mane: Dist = (x, y) => { let d = fore(x, y); for (const l of locks) d = Math.min(d, l(x, y)); return d; };
  const seg = (a: P2, c: P2, w: number): Dist => { const [ax, ay] = at(a), [cx, cy] = at(c), ex = cx - ax, ey = cy - ay; return (x, y) => { const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey))); return Math.hypot(x - ax - ex * t, y - ay - ey * t) - w; }; };
  const [ex, ey] = at([0.27, 0.36]), eye: Dist = (x, y) => Math.hypot((x - ex) * 0.8, (y - ey) * 1.3) - 0.0115, [nx, ny] = at([0.79, -0.27]), nos: Dist = (x, y) => Math.hypot(x - nx, y - ny) - 0.0075;
  const lines = [seg([0.5, 0.33], [0.36, -0.27], 0.0032), seg([0.05, 0.74], [0.13, -0.17], 0.0032), seg([0.43, 0.05], [0.09, 0.32], 0.0032), seg([0.66, -0.37], [0.8, -0.4], 0.0028)];
  const marks: Dist = (x, y) => Math.min(eye(x, y), nos(x, y), ...lines.map(l => l(x, y)));
  const R: Dist = (x, y) => Math.hypot(x - 0.5, y - 0.5);
  return painted(size, 1, black, [
    { d: (x, y) => 0.443 - R(x, y), c: turq }, { d: (x, y) => Math.abs(R(x, y) - 0.425) - 0.0035, c: pale }, { d: mane, c: pale }, { d: head, c: turq }, { d: marks, c: black },
  ], seed, 0.42, (x, y) => R(x, y) - 0.5);
}

// Shield devices in metres. Every shield's texture x runs from the viewer's right to his left, so these flip it back.
const metres = (w: number, h: number, f: Dist): Dist => (x, y) => f((0.5 - x) * w, (y - 0.5) * h);
const smoothPoly = (pts: P2[], k = 6): Dist => polyDist(outline(pts, k));

/** Valley shield: river blue, a red border, and an imperial eagle with raised wings over the river. An original device. */
export function shieldEagle(size: number, w: number, h: number, seed: number): MatTex {
  const blue = hexc('#2348b4'), deep = hexc('#152c74'), white = hexc('#f1ebdc'), gold = hexc('#d0a04a'), red = hexc('#a81a24');
  const M = (f: Dist) => metres(w, h, f), layers: Layer[] = [];
  const rect = (m: number): Dist => (x, y) => Math.max(Math.abs(x) - w / 2 + m, Math.abs(y) - h / 2 + m);
  const put = (d: Dist, c: C3, edge = 0) => { if (edge) layers.push({ d: M((x, y) => d(x, y) - edge), c: deep }); layers.push({ d: M(d), c }); };
  const both = (d: Dist): Dist => (x, y) => d(Math.abs(x), y);
  /** One feather: narrow at the quill, widest past the middle, blunt at the tip. */
  const feather = (bx: number, by: number, deg: number, L: number, wd: number): Dist => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): P2 => [bx + c * u * L - s * v * wd, by + s * u * L + c * v * wd];
    return smoothPoly([at(0, -0.3), at(0.4, -0.46), at(0.8, -0.46), at(0.97, -0.2), at(1, 0.12), at(0.85, 0.44), at(0.4, 0.46), at(0, 0.3)], 5);
  };
  const ring = (r: number, t: number): Dist => (x, y) => Math.abs(Math.hypot(x, y) - r) - t;
  put((x, y) => Math.max(rect(0.018)(x, y), -rect(0.05)(x, y)), red);
  put((x, y) => Math.abs(rect(0.0535)(x, y)) - 0.004, white); put((x, y) => Math.abs(rect(0.066)(x, y)) - 0.0022, gold);
  // the river along the foot
  for (const [y0, t] of [[-0.415, 0.0085], [-0.441, 0.0045]] as const) put((x, y) => Math.max(Math.abs(y - y0 - 0.011 * Math.sin(x * 42)) * 0.92 - t, Math.abs(x) - 0.215), white);
  // tail, and the spear the talons hold
  for (const k of [2, 1]) put(both(feather(0.012 * k, -0.07, -90 + 15 * k, 0.262 - 0.016 * k, 0.05)), white, 0.0035);
  put(feather(0, -0.07, -90, 0.27, 0.052), white, 0.0035);
  put(both((x, y) => Math.max(Math.abs(y + 0.232) - 0.0065, x - 0.19)), gold, 0.003);
  put(both(smoothPoly([[0.18, -0.232], [0.18, -0.232], [0.195, -0.214], [0.236, -0.232], [0.236, -0.232], [0.195, -0.25]], 5)), gold, 0.003);
  put(both(smoothPoly([[0.05, -0.08], [0.105, -0.09], [0.128, -0.14], [0.118, -0.2], [0.095, -0.2], [0.085, -0.15]], 6)), white, 0.0035);
  for (const dx of [-0.018, 0, 0.018]) put(both(smoothPoly([[0.098 + dx * 0.4, -0.196], [0.114 + dx * 0.4, -0.196], [0.115 + dx, -0.236], [0.106 + dx, -0.256], [0.106 + dx, -0.256], [0.097 + dx, -0.234]], 4)), gold, 0.002);
  // wings: flight feathers from the innermost out, then the covering of the arm
  const F: [number, number, number, number, number][] = [[0.07, 0.1, -40, 0.16, 0.042], [0.08, 0.135, -26, 0.172, 0.042], [0.092, 0.17, -12, 0.168, 0.042], [0.104, 0.205, 2, 0.156, 0.042], [0.114, 0.235, 17, 0.153, 0.041], [0.122, 0.26, 34, 0.163, 0.041], [0.122, 0.275, 52, 0.18, 0.041], [0.116, 0.285, 70, 0.192, 0.04], [0.104, 0.285, 86, 0.19, 0.038]];
  for (const f of F) put(both(feather(...f)), white, 0.0035);
  put(both(smoothPoly([[0.02, 0.05], [0.04, 0.13], [0.064, 0.21], [0.082, 0.295], [0.104, 0.325], [0.13, 0.318], [0.146, 0.285], [0.142, 0.24], [0.13, 0.19], [0.118, 0.13], [0.1, 0.07]], 6)), white, 0.0035);
  for (const t of [0.3, 0.52, 0.74]) put(both((x, y) => { const cx = 0.082 + 0.034 * t, cy = 0.09 + 0.2 * t, dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); return Math.max(Math.abs(r - 0.028) - 0.0018, dy * 0.4 - dx + 0.004); }), deep);
  // neck and head, looking to his right
  put(smoothPoly([[-0.085, 0.05], [-0.082, 0.12], [-0.092, 0.142], [-0.092, 0.142], [-0.066, 0.152], [-0.07, 0.178], [-0.07, 0.178], [-0.047, 0.186], [-0.042, 0.212], [-0.052, 0.236], [-0.054, 0.262], [-0.04, 0.281], [-0.008, 0.289], [0.022, 0.281], [0.04, 0.262], [0.062, 0.25], [0.062, 0.25], [0.052, 0.222], [0.078, 0.2], [0.078, 0.2], [0.068, 0.168], [0.096, 0.142], [0.096, 0.142], [0.084, 0.11], [0.085, 0.05]], 5), white, 0.0035);
  put(smoothPoly([[-0.044, 0.274], [-0.044, 0.274], [-0.07, 0.276], [-0.091, 0.262], [-0.096, 0.238], [-0.089, 0.218], [-0.089, 0.218], [-0.08, 0.234], [-0.066, 0.238], [-0.046, 0.23], [-0.046, 0.23]], 5), gold, 0.003);
  put((x, y) => Math.max(Math.hypot(x + 0.027, y - 0.259) - 0.0072, y - 0.2625 - (x + 0.027) * 0.45), deep); put((x, y) => Math.max(Math.abs(y - 0.2655 + (x + 0.027) * -0.45) - 0.0027, Math.abs(x + 0.027) - 0.017), deep);
  put(ring(0.124, 0.0055), gold, 0.003);
  return painted(size, h / w, blue, layers, seed, 0.42, M(rect(0.018)));
}

/** Cascadia shield: bright gold, a fir-green rim, and an orca breaching the length of the oval. An original device. */
export function shieldOrca(size: number, w: number, h: number, seed: number): MatTex {
  const gold = hexc('#f0b226'), fir = hexc('#1c5230'), ink = hexc('#10301f'), pale = hexc('#f1e8cf'), M = (f: Dist) => metres(w, h, f);
  const ell: Dist = (x, y) => Math.hypot(x / (w / 2), y / (h / 2)), E: Dist = (x, y) => (ell(x, y) - 1) * (w / 2);
  // body: a line from nose to tail with a half width at each point
  const mid: P2[] = [[0.088, 0.432], [0.066, 0.375], [0.032, 0.28], [0.006, 0.17], [-0.008, 0.05], [-0.008, -0.08], [0.006, -0.2], [0.026, -0.3], [0.034, -0.345]], hw = [0.027, 0.056, 0.083, 0.1, 0.106, 0.092, 0.062, 0.031, 0.021];
  const side = (i: number, k: number): P2 => { const a = mid[Math.max(0, i - 1)]!, c = mid[Math.min(mid.length - 1, i + 1)]!, dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy); return [mid[i]![0] - (dy / l) * hw[i]! * k, mid[i]![1] + (dx / l) * hw[i]! * k]; };
  const idx = mid.map((_p, i) => i), body = smoothPoly([...idx.map(i => side(i, 1)), ...idx.slice().reverse().map(i => side(i, -1))], 7);
  const dorsal = smoothPoly([[-0.05, 0.235], [-0.05, 0.235], [-0.118, 0.2], [-0.19, 0.128], [-0.232, 0.06], [-0.232, 0.06], [-0.168, 0.085], [-0.1, 0.075], [-0.06, 0.06], [-0.06, 0.06]], 6);
  const flipper = smoothPoly([[0.07, 0.235], [0.12, 0.215], [0.176, 0.165], [0.212, 0.1], [0.2, 0.074], [0.17, 0.08], [0.12, 0.115], [0.07, 0.14]], 6);
  const flukes = smoothPoly([[0.018, -0.335], [-0.012, -0.362], [-0.06, -0.388], [-0.104, -0.42], [-0.104, -0.42], [-0.05, -0.418], [0.0, -0.412], [0.036, -0.396], [0.036, -0.396], [0.075, -0.404], [0.12, -0.4], [0.163, -0.388], [0.163, -0.388], [0.128, -0.362], [0.08, -0.348], [0.052, -0.332]], 6);
  const orca: Dist = (x, y) => Math.min(body(x, y), dorsal(x, y), flipper(x, y), flukes(x, y));
  const belly = smoothPoly([[0.1, 0.4], ...[1, 2, 3, 4, 5, 6].map(i => side(i, [0, 0.8, 0.86, 0.88, 0.88, 0.86, 0.72][i]!)), ...[6, 5, 4, 3, 2, 1].map(i => side(i, [0, 0.42, 0.44, 0.52, 0.4, 0.2, 0.35][i]!))] as P2[], 6);
  const lens = (cx: number, cy: number, deg: number, a: number, b: number): Dist => { const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180); return (x, y) => { const u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c; return (Math.hypot(u / a, v / b) - 1) * b; }; };
  return painted(size, h / w, gold, [
    { d: M((x, y) => Math.max(E(x, y), -0.034 - E(x, y))), c: fir }, { d: M((x, y) => Math.abs(E(x, y) + 0.0375) - 0.0036), c: pale },
    { d: M((x, y) => orca(x, y) - 0.006), c: pale }, { d: M(orca), c: ink }, { d: M((x, y) => Math.max(belly(x, y), -flipper(x, y) + 0.004)), c: pale },
    { d: M(lens(0.034, 0.345, 66, 0.031, 0.0125)), c: pale }, { d: M(lens(0.066, 0.375, 66, 0.0055, 0.0045)), c: pale }, { d: M(lens(-0.066, -0.1, 82, 0.05, 0.013)), c: pale },
    // sword cuts down to the lime wood
    ...([[-0.2, 0.3, -0.06, 0.2], [0.13, 0.33, 0.21, 0.19], [-0.24, -0.02, -0.13, -0.16], [0.06, -0.12, 0.23, -0.2], [-0.16, -0.24, -0.02, -0.3], [0.17, 0.02, 0.24, -0.08], [-0.05, 0.46, 0.05, 0.38]] as const).flatMap(([ax, ay, bx, by]) => {
      const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey, cut = (g: number): Dist => (x, y) => { const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2)); return Math.hypot(x - ax - ex * t, y - ay - ey * t) - (0.0045 * Math.sin(Math.PI * Math.min(0.97, t + 0.03)) + g); };
      return [{ d: M(cut(0.0016)), c: hexc('#3a2a18') }, { d: M(cut(-0.0004)), c: hexc('#b89a6a') }];
    }),
  ], seed, 1.25, M(E));
}
