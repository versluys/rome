// Small mesh helpers: vertex-colored primitives merged into one mesh, plus the shared materials.
// Colors are [r, g, b] in 0..1.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';

export type Rgb = readonly [number, number, number];

export interface MeshKit {
  readonly scene: Scene;
  /** Vertex-colored material for soldiers, trees and missiles. */
  readonly vmat: StandardMaterial;
  /** Flat grey material for corpses. */
  readonly deadMat: StandardMaterial;
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: Rgb, rx?: number, rz?: number): Mesh;
  sph(di: number, x: number, y: number, z: number, c: Rgb): Mesh;
  cyl(h: number, dt: number, db: number, x: number, y: number, z: number, c: Rgb, rx?: number, rz?: number, t?: number): Mesh;
  /** Merge parts into one unpickable mesh that is always drawn (thin instances skip culling). */
  merge(parts: Mesh[]): Mesh;
}

function paint(m: Mesh, c: Rgb): Mesh {
  const n = m.getTotalVertices(), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a[i * 4] = c[0]; a[i * 4 + 1] = c[1]; a[i * 4 + 2] = c[2]; a[i * 4 + 3] = 1; }
  m.setVerticesData(VertexBuffer.ColorKind, a);
  return m;
}

/** Materials are created on the first call, in the same order as the sandbox, so call this once per scene. */
export function createMeshKit(scene: Scene): MeshKit {
  const vmat = new StandardMaterial('vm', scene); vmat.specularColor = new Color3(0.08, 0.08, 0.08);
  const deadMat = new StandardMaterial('dm', scene); deadMat.diffuseColor = new Color3(0.62, 0.58, 0.55); deadMat.specularColor = Color3.Black();
  return {
    scene, vmat, deadMat,
    box(w, h, d, x, y, z, c, rx = 0, rz = 0) { const m = CreateBox('', { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); return paint(m, c); },
    sph(di, x, y, z, c) { const m = CreateSphere('', { diameter: di, segments: 5 }, scene); m.position.set(x, y, z); return paint(m, c); },
    cyl(h, dt, db, x, y, z, c, rx = 0, rz = 0, t = 8) { const m = CreateCylinder('', { height: h, diameterTop: dt, diameterBottom: db, tessellation: t }, scene); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); return paint(m, c); },
    merge(parts) {
      const m = Mesh.MergeMeshes(parts, true, true);
      if (!m) throw new Error('mesh merge failed');
      m.isPickable = false; m.alwaysSelectAsActiveMesh = true; return m;
    },
  };
}
