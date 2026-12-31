// Draws a crowd of one figure with thin instances (#201). The caller writes one matrix per man into
// `buf`; an empty slot is all zeros. A baked figure is split over three levels of detail by distance
// from the camera, men outside the view are skipped, and each man gets his own height and shade. A box
// figure (the fallback when the figures did not load) is drawn as one mesh.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { dyed } from '../style/palettes';
import { LODS, motionOf, troopMaterial, troopMesh } from '../style/troops/load';
import type { FigureId } from '../style/troops/roster';
import type { MotionTable } from '../style/troops/motion';
import { smithed, smithedMesh } from './smithed';
import { farMesh } from './far';

/** Metres from the camera to the end of the near and the middle level, and the most men drawn near. */
export interface LodBudget { readonly near: number; readonly mid: number; readonly nearMen: number; /** From here on a big battle draws the figure of far.ts. */ readonly far: number }
export const DESKTOP_LOD: LodBudget = { near: 30, mid: 85, nearMen: 130, far: 200 };
export const PHONE_LOD: LodBudget = { near: 20, mid: 55, nearMen: 50, far: 140 };

/**
 * The near distance for the next frame: it shrinks while more men stand near than the budget allows,
 * and grows back when there is room, so a packed melee under the camera cannot flood the GPU.
 */
export function nextNear(near: number, men: number, b: LodBudget): number {
  if (men > b.nearMen) return Math.max(6, near * 0.92);
  return men < b.nearMen * 0.75 ? Math.min(b.near, near * 1.03) : near;
}

/** How much of the budget near the camera a man takes whose type wears a smith's work: he has that many more points. */
export const KITTED = 1.25;

/** Which level a man at squared distance d2 gets. */
export const levelFor = (d2: number, near: number, mid: number): 0 | 1 | 2 => (d2 < near * near ? 0 : d2 < mid * mid ? 1 : 2);

/**
 * How much larger than life a big battle draws a man far off. True to size, a man seen from the far end of a field a kilometre wide is a pixel
 * or two, and ten thousand of them are specks between their flags. A little larger, the ranks close up and the lines are there to see.
 */
const GROWN = 0.75, GROW_M = [220, 700] as const;
export const grown = (d2: number): number => 1 + GROWN * Math.max(0, Math.min(1, (Math.sqrt(d2) - GROW_M[0]) / (GROW_M[1] - GROW_M[0])));

/** Shared by every crowd in the battle: camera view and distances. */
export class CrowdView {
  near: number; men = 0;
  private readonly pl = new Float32Array(24); private planes = 0;
  cx = 0; cy = 0; cz = 0;
  /** First person (#227): men within this many metres of the eye are not drawn; 0 draws everyone. */ clear = 0;
  /** A big battle (#369): crowds made while this is on have a fourth level, for men beyond `budget.far`. */ farther = false;
  constructor(readonly scene: Scene, readonly budget: LodBudget) { this.near = budget.near; }
  /** Once per frame, before any crowd is drawn. */
  begin(): void {
    this.near = nextNear(this.near, this.men, this.budget); this.men = 0;
    const c = this.scene.activeCamera; if (c) { const p = c.globalPosition; this.cx = p.x; this.cy = p.y; this.cz = p.z; }
    const f = this.scene.frustumPlanes; this.planes = f ? Math.min(6, f.length) : 0;
    for (let i = 0; i < this.planes; i++) { const q = f[i]!; this.pl[i * 4] = q.normal.x; this.pl[i * 4 + 1] = q.normal.y; this.pl[i * 4 + 2] = q.normal.z; this.pl[i * 4 + 3] = q.d; }
  }
  /** Is a man at (x, y, z) in view? The margin covers a rider with his lance and one frame of camera movement. */
  sees(x: number, y: number, z: number): boolean {
    const p = this.pl; for (let i = 0; i < this.planes; i++) if (p[i * 4]! * x + p[i * 4 + 1]! * (y + 1) + p[i * 4 + 2]! * z + p[i * 4 + 3]! < -5) return false;
    return true;
  }
  /** The squared distance from the camera. */
  off(x: number, y: number, z: number): number { const dx = x - this.cx, dy = y - this.cy, dz = z - this.cz; return dx * dx + dy * dy + dz * dz; }
}

export interface Crowd { readonly buf: Float32Array; /** Draw what is in buf. */ frame(): void; dispose(): void }

/** One mesh, every slot drawn: the box figures. */
export class BoxCrowd implements Crowd {
  readonly buf: Float32Array;
  constructor(private readonly mesh: Mesh, n: number) { this.buf = new Float32Array(n * 16); mesh.thinInstanceSetBuffer('matrix', this.buf, 16, false); mesh.isVisible = false; } // hidden until someone is in it: no corpses, nothing to draw
  frame(): void { this.mesh.isVisible = true; this.mesh.thinInstanceBufferUpdated('matrix'); }
  dispose(): void { this.mesh.dispose(); }
}

