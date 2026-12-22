// A soft shadow on the ground under every man and horse (#201), so the figures stand on the field
// instead of floating over it. One flat disc per man, darker in the middle, stretched away from the
// sun and tilted to the slope. Drawn with thin instances in one call.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';

type HeightFn = (x: number, z: number) => number;
const RIM = 12, SUN: readonly [number, number] = [-0.78, 0.62]; // the way shadows fall, from scene/scene.ts

export class Shadows {
  private readonly mesh: Mesh; private readonly buf: Float32Array; private n = 0;
  constructor(scene: Scene, private readonly cap: number) {
    const m = new Mesh('shadows', scene), vd = new VertexData(), pos = [0, 0, 0], col = [0, 0, 0, 0.46], idx: number[] = [];
    for (let ring = 1; ring <= 2; ring++) for (let i = 0; i < RIM; i++) { const a = (i / RIM) * Math.PI * 2, r = ring * 0.5; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); col.push(0, 0, 0, ring === 1 ? 0.27 : 0); }
    for (let i = 0; i < RIM; i++) { const j = (i + 1) % RIM; idx.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + RIM + i, 1 + j, 1 + RIM + j, 1 + RIM + i); }
    vd.positions = pos; vd.colors = col; vd.indices = idx; vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)); vd.applyToMesh(m);
    const mat = new StandardMaterial('shadow', scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.zOffset = -2; mat.disableDepthWrite = true;
    m.material = mat; m.hasVertexAlpha = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    this.buf = new Float32Array(cap * 16); m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false;
    this.mesh = m;
  }
  begin(): void { this.n = 0; }
  /** A shadow for a man (r about 0.55) or a rider (about 1.1), facing yaw a. */
  add(H: HeightFn, x: number, z: number, r: number, a: number, mounted: boolean): void {
    if (this.n >= this.cap) return;
    const o = this.n++ * 16, b = this.buf, cx = x + SUN[0] * r * 0.45, cz = z + SUN[1] * r * 0.45, h = H(cx, cz), e = 0.6;
    const gx = (H(cx + e, cz) - h) / e, gz = (H(cx, cz + e) - h) / e;
    // long axis: along the horse for a rider, away from the sun for a man on foot
    const lx = mounted ? Math.sin(a) : SUN[0], lz = mounted ? Math.cos(a) : SUN[1], L = r * 1.35, W = r * (mounted ? 0.72 : 0.85);
    b[o] = lx * L; b[o + 1] = (lx * gx + lz * gz) * L; b[o + 2] = lz * L; b[o + 3] = 0;
    b[o + 4] = 0; b[o + 5] = 1; b[o + 6] = 0; b[o + 7] = 0;
    b[o + 8] = -lz * W; b[o + 9] = (-lz * gx + lx * gz) * W; b[o + 10] = lx * W; b[o + 11] = 0;
    b[o + 12] = cx; b[o + 13] = h + 0.05; b[o + 14] = cz; b[o + 15] = 1;
  }
  end(): void { this.mesh.thinInstanceCount = this.n; this.mesh.isVisible = this.n > 0; if (this.n) this.mesh.thinInstanceBufferUpdated('matrix'); }
}
