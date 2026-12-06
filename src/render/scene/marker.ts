// The ring that flashes where an order lands: gold for a move, red for an attack.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';

const LIFE = 1.2; // seconds

export class OrderMarker {
  private readonly mesh: Mesh;
  private readonly mat: StandardMaterial;
  private t = 0;

  constructor(scene: Scene, private readonly H: (x: number, z: number) => number) {
    this.mesh = CreateTorus('mk', { diameter: 4, thickness: 0.35, tessellation: 24 }, scene);
    this.mat = new StandardMaterial('mkm', scene); this.mat.emissiveColor = new Color3(1, 0.85, 0.4); this.mat.disableLighting = true; this.mat.alpha = 0.85;
    this.mesh.material = this.mat; this.mesh.isPickable = false; this.mesh.setEnabled(false);
  }

  show(x: number, z: number, enemy: boolean): void {
    this.mesh.position.set(x, this.H(x, z) + 0.4, z);
    this.mat.emissiveColor = enemy ? new Color3(1, 0.3, 0.2) : new Color3(1, 0.85, 0.4);
    this.mesh.setEnabled(true); this.t = LIFE;
  }

  /** Per frame: grow and fade, then hide. */
  frame(dt: number): void {
    if (this.t <= 0) return;
    this.t -= dt; this.mesh.scaling.setAll(1 + (LIFE - this.t) * 0.6); this.mat.alpha = Math.max(0, this.t / LIFE);
    if (this.t <= 0) this.mesh.setEnabled(false);
  }
}