const rand = (i: number, k: number): number => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * A baked figure at three levels of detail, and a fourth in a big battle. Corpses skip the near level. The caller also writes each
 * man's pose into `anim` and his mud and blood into `dirt` (four numbers each, see load.ts). `kitted`: some of them have
 * better arms or armor (#359), and `kit` says who (smithed.ts). A crowd where nobody has any is drawn as it always was.
 */
export class TroopCrowd implements Crowd {
  readonly buf: Float32Array; readonly anim: Float32Array; readonly dirt: Float32Array;
  readonly motion: MotionTable; private readonly mat: StandardMaterial;
  readonly kit: Float32Array | null;
  private readonly lod: { mesh: Mesh; m: Float32Array; c: Float32Array; a: Float32Array; d: Float32Array; k: Float32Array | null; n: number }[] = [];
  /** How tall each man is drawn, 1 is as modelled. */ readonly size: Float32Array; private readonly tint: Float32Array;
  constructor(private readonly view: CrowdView, id: FigureId, n: number, private readonly corpse = false, kitted = false, dye: string | null = null) {
    this.motion = motionOf(id); this.mat = troopMaterial(view.scene, id, corpse); this.anim = new Float32Array(n * 4); this.dirt = new Float32Array(n * 4); this.kit = kitted ? new Float32Array(n) : null; if (kitted) smithed(this.mat);
    this.buf = new Float32Array(n * 16); this.size = new Float32Array(n); this.tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { this.size[i] = 0.965 + 0.075 * rand(i, 1); const b = 0.88 + 0.2 * rand(i, 2), w = (rand(i, 3) - 0.5) * 0.06; this.tint[i * 3] = b + w; this.tint[i * 3 + 1] = b; this.tint[i * 3 + 2] = b - w; }
    for (let k = 0; k < LODS + (view.farther ? 1 : 0); k++) {
      const mesh = k === LODS ? farMesh(view.scene, id) : (kitted ? smithedMesh : troopMesh)(view.scene, id, k); mesh.material = this.mat; if (dye) mesh.setVerticesData('color', dyed(mesh.getVerticesData('color')!, dye), false, 4);
      const m = new Float32Array(n * 16), c = new Float32Array(n * 4).fill(1), a = new Float32Array(n * 4), d = new Float32Array(n * 4), g = kitted ? new Float32Array(n) : null;
      mesh.thinInstanceSetBuffer('matrix', m, 16, false); mesh.thinInstanceSetBuffer('color', c, 4, false);
      mesh.thinInstanceSetBuffer('anim', a, 4, false); mesh.thinInstanceSetBuffer('dirt', d, 4, false); if (g) mesh.thinInstanceSetBuffer('kit', g, 1, false);
      mesh.thinInstanceCount = 0; mesh.isVisible = false;
      this.lod.push({ mesh, m, c, a, d, k: g, n: 0 });
    }
  }
  frame(): void {
    const v = this.view, b = this.buf, near = v.near, mid = v.budget.mid, far2 = this.lod.length > LODS ? v.budget.far ** 2 : Infinity;
    for (const l of this.lod) l.n = 0;
    for (let i = 0, o = 0; o < b.length; i++, o += 16) {
      if (b[o + 15] === 0) continue;
      const x = b[o + 12]!, y = b[o + 13]!, z = b[o + 14]!;
      if (!v.sees(x, y, z)) continue;
      const dx = x - v.cx, dy = y - v.cy, dz = z - v.cz;
      if (v.clear > 0 && dx * dx + dz * dz < v.clear * v.clear && dy > -3) continue;
      const d2 = dx * dx + dy * dy + dz * dz;
      let k: number = d2 > far2 ? LODS : levelFor(d2, near, mid); if (this.corpse && k === 0) k = 1; if (k === 0) v.men += this.kit ? KITTED : 1;
      const l = this.lod[k]!, q = l.n * 16, g = k === LODS ? grown(d2) : 1, s = this.size[i]! * g, m = l.m, pop = 1 + (g - 1) * 0.5; // and a little brighter
     
      for (let j = 0; j < 11; j++) m[q + j] = b[o + j]! * s;
      m[q + 11] = 0; m[q + 12] = x; m[q + 13] = y; m[q + 14] = z; m[q + 15] = 1;
      const w = l.n * 4; l.c[w] = this.tint[i * 3]! * pop; l.c[w + 1] = this.tint[i * 3 + 1]! * pop; l.c[w + 2] = this.tint[i * 3 + 2]! * pop;
      for (let j = 0; j < 4; j++) { l.a[w + j] = this.anim[i * 4 + j]!; l.d[w + j] = this.dirt[i * 4 + j]!; }
      if (l.k) l.k[l.n] = this.kit![i]!;
      l.n++;
    }
    for (const l of this.lod) { l.mesh.thinInstanceCount = l.n; l.mesh.isVisible = l.n > 0; if (l.n) { l.mesh.thinInstanceBufferUpdated('matrix'); l.mesh.thinInstanceBufferUpdated('color'); l.mesh.thinInstanceBufferUpdated('anim'); l.mesh.thinInstanceBufferUpdated('dirt'); if (l.k) l.mesh.thinInstanceBufferUpdated('kit'); } }
  }
  dispose(): void { for (const l of this.lod) l.mesh.dispose(); this.mat.dispose(); }
}
