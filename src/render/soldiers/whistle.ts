// The captain's whistling arrow (#359, Whistling Bows): the arrow that calls a new enemy can be seen from far off.
// It carries a hollow bone behind the point, draws a turquoise streak after it, and the scream leaves
// rings in the air. Only drawn. Reads the missiles of the sim and changes nothing in them.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { setYP } from '../scene/matrices';
import type { Projectile } from '../sim-view';

/** Metres of streak behind the arrow; seconds between two rings; seconds a ring lasts and how wide it grows, metres. */
const STREAK = 7, RING_EVERY = 0.075, RING_S = 0.75, RING_W = 1.25;
const CAP = 160, TAU = Math.PI * 2;
/** The sim marks the arrow with which a captain calls a new enemy. */
type Shot = Projectile & { readonly whistle?: boolean };

export class Whistle {
  private readonly mesh: Mesh; private readonly m = new Float32Array(CAP * 16); private readonly c = new Float32Array(CAP * 4);
  private readonly loud = new Map<Projectile, number>();
  /** x, y, z, yaw, pitch, start. */ private rings: number[][] = []; private last = 0;
  constructor(scene: Scene) {
    // one shape for both: a ring in the plane across the flight, and for the streak the same ring drawn out into a cone
    const pos: number[] = [], idx: number[] = [], N = 18;
    for (let i = 0; i <= N; i++) { const a = (i / N) * TAU; pos.push(Math.cos(a), Math.sin(a), 0, Math.cos(a) * 0.80, Math.sin(a) * 0.80, -1); if (i < N) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
    const g = new Mesh('whistle', scene), vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)); vd.colors = new Array<number>((pos.length / 3) * 4).fill(1); vd.applyToMesh(g);
    const mat = new StandardMaterial('whistle', scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.disableDepthWrite = true;
    g.material = mat; g.hasVertexAlpha = true; g.isPickable = false; g.alwaysSelectAsActiveMesh = true; g.thinInstanceSetBuffer('matrix', this.m, 16, false); g.thinInstanceSetBuffer('color', this.c, 4, false); g.thinInstanceCount = 0; g.isVisible = false; this.mesh = g;
  }
  clear(): void { this.rings = []; this.loud.clear(); this.mesh.thinInstanceCount = 0; this.mesh.isVisible = false; }
  /** Does this arrow whistle? Asked for every missile in the air, every frame. */
  hears(p: Shot): boolean { if (!p.whistle) return false; if (!this.loud.has(p)) this.loud.set(p, -1); return true; }
  frame(proj: readonly Projectile[], t: number): void {
    if (t < this.last) this.clear(); this.last = t; let n = 0;
    const put = (x: number, y: number, z: number, yaw: number, pitch: number, w: number, len: number, alpha: number): void => {
      if (n >= CAP) return; const o = n * 16, m = this.m; setYP(m, o, x, y, z, yaw, pitch); for (let j = 0; j < 8; j++) m[o + j]! *= w; for (let j = 8; j < 11; j++) m[o + j]! *= len;
      this.c.set([0.42, 0.97, 0.90, alpha], n * 4); n++;
    };
    if (this.loud.size) { const air = new Set(proj); for (const p of this.loud.keys()) if (!air.has(p)) this.loud.delete(p); }
    for (const [p, was] of this.loud) {
      const h = Math.hypot(p.vx, p.vz), yaw = Math.atan2(p.vx, p.vz), pitch = -Math.atan2(p.vy, h), v = Math.hypot(h, p.vy) || 1;
      for (let k = 0; k < 4; k++) put(p.x - (p.vx / v) * STREAK * k * 0.25, p.y - (p.vy / v) * STREAK * k * 0.25, p.z - (p.vz / v) * STREAK * k * 0.25, yaw, pitch, 0.075 * (1 - k * 0.2), STREAK * 0.25, 0.80 * (1 - k * 0.24));
      if (t - was >= RING_EVERY) { this.loud.set(p, t); this.rings.push([p.x, p.y, p.z, yaw, pitch, t]); }
    }
    this.rings = this.rings.filter(r => t - r[5]! < RING_S);
    for (const [x, y, z, yaw, pitch, t0] of this.rings as [number, number, number, number, number, number][]) { const e = (t - t0) / RING_S; put(x, y, z, yaw, pitch, 0.12 + RING_W * Math.sqrt(e), 0.05, 0.62 * (1 - e) ** 1.4); }
    this.mesh.thinInstanceCount = n; this.mesh.isVisible = n > 0; if (n) { this.mesh.thinInstanceBufferUpdated('matrix'); this.mesh.thinInstanceBufferUpdated('color'); }
  }
}
