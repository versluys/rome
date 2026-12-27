// Turns the warships into Babylon meshes (#316, #319). Owned by the Art agent. Nothing is downloaded: the
// ships are built in code the first time they are asked for.
//   const id = shipFor(faction);                         // null for Tallas
//   const parts = shipMeshes(scene, id, 2);              // one mesh per piece, ready for thin instances
//   shipPose(id, { x, y, z, heading, scale, time, speed }, matrices);  // sixteen numbers per piece, in the order of SHIP_PARTS
// Damage:
//   shipMeshes(scene, id, 2, { wear: wearOf(hull) });    // torn sails, holes, broken oars: other shapes, the same materials
//   shipPose(id, { ..., hull, lean, sink, strike }, matrices);  // lower and leaning by its hull; sink 0 to 1 afloat to gone; strike 0 to 1 the sail comes down
//   shipMeshes(scene, id, 2, { wear, struck: true });    // a ship that is taken: her streamer and her fighters are gone
//   prizeFlag(scene, winner); flagPose(id, sailing, k, matrix);  // the winner's colors go up on a ship that is taken, k from 0 to 1
//   waterline(scene);                                    // hides what is under the water, where ships are drawn over the map
// The blows, each driven by k from 0 to 1. They give a Sailing for shipPose(); see film.ts:
//   const { beak, victim } = ramming(id, her, side, k);          // the Sunbeak rams her at RAM_HIT, sticks, and backs out
//   const { galley, victim, over } = boarding(id, her, side, k); // the Span Galley comes in, drops her bridge, and the marines cross
//   marineMesh(scene, 2); marinesOver(id, galley, victim, side, over, 2, matrices);  // those marines, marinesOf(2) of them
//   shipPose('fin_boat', finTurn(from, by, k), matrices);        // the Fin Boat goes about through `by` radians
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { buildMarine, buildShip, HEM_U } from './build';
import type { Parts } from './build';
import type { Make } from './build';
import { FLAG, SHIP_PARTS, shipFor } from './fleet';
import type { ShipId, ShipPart } from './fleet';
import { Geo, surface, tube } from '../hero/geom';
import { hexc } from '../hero/textures';
import { FACTION_COLORS } from '../palettes';
import type { FactionId } from '../types';
import { sailPicture } from './sail';

export { flagPose, SHIP_PARTS, SHIPS, shipFor, shipPose, wearOf, WEARS } from './fleet';
export type { Sailing, ShipId, ShipPart, Wear } from './fleet';
export type { Make } from './build';
export { boarding, BRIDGE_FALLS, BRIDGE_LANDS, finTurn, marinesOf, marinesOver, RAM_HIT, ramming } from './film';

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
/** One mesh from a shape: colors in the vertices, and the picture's place when it is cloth. */
export function meshOf(scene: Scene, name: string, g: Geo, cloth: boolean): Mesh {
  const m = new Mesh(name, scene), vd = new VertexData(), col = new Float32Array(g.verts * 4);
  for (let i = 0; i < g.verts; i++) { col[i * 4] = g.col[i * 3]!; col[i * 4 + 1] = g.col[i * 3 + 1]!; col[i * 4 + 2] = g.col[i * 3 + 2]!; col[i * 4 + 3] = 1; }
  vd.positions = g.pos; vd.normals = g.nrm; vd.colors = col; vd.indices = g.idx; if (cloth) vd.uvs = g.uv; vd.applyToMesh(m);
  m.hasVertexAlpha = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; return m;
}
/**
 * The pieces of a ship at one level of detail (0 near, 2 the campaign map), with their materials. A piece the ship does not have is left out.
 * `make.wear` gives the hurt ship, see wearOf(). It uses the materials of the whole one, so nothing is compiled when a ship is hit.
 */
