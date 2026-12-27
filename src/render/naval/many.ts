// One mesh drawn many times: one draw call for all of them (#379).
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

export class Many {
  private readonly m: Float32Array; private readonly c: Float32Array | null; private n = 0; private warm = false; private tries = 0;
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
  /** A mesh that nobody has seen yet is drawn once with no size at all until its shader is built, or it would be missing for the first
   *  moments when he zooms in on it. The light of the sky comes a little later than the rest and changes the shaders once more. */
  private warms(): boolean {
    const s = this.mesh.getScene(); if (!this.mesh.material) return false; this.m.fill(0, 0, 16); this.mesh.setEnabled(true); this.mesh.thinInstanceCount = 1; this.mesh.thinInstanceBufferUpdated('matrix');
    this.warm = ++this.tries > 900 || (this.tries > 3 && s.environmentTexture !== null && this.mesh.isReady(true)); return true;
  }
  end(): void { if (!this.n && !this.warm && this.warms()) return; this.mesh.setEnabled(this.n > 0); this.mesh.thinInstanceCount = this.n; if (!this.n) return; this.mesh.thinInstanceBufferUpdated('matrix'); if (this.c) this.mesh.thinInstanceBufferUpdated('color'); }
}
