// Close-up ground tiles (issue #189): the pipeline's shading and ground cover at 125 m a pixel
// (data/hex/ground/, pipeline/ground.py), fetched when the camera comes near, plus one overview of
// the whole map. This file loads and decodes them and mixes them into colors; relief.ts puts them on
// the ground. Colors are chosen here, so restyling never needs a new download of source data.
import { ALKALINE_COLOR, LAKE_COLOR } from './layers/lakes';
import { COLORS } from './layers/layer';

export interface GroundIndex {
  format: 'rome-ground/1';
  cellM: number;
  tilePx: number;
  /** Projected metres of the north-west corner of column 0, row 0: the heightmap's own corner. */
  originM: [number, number];
  cols: number;
  rows: number;
  /** Names of the cover codes; pixel value = code * codeStep. */
  cover: string[];
  codeStep: number;
  tiles: [number, number][];
}

/** One decoded image pair. `shade`: 128 is flat ground, above is lit, below is shadow. */
export interface GroundPixels { w: number; h: number; shade: Uint8Array; cover: Uint8Array }

const URLS = import.meta.glob<string>('../../../data/hex/ground/*.{webp,json}', { query: '?url&no-inline', import: 'default', eager: true });
const url = (name: string) => { const u = URLS[`../../../data/hex/ground/${name}`]; if (!u) throw new Error(`map: no ground file ${name}`); return u; };

