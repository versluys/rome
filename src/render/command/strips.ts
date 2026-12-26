// A strip of its side's color under every unit of a grand battle (#369). From high up it is what he sees of a unit, in
// place of its flag. It fades as he goes down, where the men are large enough. One mesh for all of them, of which a
// few units are worked out in each frame.
import type { Scene } from '@babylonjs/core/scene';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { UnitView } from '../sim-view';
import { SIDE } from '../hud/faction-colors';
import type { P } from './geometry';
import { groundInk, type Rgba } from './marks';

/** The ground a unit stands on: its middle, the way it looks, and metres from side to side and from front to rear. */
export interface Block { readonly x: number; readonly z: number; readonly a: number; readonly w: number; readonly d: number }

/** From how its living men are spread, so that one who runs off does not stretch it. Men evenly spread over a width have a spread of that width divided by the root of twelve. */
export function blockOf(u: Pick<UnitView, 'a'> & { readonly soldiers: readonly { readonly alive: boolean; readonly x: number; readonly z: number }[] }): Block | null {
  let n = 0, mx = 0, mz = 0; for (const s of u.soldiers) if (s.alive) { n++; mx += s.x; mz += s.z; }
  if (!n) return null; mx /= n; mz /= n;
  let xx = 0, zz = 0, xz = 0; for (const q of u.soldiers) if (q.alive) { const dx = q.x - mx, dz = q.z - mz; xx += dx * dx; zz += dz * dz; xz += dx * dz; }
  // The way the men are really drawn up. A unit that turns faces its new front long before its men have walked round.
  const far = Math.hypot((xx - zz) / 2, xz), mean = (xx + zz) / 2; let a = u.a;
  if (far > mean * 0.25) { a = Math.atan2(2 * xz, zz - xx) / 2; a += Math.round((u.a - a) / (Math.PI / 2)) * (Math.PI / 2); }
  const s = Math.sin(a), c = Math.cos(a), rr = xx * c * c + zz * s * s - 2 * xz * s * c, ff = xx * s * s + zz * c * c + 2 * xz * s * c;
  // Men exactly in one line come out a hair below 0.
  return { x: mx, z: mz, a, w: Math.min(95, Math.sqrt(Math.max(0, rr) / n * 12) + 2.5), d: Math.min(45, Math.sqrt(Math.max(0, ff) / n * 12) + 2.5) };
}
/** Its four corners, `pad` metres farther out. */
export function corners(b: Block, pad = 0): P[] {
  const s = Math.sin(b.a), c = Math.cos(b.a), w = b.w / 2 + pad, d = b.d / 2 + pad;
  return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([i, j]) => [b.x + c * w * i + s * d * j, b.z - s * w * i + c * d * j] as const);
}

/** Pieces from side to side, so that a wide strip follows the ground, and points for an edge and a strip. */
const PARTS = 6, POINTS = (PARTS + 1) * 4;
/** Every unit's turn comes once in this many frames. */
const TURNS = 12;
/** Metres from the camera to what it looks at, between which the strips come in. */
const LOW = 70, HIGH = 230;

