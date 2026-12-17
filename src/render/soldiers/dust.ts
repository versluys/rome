// Dust kicked up where a cavalry charge hits (issue #95): a puff where each man is knocked down,
// and a trail at the hooves of riders driving into a formation. One thin-instance mesh, a fixed
// pool of puffs, oldest overwritten first. Puffs run on sim time, so they freeze when the battle
// is paused and replay the same way.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { setS } from '../scene/matrices';

/** Seconds a puff lasts. */
const LIFE = 1.3;

export class Dust {
  private readonly mesh: Mesh;
  private readonly buf: Float32Array;
  /** Per puff: position, start time (sim seconds) and size. A start time of -1 is an empty slot. */
  private readonly px: Float32Array; private readonly py: Float32Array; private readonly pz: Float32Array;
  private readonly t0: Float32Array; private readonly sz: Float32Array;
  private next = 0;
  private lastT = 0;

  constructor(scene: Scene, private readonly cap: number) {
    const m = CreateSphere('dust', { diameter: 1, segments: 4 }, scene);
    const mat = new StandardMaterial('dustMat', scene);
    mat.diffuseColor = new Color3(0.76, 0.66, 0.5); mat.emissiveColor = new Color3(0.3, 0.25, 0.17);
    mat.specularColor = Color3.Black(); mat.alpha = 0.6; mat.disableDepthWrite = true;
    m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    this.buf = new Float32Array(cap * 16);
    m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    this.mesh = m;
    this.px = new Float32Array(cap); this.py = new Float32Array(cap); this.pz = new Float32Array(cap);
    this.t0 = new Float32Array(cap).fill(-1); this.sz = new Float32Array(cap);
  }

  /** Start a puff of the given size (metres across at its fullest) on the ground at (x, y, z), at sim time t. */
  puff(x: number, y: number, z: number, t: number, size: number): void {
    const i = this.next; this.next = (i + 1) % this.cap;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.t0[i] = t; this.sz[i] = size;
  }

  /** Remove every puff (a new battle, or a replay that jumped back in time). */
  clear(): void { this.t0.fill(-1); this.next = 0; this.mesh.thinInstanceCount = 0; this.mesh.isVisible = false; }

  /** Per frame, at sim time t: grow, lift and shrink the live puffs. */
  frame(t: number): void {
    if (t < this.lastT) this.clear();
    this.lastT = t;
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      const t0 = this.t0[i]!;
      if (t0 < 0) continue;
      const k = (t - t0) / LIFE;
      if (k >= 1) { this.t0[i] = -1; continue; }
      const s = this.sz[i]!, grow = 1 - (1 - k) * (1 - k) * (1 - k);
      // with one alpha for every puff, a puff fades out by shrinking as it thins
      const r = s * (0.35 + 0.65 * grow) * (1 - k * k * k);
      setS(this.buf, n * 16, this.px[i]!, this.py[i]! + 0.25 + s * 0.5 * k, this.pz[i]!, r, r * 0.6, r);
      n++;
    }
    this.mesh.thinInstanceCount = n; this.mesh.isVisible = n > 0;
    if (n) this.mesh.thinInstanceBufferUpdated('matrix');
  }
}
