// One mesh drawn many times: one draw call for all of them (#379).
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

export class Many {
  private readonly m: Float32Array; private readonly c: Float32Array | null; private n = 0;
  /** `colored`: each one has a color of its own, which its vertex colors are multiplied by. */
  constructor(private readonly mesh: Mesh, private readonly most: number, colored = false) {
    this.m = new Float32Array(16 * most); this.c = colored ? new Float32Array(4 * most).fill(1) : null;
    mesh.thinInstanceSetBuffer('matrix', this.m, 16, false); if (this.c) mesh.thinInstanceSetBuffer('color', this.c, 4, false);
    mesh.thinInstanceCount = 0; mesh.setEnabled(false);
  }
  begin(): void { this.n = 0; }
  add(from: Float32Array, at: number, color?: readonly number[]): void {
    if (this.n >= this.most) return;
    this.m.set(from.subarray(at, at + 16), 16 * this.n); if (this.c && color) this.c.set(color, 4 * this.n);
    this.n++;
  }
  end(): void { this.mesh.setEnabled(this.n > 0); this.mesh.thinInstanceCount = this.n; if (!this.n) return; this.mesh.thinInstanceBufferUpdated('matrix'); if (this.c) this.mesh.thinInstanceBufferUpdated('color'); }
}