export const rgb = (h: string): readonly [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

export class Strips {
  private readonly ink: ShaderMaterial; private mesh: Mesh | null = null; private pos = new Float32Array(0); private col = new Float32Array(0); private turn = 0;
  private blocks: (Block | null)[] = []; private t = 0;
  constructor(private readonly scene: Scene, private readonly H: (x: number, z: number) => number) { this.ink = groundInk(scene, 'strips', 0); }

  /** Where a unit stood when its turn last came, or null when it has left the field. */
  block(u: UnitView): Block | null { return this.blocks[u.id] ?? null; }

  rebuild(units: readonly UnitView[]): void {
    this.mesh?.dispose(); this.blocks = []; const n = units.length, idx: number[] = [];
    this.pos = new Float32Array(n * POINTS * 3); this.col = new Float32Array(n * POINTS * 4);
    const quad = (o: number): void => { for (let i = 0; i < PARTS; i++) { const a = o + i, b = a + PARTS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } };
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) quad(i * POINTS + k * (PARTS + 1) * 2); // all the edges first, so that none lies on a neighbor
    const m = this.mesh = new Mesh('strips', this.scene), d = new VertexData(); d.positions = this.pos; d.indices = idx; d.colors = this.col; d.uvs = new Float32Array(n * POINTS * 2); d.uvs2 = d.uvs;
    d.applyToMesh(m, true); m.material = this.ink; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.alphaIndex = 1;
    for (const u of units) this.lay(u);
    this.send();
  }

  private lay(u: UnitView): void {
    const on = u.n > 0 && (u.state === 'ready' || u.state === 'routing'), b = on ? blockOf(u) : null; this.blocks[u.id] = u.state === 'ready' ? b : null;
    const o = u.id * POINTS; if (!b) { this.col.fill(0, o * 4, (o + POINTS) * 4); return; }
    const run = u.state === 'routing', side = SIDE[u.side], main = rgb(side.dot), rim = rgb(side.palette.banner.trim), thin = Math.min(1, (420 / (b.w * b.d)) ** 0.7), shaky = u.mlabel === 'Wavering', since = u.struckT === undefined ? Infinity : this.t - u.struckT, hit = Math.max(0, 1 - since / 60), flash = Math.max(0, 1 - since / 2.5);
    const lit = (c: number, to: number): number => c + (to - c) * flash, fill: Rgba = run ? [0.75, 0.73, 0.7, 0.35 * thin] : [lit(main[0], 1), lit(main[1], 0.93), lit(main[2], 0.74), 0.72 * thin + 0.28 * flash];
    // Struck in the side: white hot at the blow, then an edge of embers for as long as it still shakes them, also under those who run from it.
    const edge: Rgba = hit > 0 ? [1, lit(0.36, 0.93), lit(0.1, 0.74), run ? 0.7 * hit : 0.35 + 0.65 * hit] : run ? [0, 0, 0, 0] : shaky ? [0.98, 0.42, 0.14, 1] : u.side ? [rim[0] * 0.6, rim[1] * 0.6, rim[2] * 0.6, 0.7 * thin] : [0.8, 0.88, 1, 0.62 * thin];
    const s = Math.sin(b.a), c = Math.cos(b.a);
    for (let k = 0; k < 2; k++) {
      const g = k ? 0 : hit > 0 ? 1.4 + 1.6 * flash : shaky ? 1.6 : 1, w = b.w / 2 + g, d = b.d / 2 + g, color = k ? fill : edge;
      for (let j = 0; j < 2; j++) for (let i = 0; i <= PARTS; i++) {
        const q = o + k * (PARTS + 1) * 2 + j * (PARTS + 1) + i, r = (i / PARTS * 2 - 1) * w, f = (j * 2 - 1) * d, x = b.x + c * r + s * f, z = b.z - s * r + c * f;
        this.pos[q * 3] = x; this.pos[q * 3 + 1] = this.H(x, z) + 0.3; this.pos[q * 3 + 2] = z; this.col.set(color, q * 4);
      }
    }
  }
  private send(): void { this.mesh!.updateVerticesData(VertexBuffer.PositionKind, this.pos); this.mesh!.updateVerticesData(VertexBuffer.ColorKind, this.col); }

  /** `radius`: how far the camera is from what it looks at. `t`: battle time. */
  frame(units: readonly UnitView[], radius: number, t: number): void {
    this.t = t;
    const k = Math.max(0, Math.min(1, (radius - LOW) / (HIGH - LOW))), turn = this.turn++ % TURNS;
    for (let i = turn; i < units.length; i += TURNS) this.lay(units[i]!);
    if (!this.mesh) return;
    this.mesh.isVisible = k > 0; if (!k) return;
    this.ink.setFloat('fade', 0.25 + 0.75 * k * k); this.send();
  }
}