/** Runs something when there is time for it. */
type Turn = <T>(f: () => T) => T | Promise<T>;
const NOW: Turn = f => f();
/** The red channel of an image. Color management off, so the stored codes come back unchanged. */
async function decode(name: string, turn: Turn): Promise<{ w: number; h: number; v: Uint8Array }> {
  const res = await fetch(url(name));
  if (!res.ok) throw new Error(`map: ${name} returned ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  return turn(() => read(bmp));
}
function read(bmp: ImageBitmap): { w: number; h: number; v: Uint8Array } {
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const px = g.getImageData(0, 0, c.width, c.height).data, v = new Uint8Array(c.width * c.height);
  for (let i = 0; i < v.length; i++) v[i] = px[4 * i]!;
  const out = { w: c.width, h: c.height, v };
  c.width = c.height = 0; // phones hold on to canvas memory otherwise
  return out;
}

async function pair(name: string, step: number, turn = NOW): Promise<GroundPixels> {
  const [s, c] = await Promise.all([decode(`${name}-s.webp`, turn), decode(`${name}-c.webp`, turn)]);
  for (let i = 0; i < c.v.length; i++) c.v[i] = Math.round(c.v[i]! / step);
  return { w: s.w, h: s.h, shade: s.v, cover: c.v };
}

/** Km a pixel of the overview: the heightmap's own cells (pipeline/ground.py). */
export const OVERVIEW_KM = 0.5;

export class GroundSource {
  private readonly have: Set<string>;
  private readonly cache = new Map<string, Promise<GroundPixels>>();
  constructor(readonly index: GroundIndex, readonly overview: GroundPixels) { this.have = new Set(index.tiles.map(t => t.join('-'))); }

  static async load(): Promise<GroundSource> {
    const res = await fetch(url('index.json'));
    const index = (await res.json()) as GroundIndex;
    if (index.format !== 'rome-ground/1') throw new Error(`map: ground tiles have format ${String(index.format)}`);
    if (index.cover.join() !== COVER.join()) throw new Error('map: ground cover codes differ from src/render/map/ground.ts');
    return new GroundSource(index, await pair('overview', index.codeStep));
  }

  /** Whether the ground's picture shows water at world x, z (km), from the overview: about 500 m a pixel. */
  isWater(x: number, z: number): boolean {
    const o = this.overview, i = Math.floor((x - this.index.originM[0] / 1000) / OVERVIEW_KM), j = Math.floor((this.index.originM[1] / 1000 - z) / OVERVIEW_KM);
    return i < 0 || j < 0 || i >= o.w || j >= o.h || WATER[o.cover[j * o.w + i]!] === true;
  }

  /** Pictures that have arrived and wait to be read. */
  private readonly todo: (() => void)[] = [];
  /** The map is open: it reads the pictures one by one, when a frame has time for it (index.ts). */
  paced = false;
  private readonly turn: Turn = f => (this.paced ? new Promise((done, fail) => { this.todo.push(() => { try { done(f()); } catch (e) { fail(e as Error); } }); }) : f());
  get busy(): boolean { return this.todo.length > 0; }
  step(): boolean { this.todo.shift()?.(); return false; }

  /** Drop the close-up tiles: about 2 MB each, and quickly read again. */
  forget(): void { this.paced = false; for (const f of this.todo.splice(0)) f(); this.cache.clear(); }

  has(col: number, row: number): boolean { return this.have.has(`${col}-${row}`); }

  /** A tile's pixels; the most recently used are kept. */
  tile(col: number, row: number): Promise<GroundPixels> {
    const k = `${col}-${row}`;
    let p = this.cache.get(k);
    if (p) this.cache.delete(k);
    else { p = pair(k, this.index.codeStep, this.turn); p.catch(() => this.cache.delete(k)); }
    this.cache.set(k, p);
    if (this.cache.size > 90) this.cache.delete(this.cache.keys().next().value!);
    return p;
  }
}

export const COVER = ['sea', 'grass', 'scrub', 'pine', 'bare', 'marsh', 'ice', 'lake', 'salt', 'oak', 'mixed', 'shoal', 'shallow', 'off'] as const;
export type Cover = (typeof COVER)[number];
export const CODE = Object.fromEntries(COVER.map((n, i) => [n, i])) as Record<Cover, number>;

type Rgb = [number, number, number];
const rgb = (h: string): Rgb => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** Draft palette: [dry country, wet country]. The wet end is the Pacific Northwest west of the Cascades. */
const PALETTE: Record<Cover, [string, string]> = {
  sea: [COLORS.sea, COLORS.sea], shallow: ['#3d5a6c', '#3d5a6c'], shoal: ['#4f7480', '#4f7480'],
  lake: [LAKE_COLOR, LAKE_COLOR], salt: [ALKALINE_COLOR, ALKALINE_COLOR],
  grass: ['#b9aa6a', '#84934f'], scrub: ['#b8a47a', '#96925f'], bare: ['#b9a88b', '#a39a84'], marsh: ['#7c8651', '#66794b'], ice: ['#eceff0', '#eceff0'],
  pine: ['#5f6c42', '#4b6040'], oak: ['#94904f', '#74844a'], mixed: ['#737a47', '#5c7044'], off: ['#8f8a7b', '#8f8a7b'],
};
const DRY = COVER.map(c => rgb(PALETTE[c][0])), WET = COVER.map(c => rgb(PALETTE[c][1]));
const WATER = COVER.map(c => ['sea', 'shallow', 'shoal', 'lake', 'salt'].includes(c));
const SNOW = rgb('#f1f3f3'), ROCK = rgb('#8b8378');

/**
 * Height (metres) where snow starts. It drops toward the north and rises inland, as the real snow line
 * does, so Mount Hood, Mount Baker and the Olympics are capped and Nevada's and Idaho's ranges are not
 * all white. A drawing choice, not data.
 */
export const snowLine = (lat: number, lon: number) => 3200 - 110 * (lat - 36.5) + 70 * Math.max(0, lon + 121);
const SNOW_DEPTH = 350;
/** Bare rock shows from this far below the snow line. */
const ROCK_BELOW = 700;

/** Where an image lies: world km of its north-west corner, and km per pixel. */
export interface Place { x: number; z: number; km: number }

/** Mix shading and cover into colors, one output pixel per input pixel. `metresAt` takes world km. `from`, `to`: only these rows of `img`. */
export function mix(p: GroundPixels, at: Place, metresAt: (x: number, z: number) => number, img = new ImageData(p.w, p.h), from = 0, to = p.h): ImageData {
  const { w, shade, cover } = p, out = img.data;
  for (let j = from; j < to; j++) {
    const z = at.z - (j + 0.5) * at.km, lat = 40 + z / 111;
    for (let i = 0; i < w; i++) {
      const o = j * w + i, c = cover[o]!, d = DRY[c] ?? DRY[1]!, x = at.x + (i + 0.5) * at.km;
      let r = d[0], g = d[1], b = d[2];
      if (!WATER[c]) {
        const lon = -118 + x / 85, m = metresAt(x, z);
        const wet = Math.min(1, Math.max(0, (lat - 39) / 4)) * Math.min(1, Math.max(0, (-120.6 - lon) / 1.4));
        if (wet > 0) { const q = WET[c]!; r += (q[0] - r) * wet; g += (q[1] - g) * wet; b += (q[2] - b) * wet; }
        const line = snowLine(lat, lon);
        const s = shade[o]! / 255;
        if (m > line - ROCK_BELOW) {
          const f = Math.min(1, (m - line + ROCK_BELOW) / ROCK_BELOW) * 0.75;
          r += (ROCK[0] - r) * f; g += (ROCK[1] - g) * f; b += (ROCK[2] - b) * f;
        }
        // Shadows keep a little more blue than light does, which reads as open sky.
        const k = s < 0.5 ? 0.34 + 1.32 * s : 1 + (s - 0.5) * 0.75;
        r *= k; g *= k; b *= s < 0.5 ? 0.42 + 1.16 * s : k;
        if (m > line) {
          const f = Math.min(1, (m - line) / SNOW_DEPTH) * 0.95, lit = s < 0.5 ? 0.5 + s : 1;
          r += (SNOW[0] * lit - r) * f; g += (SNOW[1] * lit - g) * f; b += (Math.min(255, SNOW[2] * (lit + 0.06)) - b) * f;
        }
      }
      out[4 * o] = r; out[4 * o + 1] = g; out[4 * o + 2] = b; out[4 * o + 3] = 255;
    }
  }
  return img;
}

// ---- fine texture: repeating noise finer than the data, so ground close in does not look smeared

const N = 512;
/** Repeating smooth noise, 0 to 1, from a few octaves; `cells` is the coarsest octave's cell count across. */
function noise(seed: number, cells: number, octaves: number): Float32Array {
  const out = new Float32Array(N * N);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o, g = new Float32Array(n * n);
    let s = (seed + o * 7919) >>> 0;
    for (let i = 0; i < g.length; i++) { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; g[i] = ((s ^ (s >>> 13)) >>> 0) / 4294967296; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i * n) / N, y = (j * n) / N, x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      const a = u * u * (3 - 2 * u), c = v * v * (3 - 2 * v);
      out[j * N + i]! += amp * ((g[y0 * n + x0]! * (1 - a) + g[y0 * n + x1]! * a) * (1 - c) + (g[y1 * n + x0]! * (1 - a) + g[y1 * n + x1]! * a) * c);
    }
    total += amp; amp *= 0.62;
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}
let grain: { soft: Float32Array; rough: Float32Array } | null = null;
/** How strongly each cover shows [soft patches, rough speckle]. */
const GRAIN: Record<Cover, [number, number]> = {
  sea: [0, 0], shallow: [0, 0], shoal: [0, 0], lake: [0, 0], salt: [0, 0], ice: [0.04, 0.05], off: [0.08, 0.1],
  grass: [0.16, 0.14], scrub: [0.14, 0.3], bare: [0.14, 0.22], marsh: [0.22, 0.26], pine: [0.2, 0.46], oak: [0.2, 0.34], mixed: [0.2, 0.42],
};
const SOFT = COVER.map(c => GRAIN[c][0]), ROUGH = COVER.map(c => GRAIN[c][1]);

/** Makes the fine texture before it is wanted, in two steps. */
export function* prepareGrain(): Generator<void, void> { if (grain) return; const soft = noise(11, 8, 4); yield; const rough = noise(29, 128, 2); grain ??= { soft, rough }; }
/** Work the fine texture into an image already scaled up by `scale` from the cover's pixels. `ox`, `oy`: its place in the repeat, so tiles join. `from`, `to`: only these rows. */
export function addGrain(img: ImageData, cover: Uint8Array, cw: number, scale: number, ox: number, oy: number, from = 0, to = img.height): void {
  grain ??= { soft: noise(11, 8, 4), rough: noise(29, 128, 2) };
  const { width: W, data } = img, { soft, rough } = grain;
  for (let j = from; j < to; j++) for (let i = 0; i < W; i++) {
    const c = cover[Math.floor(j / scale) * cw + Math.floor(i / scale)]!, s = SOFT[c]!, r = ROUGH[c]!;
    if (!s && !r) continue;
    const n = (((oy + j) & (N - 1)) * N) + ((ox + i) & (N - 1)), k = 1 + 2 * s * (soft[n]! - 0.5) + 2 * r * (rough[n]! - 0.5), o = 4 * (j * W + i);
    data[o]! *= k; data[o + 1]! *= k; data[o + 2]! *= k;
  }
}
