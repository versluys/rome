// Turns the warships into Babylon meshes (#316). Owned by the Art agent. Nothing is downloaded: the
// ships are built in code the first time they are asked for.
//   const id = shipFor(faction);                         // null for Talassa
//   const parts = shipMeshes(scene, id, 2);              // one mesh per piece, ready for thin instances
//   shipPose(id, { x, y, z, heading, scale, time, speed }, matrices);  // sixteen numbers per piece, in the order of SHIP_PARTS
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { buildShip } from './build';
import type { Parts } from './build';
import { SHIP_PARTS } from './fleet';
import type { ShipId, ShipPart } from './fleet';
import { sailPicture } from './sail';

export { SHIP_PARTS, SHIPS, shipFor, shipPose } from './fleet';
export type { Sailing, ShipId, ShipPart } from './fleet';

const built = new Map<string, Parts>();
/** Wood, metal and paint for every ship: colors in the vertices. */
export function hullMaterial(scene: Scene): StandardMaterial {
  const had = scene.getMaterialByName('ship-hull') as StandardMaterial | null; if (had) return had;
  const m = new StandardMaterial('ship-hull', scene); m.specularColor = new Color3(0.10, 0.10, 0.09); m.specularPower = 24; return m;
}
/** One navy's sail: seen from both sides, with its device. */
export function sailMaterial(scene: Scene, id: ShipId): StandardMaterial {
  const name = `ship-sail-${id}`, had = scene.getMaterialByName(name) as StandardMaterial | null; if (had) return had;
  const m = new StandardMaterial(name, scene), t = sailPicture(id), tex = RawTexture.CreateRGBATexture(t.data, t.size, t.size, scene, true, true, Texture.TRILINEAR_SAMPLINGMODE);
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE; tex.anisotropicFilteringLevel = 4;
  m.diffuseTexture = tex; m.specularColor = Color3.Black(); m.emissiveColor = new Color3(0.10, 0.10, 0.10); m.backFaceCulling = false; m.twoSidedLighting = true; // cloth lets some light through
  return m;
}
/** The pieces of a ship at one level of detail (0 near, 2 the campaign map), with their materials. A piece the ship does not have is left out. */
export function shipMeshes(scene: Scene, id: ShipId, lod: 0 | 1 | 2): Partial<Record<ShipPart, Mesh>> {
  const key = `${id}-${lod}`; let parts = built.get(key); if (!parts) { parts = buildShip(id, lod); built.set(key, parts); }
  const out: Partial<Record<ShipPart, Mesh>> = {};
  for (const p of SHIP_PARTS) {
    const g = parts[p]; if (!g.verts) continue;
    const m = new Mesh(`ship-${key}-${p}`, scene), vd = new VertexData(), col = new Float32Array(g.verts * 4);
    for (let i = 0; i < g.verts; i++) { col[i * 4] = g.col[i * 3]!; col[i * 4 + 1] = g.col[i * 3 + 1]!; col[i * 4 + 2] = g.col[i * 3 + 2]!; col[i * 4 + 3] = 1; }
    vd.positions = g.pos; vd.normals = g.nrm; vd.colors = col; vd.indices = g.idx; if (p === 'sail') vd.uvs = g.uv; vd.applyToMesh(m);
    m.material = p === 'sail' ? sailMaterial(scene, id) : hullMaterial(scene); m.hasVertexAlpha = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; out[p] = m;
  }
  return out;
}
