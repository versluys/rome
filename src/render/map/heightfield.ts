// Ground heights from the pipeline's heightmap (data/hex/heightmap.png and .json), in world units:
// km east and north of 40N 118W, the same plane as the hex grid. Heights are exaggerated so the
// ranges read at campaign zoom.
import type { HeightmapMeta } from '../../shared/hexmap';
import type { GreyImage } from './png16';

/**
 * Vertical exaggeration of the relief: 6x (Eric, Dec 21, after comparing 6, 8 and 12). At 6x Mount
 * Whitney (about 4,300 m as drawn) stands about 26 km tall over a map 2,000 km from south to
 * north. `?exag=<factor>` on the map page still overrides it for a comparison.
 */
export const HEIGHT_EXAGGERATION = 6;

export class Heightfield {
  readonly width: number;
  readonly height: number;
  /** Metres above sea level per pixel; sea pixels are 0 and flagged in `sea`. */
  readonly metres: Float32Array;
  readonly sea: Uint8Array;
  /** World extent (km) of the pixel grid's outer edges. */
  readonly west: number; readonly east: number; readonly south: number; readonly north: number;
  readonly cellKm: number;

  constructor(readonly meta: HeightmapMeta, img: GreyImage, readonly exaggeration: number) {
    if (img.width !== meta.width || img.height !== meta.height) {
      throw new Error(`map: heightmap.png is ${img.width} x ${img.height}, heightmap.json says ${meta.width} x ${meta.height}`);
    }
    if (img.bitDepth !== 16) throw new Error('map: heightmap.png must be 16-bit');
    this.width = img.width; this.height = img.height;
    this.metres = new Float32Array(img.data.length);
    this.sea = new Uint8Array(img.data.length);
    for (let i = 0; i < img.data.length; i++) {
      const v = img.data[i]!;
      if (v === 0) this.sea[i] = 1;
      else this.metres[i] = v - meta.offsetM;
    }
    const [w, s, e, n] = meta.boundsM;
    this.west = w / 1000; this.south = s / 1000; this.east = e / 1000; this.north = n / 1000;
    this.cellKm = meta.cellM / 1000;
  }

  /**
   * The same ground at a coarser pixel (each output pixel is the mean of the land in an n x n block),
   * for phones. A block with no land stays sea.
   */
  static shrink(meta: HeightmapMeta, img: GreyImage, n: number): { meta: HeightmapMeta; img: GreyImage } {
    const W = Math.floor(img.width / n), H = Math.floor(img.height / n), data = new Uint16Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let sum = 0, c = 0;
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
        const v = img.data[(j * n + b) * img.width + i * n + a]!;
        if (v) { sum += v; c++; }
      }
      data[j * W + i] = c ? Math.round(sum / c) : 0;
    }
    const [w, , , no] = meta.boundsM, cellM = meta.cellM * n;
    return {
      meta: { ...meta, cellM, width: W, height: H, boundsM: [w, no - H * cellM, w + W * cellM, no] },
      img: { width: W, height: H, bitDepth: img.bitDepth, data },
    };
  }

  /** Metres at pixel column i, row j (clamped to the image). */
  at(i: number, j: number): number {
    i = i < 0 ? 0 : i >= this.width ? this.width - 1 : i;
    j = j < 0 ? 0 : j >= this.height ? this.height - 1 : j;
    return this.metres[j * this.width + i]!;
  }

  /** Bilinear metres above sea level at world x, z; 0 outside the image. */
  metresAt(x: number, z: number): number {
    const fi = (x - this.west) / this.cellKm - 0.5, fj = (this.north - z) / this.cellKm - 0.5;
    if (fi < -1 || fj < -1 || fi > this.width || fj > this.height) return 0;
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const a = this.at(i, j), b = this.at(i + 1, j), c = this.at(i, j + 1), d = this.at(i + 1, j + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  /** Drawn height (world km, exaggerated) at world x, z. */
  yAt(x: number, z: number): number { return (this.metresAt(x, z) / 1000) * this.exaggeration; }

  /** Highest drawn height anywhere, km. */
  get maxY(): number { return (this.meta.elevMaxM / 1000) * this.exaggeration; }
  get minY(): number { return (Math.min(0, this.meta.elevMinM) / 1000) * this.exaggeration; }
}
