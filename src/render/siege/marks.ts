// The marks of a siege on the field (#373): dashes round what an order is about, and along the tunnel. They shine through dust and
// night, and lie on the ground or on the face of the wall that one sees. One draw call.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { MeshKit } from '../scene/mesh-kit';
import { Blocks } from './blocks';
import type { Col, V } from './shape';
import { after, turnAbout, type Quat } from './tumble';

/** The turn that lays +z along d. */
function along(d: V): Quat { const f = Math.hypot(d[0], d[2]); return after(turnAbout(1, 0, 0, -Math.atan2(d[1], f)), turnAbout(0, 1, 0, Math.atan2(d[0], d[2]))); }

export class Marks {
  private readonly blocks: Blocks; private readonly mat: StandardMaterial;
  constructor(kit: MeshKit) {
    const m = this.mat = new StandardMaterial('siege-marks', kit.scene); m.disableLighting = true; m.emissiveColor = Color3.White(); m.specularColor = Color3.Black(); m.zOffset = -2;
    this.blocks = new Blocks(kit, 'siege-marks', 240, m);
  }
  get mesh(): Mesh { return this.blocks.mesh; }
  begin(): void { this.blocks.begin(); }
  /** Dashes from a to b, each `long` metres with half as much between them. `off` moves them along, so that they run. */
  line(a: V, b: V, col: Col, thick = 0.32, long = 1.5, off = 0): void {
    const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); if (l < 0.1) return;
    const q = along(d), step = long * 1.5, n = Math.max(1, Math.round(l / step)), s = l / n;
    for (let i = 0; i < n; i++) { const k = ((i + 0.5 + off) % n) * s / l; this.blocks.add(a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k, q, thick, thick * 0.4, s * 0.66, col); }
  }
  /** Dashes round corners in turn. */
  ring(p: readonly V[], col: Col, thick = 0.32, long = 1.5, off = 0): void { p.forEach((a, i) => this.line(a, p[(i + 1) % p.length]!, col, thick, long, off)); }
  end(pulse = 1): void { this.mat.emissiveColor.set(pulse, pulse, pulse); this.blocks.end(); }
  dispose(): void { this.blocks.dispose(); this.mat.dispose(); }
}
