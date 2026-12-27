// Many blocks in one draw call (#373): a box a metre wide, drawn once for each block with its own size, place and color.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Material } from '@babylonjs/core/Materials/material';
import type { MeshKit } from '../scene/mesh-kit';
import type { Col } from './shape';
import { put, type Quat } from './tumble';

export class Blocks {
  readonly mesh: Mesh; private readonly m: Float32Array; private readonly c: Float32Array; private n = 0;
  constructor(kit: MeshKit, name: string, private readonly cap: number, material: Material = kit.vmat) {
    this.mesh = kit.merge([kit.box(1, 1, 1, 0, 0, 0, [1, 1, 1])]); this.mesh.name = name; this.mesh.material = material;
    this.m = new Float32Array(cap * 16); this.c = new Float32Array(cap * 4).fill(1);
    this.mesh.thinInstanceSetBuffer('matrix', this.m, 16, false); this.mesh.thinInstanceSetBuffer('color', this.c, 4, false); this.end();
  }
  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, q: Quat, w: number, h: number, d: number, col: Col): void {
    if (this.n >= this.cap) return;
    put(this.m, this.n * 16, x, y, z, q, w, h, d); this.c[this.n * 4] = col[0]; this.c[this.n * 4 + 1] = col[1]; this.c[this.n * 4 + 2] = col[2]; this.n++;
  }
  /** Draw what was added since `begin`. */
  end(): void { this.mesh.thinInstanceCount = this.n; this.mesh.isVisible = this.n > 0; if (this.n) { this.mesh.thinInstanceBufferUpdated('matrix'); this.mesh.thinInstanceBufferUpdated('color'); } }
  get count(): number { return this.n; }
  dispose(): void { this.mesh.dispose(); }
}
