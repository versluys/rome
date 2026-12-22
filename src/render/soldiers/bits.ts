// Small things that fly (#207): drops of blood where a blow lands, clods of mud behind hooves. Each is
// thrown once and falls under gravity on sim time. A fixed pool, oldest overwritten first.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { setYP } from '../scene/matrices';
import { rand } from './mover';

const G = 9.81;
export class Bits {
  private readonly mesh: Mesh; private readonly buf: Float32Array; private readonly col: Float32Array;
  /** x, y, z, vx, vy, vz, start time, life, size per bit; a start of -1 is an empty slot. */
  private readonly d: Float32Array; private next = 0; private last = 0; private seq = 0;
  constructor(scene: Scene, private readonly cap: number) {
    const m = CreateSphere('bits', { diameter: 1, segments: 2 }, scene), mat = new StandardMaterial('bits', scene);
    mat.specularColor = new Color3(0.25, 0.25, 0.25); mat.emissiveColor = new Color3(0.05, 0.05, 0.05); m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    this.buf = new Float32Array(cap * 16); this.col = new Float32Array(cap * 4).fill(1); this.d = new Float32Array(cap * 9); for (let i = 0; i < cap; i++) this.d[i * 9 + 6] = -1;
    m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceSetBuffer('color', this.col, 4, false); m.thinInstanceCount = 0; m.isVisible = false; this.mesh = m;
    this.tint = new Float32Array(cap * 3);
  }
  private readonly tint: Float32Array;
  private one(x: number, y: number, z: number, vx: number, vy: number, vz: number, t: number, size: number, r: number, g: number, b: number): void {
    const i = this.next; this.next = (i + 1) % this.cap; this.d.set([x, y, z, vx, vy, vz, t, 0.25 + (vy + Math.sqrt(vy * vy + 2 * G * y)) / G, size], i * 9); this.tint.set([r, g, b], i * 3);
  }
  /** n drops thrown from (x, y, z), mostly along yaw a. Heights are above the ground at ground level gy. */
  blood(x: number, gy: number, y: number, z: number, a: number, t: number, n: number): void {
    for (let k = 0; k < n; k++) { const s = this.seq++, w = a + (rand(s, 1) - 0.5) * 2.2, v = 0.6 + 2.6 * rand(s, 2), q = 0.10 + 0.14 * rand(s, 5); this.one(x, gy + y, z, Math.sin(w) * v, 0.6 + 2.2 * rand(s, 3), Math.cos(w) * v, t, 0.014 + 0.022 * rand(s, 4) ** 2, q * 2.1, 0.015, 0.012); }
  }
  clods(x: number, gy: number, z: number, a: number, t: number, n: number): void {
    for (let k = 0; k < n; k++) { const s = this.seq++, w = a + Math.PI + (rand(s, 1) - 0.5) * 1.3, v = 1 + 3 * rand(s, 2); this.one(x + (rand(s, 6) - 0.5) * 0.4, gy + 0.05, z, Math.sin(w) * v, 1.6 + 2.8 * rand(s, 3), Math.cos(w) * v, t, 0.035 + 0.07 * rand(s, 4) ** 2, 0.22, 0.16, 0.10); }
  }
  clear(): void { for (let i = 0; i < this.cap; i++) this.d[i * 9 + 6] = -1; this.mesh.thinInstanceCount = 0; this.mesh.isVisible = false; }
  frame(H: (x: number, z: number) => number, t: number): void {
    if (t < this.last) this.clear(); this.last = t; let n = 0; const d = this.d;
    for (let i = 0; i < this.cap; i++) {
      const o = i * 9, t0 = d[o + 6]!; if (t0 < 0) continue; const e = t - t0; if (e > 1.6) { d[o + 6] = -1; continue; }
      const x = d[o]! + d[o + 3]! * e, z = d[o + 2]! + d[o + 5]! * e, y = d[o + 1]! + d[o + 4]! * e - 0.5 * G * e * e; if (y < H(x, z)) { d[o + 6] = -1; continue; }
      const vy = d[o + 4]! - G * e, s = d[o + 8]!, q = n * 16; setYP(this.buf, q, x, y, z, Math.atan2(d[o + 3]!, d[o + 5]!), -Math.atan2(vy, Math.hypot(d[o + 3]!, d[o + 5]!)));
      for (let j = 0; j < 11; j++) this.buf[q + j]! *= j < 8 ? s : s * (1 + 0.35 * Math.abs(vy)); // drops stretch the way they fly
      this.col.set(this.tint.subarray(i * 3, i * 3 + 3), n * 4); n++;
    }
    this.mesh.thinInstanceCount = n; this.mesh.isVisible = n > 0; if (n) { this.mesh.thinInstanceBufferUpdated('matrix'); this.mesh.thinInstanceBufferUpdated('color'); }
  }
}
