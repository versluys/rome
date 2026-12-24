// Ground mesh shaped and colored from the sim's height function, and the scattered trees.
import type { Scene } from '@babylonjs/core/scene';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { MeshKit } from './mesh-kit';

type HeightFn = (x: number, z: number) => number;

export function buildTerrain(scene: Scene, H: HeightFn): void {
  const ground = CreateGround('g', { width: 1500, height: 1500, subdivisions: 230, updatable: true }, scene);
  const pos = ground.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) throw new Error('ground has no positions');
  const cols = new Float32Array(pos.length / 3 * 4);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, z = pos[i + 2]!, y = H(x, z); pos[i + 1] = y;
    const n = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.11 + Math.sin(x * 0.05));
    const dry = Math.max(0, Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.5) - 0.5) * 2;
    const j = i / 3 * 4;
    cols[j] = 0.33 + 0.07 * n + y * 0.004 + dry * 0.2; cols[j + 1] = 0.46 + 0.09 * n + y * 0.006 + dry * 0.07; cols[j + 2] = 0.2 + 0.03 * n + dry * 0.03; cols[j + 3] = 1;
  }
  ground.updateVerticesData(VertexBuffer.PositionKind, pos);
  ground.setVerticesData(VertexBuffer.ColorKind, cols);
  const nrm: number[] = []; VertexData.ComputeNormals(pos, ground.getIndices(), nrm);
  ground.updateVerticesData(VertexBuffer.NormalKind, nrm);
  ground.refreshBoundingInfo();
  const gm = new StandardMaterial('gm', scene); gm.specularColor = Color3.Black(); ground.material = gm;
}

/** Scatter about 520 trees outside the battle area, and off the ground `taken` by a city. Uses Math.random: the view, not the sim. */
export function buildTrees(kit: MeshKit, H: HeightFn, taken: (x: number, z: number) => boolean = () => false): void {
  const tm = kit.merge([kit.cyl(2.2, 0.25, 0.4, 0, 1.1, 0, [0.35, 0.24, 0.14]), kit.cyl(4.5, 0, 3.6, 0, 3.8, 0, [0.16, 0.33, 0.15], 0, 0, 7), kit.cyl(3.4, 0, 2.6, 0, 5.6, 0, [0.2, 0.38, 0.17], 0, 0, 7)]);
  tm.material = kit.vmat;
  const M: Matrix[] = []; let tries = 0;
  while (M.length < 520 && tries < 20000) {
    tries++;
    const x = (Math.random() - 0.5) * 1300, z = (Math.random() - 0.5) * 1300;
    if (Math.abs(x) < 200 && Math.abs(z) < 215) continue;
    if (taken(x, z)) continue;
    if (Math.sin(x * 0.019) * Math.cos(z * 0.023) + Math.sin(x * 0.007 + z * 0.006) * 0.6 < 0.15) continue;
    const s = 0.8 + Math.random() * 0.7;
    M.push(Matrix.Compose(new Vector3(s, s * (0.9 + Math.random() * 0.4), s), Quaternion.RotationYawPitchRoll(Math.random() * 6, 0, 0), new Vector3(x, H(x, z) - 0.2, z)));
  }
  const buf = new Float32Array(M.length * 16); M.forEach((m, i) => m.copyToArray(buf, i * 16));
  tm.thinInstanceSetBuffer('matrix', buf, 16, true);
}
