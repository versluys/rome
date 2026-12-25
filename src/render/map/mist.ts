// The mist at the edge of the world (#319). The map used to end in straight lines: where the heightmap stops, where the
// plane under it stops, and in the sky behind. Now everything beyond the last hex goes over into mist little by little,
// and past that there is nothing but mist. It is painted into the pictures of the ground (relief.ts, base.ts), so it
// lies on the hills as well as on the sea and costs nothing while the map moves. No hex that is in play has any of it,
// and whatever stands on the map is drawn over it.
import { hexAt } from './hexmath';

type Rgb = readonly [number, number, number];
/** The mist far out, where the sky has the same color, and its deepest shade and brightest top close by. */
export const MIST: Rgb = [143, 160, 171];
const SHADE: Rgb = [122, 140, 153], LIGHT: Rgb = [176, 190, 198];
/** Km a cell of the field: read between the cells, so nobody sees them. */
const CELL = 6;
/** The mist begins this far beyond the last hex, km, and is whole this much farther out. */
const FROM = 13, FULL = 88;
/** Beyond this it has no more billows, from this far on they fade: the edge of the plane lies farther out than that. */
const PLAIN = 300, FADING = 150;
/** The land beyond the heightmap is flat and without detail. The mist is at least this thick where that begins, over so many km. Where both are open sea nothing is to be hidden. */
const SEAM = 0.97, SEAM_KM = 40;