export function shipMeshes(scene: Scene, id: ShipId, lod: 0 | 1 | 2, make: Make = {}): Partial<Record<ShipPart, Mesh>> {
  const wear = make.wear ?? 'whole', key = `${id}-${lod}${wear === 'whole' ? '' : `-${wear}`}${make.marines === false ? '-away' : ''}${make.struck ? '-struck' : ''}${make.bare ? '-bare' : ''}`; let parts = built.get(key); if (!parts) { parts = buildShip(id, lod, make); built.set(key, parts); }
  const out: Partial<Record<ShipPart, Mesh>> = {};
  for (const p of SHIP_PARTS) {
    const g = parts[p]; if (!g.verts) continue;
    const m = meshOf(scene, `ship-${key}-${p}`, g, p === 'sail'); m.material = p === 'sail' ? sailMaterial(scene, id) : hullMaterial(scene); out[p] = m;
  }
  return out;
}
/** One River Marine, to be drawn marinesOf() times with the matrices of marinesOver(). Use it with a galley made with { marines: false }. */
export function marineMesh(scene: Scene, lod: 0 | 1 | 2): Mesh { const m = meshOf(scene, `ship-marine-${lod}`, buildMarine(lod), false); m.material = hullMaterial(scene); return m; }
/** The flag a winner hoists on a ship he has taken: his own sail's device on a great flag. One mesh; put it where flagPose() says. */
export function prizeFlag(scene: Scene, winner: FactionId): Mesh {
  const g = new Geo(), id = shipFor(winner), [w, h] = FLAG, c = FACTION_COLORS[winner], field = hexc(c.field), trim = hexc(c.trim);
  const f = (u: number, v: number): [number, number, number] => [w * u, -h * v - 0.30 * u * u, 0.42 * Math.sin(u * 5.2) * u];
  if (id) surface(g, 8, 3, f, { inside: false, uvFn: (u, v) => [0.985 * u, 1 - v], col: u => 0.90 + 0.12 * Math.sin(u * 5.2 + 1.2) });
  else for (const q of [1, -1]) surface(g, 9, 5, f, { inside: [0, 0, q * 60], warpU: u => (u < 0.7 ? u * 1.25 : u < 0.8 ? 0.93 : u < 0.95 ? 0.94 : 1), warpV: v => [0, 0.10, 0.11, 0.89, 0.90, 1][Math.round(v * 5)]!, col: (u, v) => (v < 0.105 || v > 0.895 || u > 0.935 ? trim : field) }); // Tallas has no sails: plain cloth with its border
  tube(g, t => [0, 0.35 - (h + 0.7) * t, 0], () => 0.09, 4, 1, [0, 0, 1], id ? { uvFn: () => [HEM_U, 0.5] } : { col: () => trim }); // its staff
  const m = meshOf(scene, `prize-flag-${winner}`, g, !!id); m.material = id ? sailMaterial(scene, id) : hullMaterial(scene); return m;
}
/**
 * The campaign map draws its figures over the map, so the sea cannot hide the part of a hull that is under it. This disc does: it is
 * never seen, but nothing of a ship shows below it. Lay it on the water at the ship, scale it by the ship's length in the world, in
 * the same rendering group. The engine draws it before everything else in that group, whenever it was made. Only a ship that is hurt or sinking needs it.
 */
export function waterline(scene: Scene): Mesh {
  const g = new Geo(); surface(g, 12, 1, (u, v) => [Math.cos(u * Math.PI * 2) * v * 1.8, 0, Math.sin(u * Math.PI * 2) * v * 1.8], { closedU: true, inside: [0, -9, 0] });
  const m = meshOf(scene, 'ship-waterline', g, false); let mat = scene.getMaterialByName('ship-waterline') as StandardMaterial | null;
  if (!mat) { mat = new StandardMaterial('ship-waterline', scene); mat.disableColorWrite = true; mat.needDepthPrePass = true; mat.disableLighting = true; mat.backFaceCulling = false; }
  m.material = mat; return m;
}
