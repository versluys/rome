// Ground heights from the pipeline's heightmap (data/hex/heightmap.png and .json), in world units:
// km east and north of 40N 118W, the same plane as the hex grid. Heights are exaggerated so the
// ranges read at campaign zoom.
import type { HeightmapMeta } from '../../shared/hexmap';
import type { GreyImage } from './png16';

/**
 * Vertical exaggeration of the relief: 4x (Eric, Dec 21, on seeing the 125 m ground; it was 6x before,
 * picked on the 2 km ground). At 4x Mount Whitney stands about 17 km tall over a map 2,000 km from
 * south to north. `?exag=<factor>` on the map page still overrides it for a comparison.
 */
export const HEIGHT_EXAGGERATION = 4;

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

  /** Whether world x, z is open sea (or off the map). */
  isSea(x: number, z: number): boolean {
    const i = Math.floor((x - this.west) / this.cellKm), j = Math.floor((this.north - z) / this.cellKm);
    return i < 0 || j < 0 || i >= this.width || j >= this.height || this.sea[j * this.width + i] === 1;
  }

  /** Drawn height (world km, exaggerated) at world x, z. */
  yAt(x: number, z: number): number { return (this.metresAt(x, z) / 1000) * this.exaggeration; }

  /** Highest drawn height anywhere, km. */
  get maxY(): number { return (this.meta.elevMaxM / 1000) * this.exaggeration; }
  get minY(): number { return (Math.min(0, this.meta.elevMinM) / 1000) * this.exaggeration; }
}
