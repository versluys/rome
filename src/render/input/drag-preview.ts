// The ghost blocks shown while the player right-drags a line (issue #62): one translucent block per
// selected unit, where it will stand, with a brighter bar along its front rank. Drawing only.
// Also shown while he drags units to their places before a battle (#124).
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Placement } from './formation-drag';
import type { Spot } from './placing';

const GOLD = new Color3(1, 0.85, 0.45), EMBER = new Color3(0.93, 0.42, 0.17);
interface Ghost { body: Mesh; front: Mesh }

/** Depth of the front-rank bar, metres. */
const BAR = 0.8;

export class DragPreview {
  private readonly pool: Ghost[] = [];
  private readonly ways: Mesh[] = [];
  private readonly bodyMat: StandardMaterial;
  private readonly frontMat: StandardMaterial;

  constructor(private readonly scene: Scene, private readonly H: (x: number, z: number) => number) {
    const mat = (name: string, alpha: number): StandardMaterial => {
      const m = new StandardMaterial(name, scene);
      m.emissiveColor = GOLD; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      m.disableLighting = true; m.alpha = alpha; m.backFaceCulling = false;
      return m;
    };
    this.bodyMat = mat('dragBody', 0.28); this.frontMat = mat('dragFront', 0.85);
  }

  private ghost(i: number): Ghost {
    let g = this.pool[i];
    if (g) return g;
    const box = (name: string, m: StandardMaterial): Mesh => {
      const b = CreateBox(name, { size: 1 }, this.scene);
      b.material = m; b.isPickable = false; b.renderingGroupId = 1; b.setEnabled(false);
      return b;
    };
    g = { body: box('dragB' + i, this.bodyMat), front: box('dragF' + i, this.frontMat) };
    this.pool.push(g);
    return g;
  }

  /** Show one ghost per placement and hide the rest. Drawn over the soldiers so it never hides in a crowd. `out`: the pointer is where they cannot go. */
  show(ps: readonly Placement[], out = false): void {
    this.bodyMat.emissiveColor = this.frontMat.emissiveColor = out ? EMBER : GOLD;
    ps.forEach((p, i) => {
      const g = this.ghost(i), fx = Math.sin(p.face), fz = Math.cos(p.face), rx = fz, rz = -fx;
      const hw = p.width / 2, hd = p.depth / 2;
      // Sit on the highest corner so the block does not sink into a slope.
      let y = this.H(p.x, p.z);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) y = Math.max(y, this.H(p.x + rx * hw * a + fx * hd * b, p.z + rz * hw * a + fz * hd * b));
      g.body.position.set(p.x, y + 0.2, p.z); g.body.rotation.y = p.face; g.body.scaling.set(p.width, 0.3, p.depth);
      const off = hd - BAR / 2;
      g.front.position.set(p.x + fx * off, y + 0.25, p.z + fz * off); g.front.rotation.y = p.face; g.front.scaling.set(p.width, 0.35, BAR);
      g.body.setEnabled(true); g.front.setEnabled(true);
    });
    for (let i = ps.length; i < this.pool.length; i++) { this.pool[i]!.body.setEnabled(false); this.pool[i]!.front.setEnabled(false); }
  }

  /** A line over the ground from where he points to where the unit lands, for each that lands far off. */
  lead(from: readonly (readonly [Spot, Spot])[]): void {
    from.forEach(([a, b], i) => {
      let m = this.ways[i];
      if (!m) { m = CreateBox('dragW' + i, { size: 1 }, this.scene); m.material = this.frontMat; m.isPickable = false; m.renderingGroupId = 1; this.ways.push(m); }
      const p = new Vector3(a.x, this.H(a.x, a.z) + 0.4, a.z), q = new Vector3(b.x, this.H(b.x, b.z) + 0.4, b.z);
      m.position.copyFrom(p.add(q).scale(0.5)); m.lookAt(q); m.scaling.set(0.7, 0.1, Vector3.Distance(p, q)); m.setEnabled(true);
    });
    for (let i = from.length; i < this.ways.length; i++) this.ways[i]!.setEnabled(false);
  }

  hide(): void { this.lead([]); for (const g of this.pool) { g.body.setEnabled(false); g.front.setEnabled(false); } }
}
