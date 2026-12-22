// Blood spreading under the fallen (#207): one dark patch per body, ragged at the edge, laid on the
// slope and growing for some seconds after he falls. Drawn with thin instances in one call.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { setG } from '../scene/matrices';
import { rand } from './mover';

type HeightFn = (x: number, z: number) => number;
const RIM = 22, GROW = 9;

export class Pools {
  private readonly mesh: Mesh; private readonly buf: Float32Array; private n = 0;
  private readonly wet: { i: number; x: number; z: number; t0: number; r: number; a: number }[] = [];
  constructor(scene: Scene, private readonly cap: number) {
    const m = new Mesh('pools', scene), vd = new VertexData(), pos = [0, 0, 0], col = [0.13, 0.008, 0.006, 0.93], idx: number[] = [];
    for (const [ring, alpha] of [[0.74, 0.88], [1, 0]] as const) for (let i = 0; i < RIM; i++) { const a = (i / RIM) * Math.PI * 2, r = ring * (0.72 + 0.20 * Math.sin(a * 3 + 1) + 0.11 * Math.sin(a * 5) + 0.10 * Math.sin(a * 8 + 2)); pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); col.push(0.20, 0.014, 0.010, alpha); }
    for (let i = 0; i < RIM; i++) { const j = (i + 1) % RIM; idx.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + RIM + i, 1 + j, 1 + RIM + j, 1 + RIM + i); }
    vd.positions = pos; vd.colors = col; vd.indices = idx; vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)); vd.applyToMesh(m);
    const mat = new StandardMaterial('pool', scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.zOffset = -1.5; mat.disableDepthWrite = true;
    m.material = mat; m.hasVertexAlpha = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    this.buf = new Float32Array(cap * 16); m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    this.mesh = m;
  }
  add(x: number, z: number, t: number, r: number): void { const i = this.n % this.cap; this.n++; this.wet.push({ i, x, z, t0: t, r: r * (0.7 + 0.6 * rand(this.n, 1)), a: rand(this.n, 2) * 6.28 }); }
  clear(): void { this.n = 0; this.wet.length = 0; this.mesh.thinInstanceCount = 0; this.mesh.isVisible = false; }
  frame(H: HeightFn, t: number): void {
    if (!this.wet.length) return;
    for (let k = this.wet.length - 1; k >= 0; k--) {
      const w = this.wet[k]!, p = Math.min(1, Math.max(0, (t - w.t0 - 0.6) / GROW)), s = w.r * Math.sqrt(p), h = H(w.x, w.z), o = w.i * 16;
      setG(this.buf, o, w.x, h + 0.035, w.z, w.a, (H(w.x + 0.6, w.z) - h) / 0.6, (H(w.x, w.z + 0.6) - h) / 0.6, 1);
      for (let j = 0; j < 11; j++) this.buf[o + j]! *= s;
      if (p >= 1) this.wet.splice(k, 1);
    }
    this.mesh.thinInstanceCount = Math.min(this.n, this.cap); this.mesh.isVisible = true; this.mesh.thinInstanceBufferUpdated('matrix');
  }
}
