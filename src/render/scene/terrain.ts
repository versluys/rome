// Ground mesh shaped and colored from the sim's height function, and the scattered trees.
import type { Scene } from '@babylonjs/core/scene';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { MeshKit } from './mesh-kit';

type HeightFn = (x: number, z: number) => number;

/** The ground mesh: its side in metres and how many cells that is. */
const SIDE = 1500, CELLS = 230;
/** The height of the ground as it is drawn, level or straight between the corners of its cells, and never under the true one. For what lies flat on it. */
export function drawnGround(H: HeightFn): HeightFn {
  const c = SIDE / CELLS, line = (k: number): number => k * c - SIDE / 2;
  return (x, z) => {
    const i = Math.floor((x + SIDE / 2) / c), j = Math.floor((z + SIDE / 2) / c), u = (x - line(i)) / c, v = (z - line(j)) / c, at = (a: number, b: number): number => H(line(i + a), line(j + b));
    return Math.max(H(x, z), (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v);
  };
}

/** The color of the ground: grass in patches, and dry spots. `y`: its height. */
export function grassAt(x: number, z: number, y: number): [number, number, number] {
  const n = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.11 + Math.sin(x * 0.05));
  const dry = Math.max(0, Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.5) - 0.5) * 2;
  return [0.33 + 0.07 * n + y * 0.004 + dry * 0.2, 0.46 + 0.09 * n + y * 0.006 + dry * 0.07, 0.2 + 0.03 * n + dry * 0.03];
}

/** The material of the ground, in every battle. Mud and blood are drawn into it (soldiers/mire.ts), and real ground too (land/shader.ts). */
export function groundMaterial(scene: Scene): StandardMaterial { const gm = new StandardMaterial('gm', scene); gm.specularColor = Color3.Black(); return gm; }

/** The open field: made-up rolling ground. */
export function buildTerrain(scene: Scene, H: HeightFn, gm: StandardMaterial, wide = 1): Mesh {
  const cells = Math.round(CELLS * wide), side = SIDE * cells / CELLS, ground = CreateGround('g', { width: side, height: side, subdivisions: cells, updatable: true }, scene); // wider, with cells of the same size
  const pos = ground.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) throw new Error('ground has no positions');
  const cols = new Float32Array(pos.length / 3 * 4);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, z = pos[i + 2]!, y = H(x, z); pos[i + 1] = y;
    cols.set(grassAt(x, z, y), i / 3 * 4); cols[i / 3 * 4 + 3] = 1;
  }
  ground.updateVerticesData(VertexBuffer.PositionKind, pos);
  ground.setVerticesData(VertexBuffer.ColorKind, cols);
  const nrm: number[] = []; VertexData.ComputeNormals(pos, ground.getIndices(), nrm);
  ground.updateVerticesData(VertexBuffer.NormalKind, nrm);
  ground.refreshBoundingInfo();
  ground.material = gm; return ground;
}

/** Scatter about 520 trees (more on a wider field) outside the battle area, and off the ground `taken` by a city. Uses Math.random: the view, not the sim. */
export function buildTrees(kit: MeshKit, H: HeightFn, taken: (x: number, z: number) => boolean = () => false, wide = 1): Mesh {
  const tm = kit.merge([kit.cyl(2.2, 0.25, 0.4, 0, 1.1, 0, [0.35, 0.24, 0.14]), kit.cyl(4.5, 0, 3.6, 0, 3.8, 0, [0.16, 0.33, 0.15], 0, 0, 7), kit.cyl(3.4, 0, 2.6, 0, 5.6, 0, [0.2, 0.38, 0.17], 0, 0, 7)]);
  tm.material = kit.vmat;
  const M: Matrix[] = [], most = Math.round(520 * wide), clear = wide > 1 ? 320 * wide : 200; let tries = 0;
  while (M.length < most && tries < 20000 * wide) {
    tries++;
    const x = (Math.random() - 0.5) * 1300 * wide, z = (Math.random() - 0.5) * 1300 * wide;
    if (Math.abs(x) < clear && Math.abs(z) < 215 * wide) continue;
    if (taken(x, z)) continue;
    if (Math.sin(x * 0.019) * Math.cos(z * 0.023) + Math.sin(x * 0.007 + z * 0.006) * 0.6 < 0.15) continue;
    const s = 0.8 + Math.random() * 0.7;
    M.push(Matrix.Compose(new Vector3(s, s * (0.9 + Math.random() * 0.4), s), Quaternion.RotationYawPitchRoll(Math.random() * 6, 0, 0), new Vector3(x, H(x, z) - 0.2, z)));
  }
  const buf = new Float32Array(M.length * 16); M.forEach((m, i) => m.copyToArray(buf, i * 16));
  tm.thinInstanceSetBuffer('matrix', buf, 16, true); return tm;
}
