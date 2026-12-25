// A battlefield's ground (spiral 6), with no drawing in it: heights, cover, sunlight and trees from the
// two pictures the pipeline writes. Metres; x east, z north, from the middle of the field.
import type { BattlefieldRecord, FieldCover } from '../../shared/hexmap';
import type { GreyImage } from '../map/png16';

export interface FieldGround {
  readonly n: number; readonly cell: number; readonly half: number; readonly base: number;
  /** Metres above the field's lowest point, row by row from the north-west. */ readonly h: Float32Array;
  readonly cover: Uint8Array;
  /** The heights as the file has them, for the sim: `raw * step` metres above the lowest point. */ readonly raw: Uint16Array; readonly step: number;
}

export function fieldGround(f: BattlefieldRecord, height: GreyImage, cover: GreyImage, codeStep: number): FieldGround {
  const n = height.width;
  if (height.height !== n || cover.width !== n || cover.height !== n) throw new Error(`field ${f.id}: pictures differ in size`);
  return { n, cell: f.cellM, half: f.sizeM / 2, base: f.elevMinM, h: Float32Array.from(height.data, v => v * f.heightStepM), cover: Uint8Array.from(cover.data, v => Math.round(v / codeStep)), raw: height.data, step: f.heightStepM };
}

/** Height at x, z, between the four nearest cells. */
export function heightAt(g: FieldGround, x: number, z: number): number {
  const c = Math.min(g.n - 1.001, Math.max(0, (x + g.half) / g.cell - 0.5)), r = Math.min(g.n - 1.001, Math.max(0, (g.half - z) / g.cell - 0.5));
  const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, a = g.h[j * g.n + i]!, b = g.h[j * g.n + i + 1]!, d = g.h[(j + 1) * g.n + i]!, e = g.h[(j + 1) * g.n + i + 1]!;
  return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
}
export const coverAt = (g: FieldGround, x: number, z: number): number =>
  g.cover[Math.min(g.n - 1, Math.max(0, Math.floor((g.half - z) / g.cell))) * g.n + Math.min(g.n - 1, Math.max(0, Math.floor((x + g.half) / g.cell)))]!;

/** How much of the ground around x, z is cover `code`, 0 to 1, blended between cells so an edge at 0.5 is a smooth line. */
function shareAt(g: FieldGround, x: number, z: number, code: number): number {
  const c = (x + g.half) / g.cell - 0.5, r = (g.half - z) / g.cell - 0.5, i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j;
  const at = (a: number, b: number) => (g.cover[Math.min(g.n - 1, Math.max(0, b)) * g.n + Math.min(g.n - 1, Math.max(0, a))] === code ? 1 : 0), s = (a: number, b: number) => (at(a - 1, b) + at(a + 1, b) + at(a, b - 1) + at(a, b + 1) + 2 * at(a, b)) / 6;
  return (s(i, j) * (1 - u) + s(i + 1, j) * u) * (1 - v) + (s(i, j + 1) * (1 - u) + s(i + 1, j + 1) * u) * v;
}

/** Repeatable 0 to 1. */
export const hash = (a: number, b: number, k: number): number => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise, 0 to 1, features about `size` metres across. */
export function noise(x: number, z: number, size: number, k: number): number {
  const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
  return (hash(i, j, k) * (1 - a) + hash(i + 1, j, k) * a) * (1 - b) + (hash(i, j + 1, k) * (1 - a) + hash(i + 1, j + 1, k) * a) * b;
}

type C3 = [number, number, number];
/** Two tones a cover drifts between. */
const TONE: Record<FieldCover, [C3, C3]> = {
  grass: [[176, 160, 96], [134, 140, 72]], scrub: [[160, 142, 104], [122, 118, 78]], forest: [[86, 96, 56], [66, 78, 46]], oak: [[166, 152, 88], [122, 128, 66]],
  marsh: [[92, 116, 70], [74, 100, 72]], water: [[46, 88, 112], [38, 74, 98]], bare: [[178, 160, 132], [150, 134, 112]],
};
const SUN: C3 = [-0.5, 0.62, 0.6]; // from the north-west, as on the campaign map

/** The cover beside the water, for a bank whose own cell is water. */
function dryNear(g: FieldGround, x: number, z: number, wet: number): number {
  for (let d = 0; d <= 40; d += 10) for (const [i, j] of [[d, 0], [-d, 0], [0, d], [0, -d]] as const) { const c = coverAt(g, x + i, z + j); if (c !== wet) return c; }
  return 0;
}