const smooth = (t: number): number => { const u = t < 0 ? 0 : t > 1 ? 1 : t; return u * u * (3 - 2 * u); };
/** Smooth noise between 0 and 1 over world km. */
function noise(x: number, z: number): number {
  const at = (i: number, j: number): number => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
/** Banks of it, 0 to 1. The ground they lie on is bent first, so that none of them has a straight side. */
function billows(x: number, z: number): number {
  const u = x + 70 * (noise(x / 58 + 5, z / 58) - 0.5) + 26 * (noise(x / 21, z / 21 + 9) - 0.5), v = z + 70 * (noise(x / 58, z / 58 + 17) - 0.5) + 26 * (noise(x / 21 + 13, z / 21) - 0.5);
  return 0.42 * noise(u / 88, v / 57) + 0.34 * noise(u / 37 + 7, v / 25 + 3) + 0.24 * noise(u / 16 + 31, v / 12 + 11);
}

export interface Box { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }

export class Mist {
  /** What the plane under the map has to cover, km. */
  readonly rect: Box;
  private readonly w: number; private readonly h: number;
  /** How thick it is in each cell and how light, 0 to 1. */
  private readonly thick: Float32Array; private readonly light: Float32Array;

  /** `hexes`: every hex of the grid, by id. `ground`: what the heightmap covers, km. `isLand`: also beyond the heightmap, as far as is known. */
  constructor(hexes: ReadonlySet<string>, radiusM: number, ground: Box, isLand: (x: number, z: number) => boolean) {
    const R = radiusM / 1000, b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const id of hexes) { const [q, r] = id.split(',').map(Number) as [number, number], x = 1.5 * R * q, z = -Math.sqrt(3) * R * (r + q / 2); b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z); }
    const out = PLAIN + 30, minX = b.minX - out, minZ = b.minZ - out, w = this.w = Math.ceil((b.maxX + out - minX) / CELL), h = this.h = Math.ceil((b.maxZ + out - minZ) / CELL), far = new Float32Array(w * h).fill(1e6);
    this.rect = { minX, maxX: minX + w * CELL, minZ, maxZ: minZ + h * CELL };
    const X = (i: number) => minX + (i + 0.5) * CELL, Z = (j: number) => minZ + (j + 0.5) * CELL;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = X(i), z = Z(j); if (x > b.minX - R && x < b.maxX + R && z > b.minZ - R && z < b.maxZ + R && hexes.has(hexAt(x * 1000, z * 1000, radiusM).join())) far[j * w + i] = 0; }
    // How far each cell is from the nearest one in play: once down the map and once up it.
    const D = Math.SQRT2, pass = (o: number, s: 1 | -1): void => {
      const i = o % w, back = i - s >= 0 && i - s < w, on = i + s >= 0 && i + s < w, up = o - s * w, row = up >= 0 && up < w * h;
      let d = far[o]!;
      if (back) d = Math.min(d, far[o - s]! + 1);
      if (row) { d = Math.min(d, far[up]! + 1); if (back) d = Math.min(d, far[up - s]! + D); if (on) d = Math.min(d, far[up + s]! + D); }
      far[o] = d;
    };
    for (let o = 0; o < w * h; o++) pass(o, 1);
    for (let o = w * h - 1; o >= 0; o--) pass(o, -1);

    this.thick = new Float32Array(w * h); this.light = new Float32Array(w * h).fill(0.5);
    for (let o = 0; o < w * h; o++) {
      const d = far[o]! * CELL - FROM;
      if (d <= 0) continue;
      const x = X(o % w), z = Z(Math.floor(o / w)), n = billows(x, z);
      // Banks and bays in it, so that its edge does not follow the hexes.
      const own = smooth((d * (0.55 + 0.9 * n)) / FULL), edge = Math.min(Math.abs(ground.maxX - x), Math.abs(z - ground.minZ), Math.abs(ground.maxZ - z));
      let land = 0;
      if (edge < SEAM_KM && own < SEAM) for (let k = 0; k < 9; k++) if (isLand(x + 22 * ((k % 3) - 1), z + 22 * (Math.floor(k / 3) - 1))) land++;
      this.thick[o] = Math.max(own, SEAM * (land / 9) * smooth(1 - edge / SEAM_KM) * smooth(d / 9));
      this.light[o] = 0.5 + (n - 0.5) * 1.7 * (1 - smooth((d - FADING) / (PLAIN - FADING)));
    }
  }

  private read(a: Float32Array, x: number, z: number): number {
    const fi = (x - this.rect.minX) / CELL - 0.5, fj = (z - this.rect.minZ) / CELL - 0.5, i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= this.w - 1 || j >= this.h - 1) return a === this.thick ? 1 : 0.5;
    const u = fi - i, v = fj - j, o = j * this.w + i;
    return (a[o]! * (1 - u) + a[o + 1]! * u) * (1 - v) + (a[o + this.w]! * (1 - u) + a[o + this.w + 1]! * u) * v;
  }
  /** How thick it is at a point of the map, km: 0 none, 1 nothing else to be seen. */
  at(x: number, z: number): number { return this.read(this.thick, x, z); }

  /** Its color where it is so light, 0 to 1. */
  private tone(l: number, k: 0 | 1 | 2): number { return l < 0.5 ? SHADE[k] + (MIST[k] - SHADE[k]) * Math.max(0, l) * 2 : MIST[k] + (LIGHT[k] - MIST[k]) * Math.min(1, l * 2 - 1); }

  /** All of it as a picture of `rect`, north at the top, clear where there is none. */
  picture(): HTMLCanvasElement {
    const { w, h } = this, c = document.createElement('canvas'), img = new ImageData(w, h);
    c.width = w; c.height = h;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const from = (h - 1 - j) * w + i, o = 4 * (j * w + i);
      for (const k of [0, 1, 2] as const) img.data[o + k] = this.tone(this.light[from]!, k);
      img.data[o + 3] = 255 * this.thick[from]!;
    }
    c.getContext('2d')!.putImageData(img, 0, 0);
    return c;
  }

  /** Lay it over a picture whose north-west corner is at x, z and whose pixels are `km` wide. */
  paint(img: { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }, x: number, z: number, km: number): void {
    const { width: w, height: h, data } = img, c = CELL / 2;
    // Most pictures lie wholly in play: a look at the cells under them is enough.
    let any = false;
    for (let b = 0; b <= h * km + c && !any; b += c) for (let a = 0; a <= w * km + c; a += c) if (this.at(x + a, z - b) > 0) { any = true; break; }
    if (!any) return;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = x + (i + 0.5) * km, pz = z - (j + 0.5) * km, m = this.at(px, pz);
      if (m <= 0) continue;
      const l = this.read(this.light, px, pz), o = 4 * (j * w + i);
      for (const k of [0, 1, 2] as const) data[o + k]! += (this.tone(l, k) - data[o + k]!) * m;
    }
  }
}