/** The ground's colors as RGBA, `px` on a side: cover with soft edges, sun and shade, fine grain. */
export function paintField(g: FieldGround, cover: readonly FieldCover[], px: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px * px * 4), m = (2 * g.half) / px, tones = cover.map(c => TONE[c]), wet = cover.indexOf('water');
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const x = -g.half + (i + 0.5) * m, z = g.half - (j + 0.5) * m;
    // Cover cells are squares: wander the lookup so their edges look like ground, except along water.
    const wx = (noise(x, z, 34, 1) - 0.5) * 30 + (noise(x, z, 9, 2) - 0.5) * 10, wz = (noise(x, z, 34, 3) - 0.5) * 30 + (noise(x, z, 9, 4) - 0.5) * 10;
    const water = wet >= 0 && shareAt(g, x, z, wet) + (noise(x, z, 11, 11) - 0.5) * 0.18 > 0.5, seen = coverAt(g, x + wx, z + wz);
    const c = water ? wet : seen !== wet ? seen : dryNear(g, x, z, wet);
    const [a, b] = tones[c] ?? tones[0]!, d = 7, sx = (heightAt(g, x + d, z) - heightAt(g, x - d, z)) / (2 * d), sz = (heightAt(g, x, z + d) - heightAt(g, x, z - d)) / (2 * d), l = Math.hypot(sx, sz, 1);
    let sun = (-sx * SUN[0] + SUN[1] - sz * SUN[2]) / l / SUN[1];
    let t = 0.65 * noise(x, z, 140, 5) + 0.35 * noise(x, z, 26, 6), grain = 1 + (noise(x, z, 6, 7) - 0.5) * 0.14 + (hash(i, j, 8) - 0.5) * 0.09;
    if (c === wet) { sun = 1; grain = 1 + (noise(x, z, 12, 9) - 0.5) * 0.06; t = noise(x, z, 60, 10); }
    // Steep ground sheds its grass.
    const steep = c === wet ? 0 : Math.min(1, Math.max(0, (Math.hypot(sx, sz) - 0.45) / 0.5)), k = Math.min(1.35, Math.max(0.42, 0.3 + 0.7 * sun)) * grain, o = 4 * (j * px + i);
    for (let q = 0; q < 3; q++) out[o + q] = ((a[q]! * (1 - t) + b[q]! * t) * (1 - steep) + TONE.bare[0][q]! * 0.86 * steep) * k;
    out[o + 3] = 255;
  }
  return out;
}

export interface FieldTree { x: number; z: number; oak: boolean; size: number; tone: number }
/** Trees standing on forest and oak ground, thinned evenly to `max`. Heights in metres. */
export function fieldTrees(g: FieldGround, cover: readonly FieldCover[], max: number): FieldTree[] {
  const pine = cover.indexOf('forest'), oak = cover.indexOf('oak'), marsh = cover.indexOf('marsh'), step = 14, k = Math.floor((2 * g.half) / step), all: (FieldTree & { r: number })[] = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
    const x = -g.half + (i + hash(i, j, 21)) * step, z = -g.half + (j + hash(i, j, 22)) * step, c = coverAt(g, x, z), grove = noise(x, z, 90, 23);
    const p = c === pine ? 0.35 + 0.5 * grove : c === oak ? 0.05 + 0.16 * grove : c === marsh ? 0.03 : 0;
    if (hash(i, j, 24) < p) all.push({ x, z, oak: c !== pine, size: (c === pine ? 15 : 8.5) * (0.7 + 0.6 * hash(i, j, 25)), tone: hash(i, j, 26), r: hash(i, j, 27) });
  }
  return all.length <= max ? all : all.sort((a, b) => a.r - b.r).slice(0, max);
}

export interface Army { at: [number, number]; facing: number }
/** Corners of the battle square, and where each army stands: the first faces `facing`, the second faces it. */
export function battleBox(f: BattlefieldRecord): { corners: [number, number][]; armies: [Army, Army] } {
  const { x, y, sizeM, facing } = f.box, a = (facing * Math.PI) / 180, fx = Math.sin(a), fz = Math.cos(a), rx = fz, rz = -fx, h = sizeM / 2;
  const p = (f0: number, r0: number): [number, number] => [x + fx * f0 + rx * r0, y + fz * f0 + rz * r0];
  return { corners: [[-h, -h], [h, -h], [h, h], [-h, h]].map(([i, j]) => { const q: [number, number] = [x + i!, y + j!]; return q; }), armies: [{ at: p(-h * 0.62, 0), facing }, { at: p(h * 0.62, 0), facing: (facing + 180) % 360 }] };
}

/** Rise, slope and which side stands higher, inside the battle square. */
export function boxFacts(g: FieldGround, f: BattlefieldRecord): { rise: number; meanSlope: number; steepShare: number; higher: number } {
  const h = f.box.sizeM / 2, s = 25;
  let lo = Infinity, hi = -Infinity, sum = 0, n = 0, steep = 0;
  for (let z = f.box.y - h; z <= f.box.y + h; z += s) for (let x = f.box.x - h; x <= f.box.x + h; x += s) {
    const v = heightAt(g, x, z), d = (Math.atan(Math.hypot(heightAt(g, x + 10, z) - heightAt(g, x - 10, z), heightAt(g, x, z + 10) - heightAt(g, x, z - 10)) / 20) * 180) / Math.PI;
    lo = Math.min(lo, v); hi = Math.max(hi, v); sum += d; n++; if (d > 20) steep++;
  }
  const [a, b] = battleBox(f).armies;
  return { rise: hi - lo, meanSlope: sum / n, steepShare: steep / n, higher: heightAt(g, ...a.at) - heightAt(g, ...b.at) };
}
