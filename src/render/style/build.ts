// Babylon builders for soldier meshes and their material. Owned by the Art agent.
// Render calls buildSoldierMesh() where it used to call its own buildSoldier(), and gets back one
// merged mesh with vertex colors, ready for thin instances. Outlines are inverted hulls baked into
// the same mesh, so they need no extra draw call and no extra thin-instance buffer.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Scene } from '@babylonjs/core/scene';
import { baseParts, silhouette } from './silhouettes';
import type { Part, Pose, Rgb, Side, StyleOption } from './types';

/** Class for the unit types the sandbox ships with. New types pass `cls` explicitly. */
const KNOWN_CLS: Readonly<Record<string, string>> = {
  heavy: 'inf', warband: 'inf', archer: 'archer', skirm: 'skirm', captain: 'cap', cavalry: 'cav',
  // v1 roster keys (docs/units/roster.md)
  rr_marine: 'inf', hc_torc: 'inf', rr_horse: 'cav', hc_riders: 'cav', rr_legate: 'cap', hc_hearth: 'cap',
};

export interface SoldierMeshOptions {
  /** 'testudo' gives heavy infantry the shield-roof pose and warbands the shield-wall pose. */
  readonly pose?: Pose;
  /** Unit class ('inf', 'archer', 'skirm', 'cav', 'cap'), for types this module has no silhouette for. */
  readonly cls?: string;
}

const mats = new WeakMap<Scene, Map<string, StandardMaterial>>();
/** One shared soldier material per style and scene. */
export function soldierMaterial(scene: Scene, style: StyleOption): StandardMaterial {
  let m = mats.get(scene);
  if (!m) { m = new Map(); mats.set(scene, m); }
  let mat = m.get(style.id);
  if (!mat) {
    const M = style.material;
    mat = new StandardMaterial('soldier-' + style.id, scene);
    mat.diffuseColor = new Color3(M.diffuse, M.diffuse, M.diffuse);
    mat.emissiveColor = new Color3(M.emissive, M.emissive, M.emissive); // multiplied by vertex color in StandardMaterial
    mat.specularColor = new Color3(M.specular, M.specular, M.specular);
    mat.specularPower = M.specularPower;
    m.set(style.id, mat);
  }
  return mat;
}

// Small deterministic hash so painted jitter looks the same every run.
function hash01(n: number): number { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }

function prim(scene: Scene, part: Part, sc: number, grow: number, segs: number, back: boolean): Mesh {
  const so = back ? Mesh.BACKSIDE : Mesh.FRONTSIDE, g2 = grow * 2;
  let m: Mesh;
  if (part.k === 'box') m = CreateBox('', { width: part.s[0] * sc + g2, height: part.s[1] * sc + g2, depth: part.s[2] * sc + g2, sideOrientation: so }, scene);
  else if (part.k === 'sph') m = CreateSphere('', { diameter: part.d * sc + g2, segments: segs, sideOrientation: so }, scene);
  else m = CreateCylinder('', { height: part.h * sc + g2, diameterTop: part.dt * sc + (part.dt > 0 ? g2 : 0), diameterBottom: part.db * sc + g2, tessellation: part.t ?? 8, sideOrientation: so }, scene);
  m.position.set(part.p[0] * sc, part.p[1] * sc, part.p[2] * sc);
  if (part.k !== 'sph' && part.r) m.rotation.set(part.r[0], part.r[1], part.r[2]);
  m.bakeCurrentTransformIntoVertices();
  return m;
}

function paint(m: Mesh, c: Rgb, style: StyleOption | null, top: number, partSeed: number): void {
  const pos = m.getVerticesData(VertexBuffer.PositionKind)!, nrm = m.getVerticesData(VertexBuffer.NormalKind)!;
  const n = pos.length / 3, out = new Float32Array(n * 4);
  const j = style && style.jitter ? 1 + (hash01(partSeed) - 0.5) * 2 * style.jitter : 1;
  for (let i = 0; i < n; i++) {
    let r = c[0] * j, g = c[1] * j, b = c[2] * j;
    if (style) {
      if (style.footShade) { const k = 1 - style.footShade * (1 - Math.min(1, Math.max(0, pos[i * 3 + 1]! / top))); r *= k; g *= k; b *= k; }
      const ny = nrm[i * 3 + 1]!;
      if (style.topLight && ny > 0.35) { const k = style.topLight * ny; r += (1 - r) * k; g += (1 - g) * k; b += (1 - b) * k; }
    }
    out[i * 4] = Math.min(1, r); out[i * 4 + 1] = Math.min(1, g); out[i * 4 + 2] = Math.min(1, b); out[i * 4 + 3] = 1;
  }
  m.setVerticesData(VertexBuffer.ColorKind, out);
}

/**
 * Build one soldier mesh for a unit type and faction in the given style.
 * The mesh faces +z with its feet at y = 0, has the style's material, and is ready for thin instances.
 */
export function buildSoldierMesh(scene: Scene, style: StyleOption, type: string, side: Side, opts: SoldierMeshOptions = {}): Mesh {
  const cls = opts.cls ?? KNOWN_CLS[type] ?? 'inf';
  const pal = style.factions[side].roles, sc = style.figureScale, segs = style.sphereSegments;
  const parts = silhouette(style.silhouettes, type, cls, side, opts.pose ?? 'stand');
  const top = (cls === 'cap' || cls === 'cav' ? 2.9 : 1.9) * sc;
  const meshes: Mesh[] = [];
  parts.forEach((p, i) => {
    const m = prim(scene, p, sc, 0, segs, false); paint(m, pal[p.c], style, top, i * 31 + side * 7 + type.length); meshes.push(m);
    if (style.outline.width > 0 && p.o) { const h = prim(scene, p, sc, style.outline.width, segs, true); paint(h, style.outline.color, null, top, 0); meshes.push(h); }
  });
  if (style.bases) for (const p of baseParts(cls)) { const m = prim(scene, p, 1, 0, segs, false); paint(m, pal[p.c], null, top, 0); meshes.push(m); }
  const mesh = Mesh.MergeMeshes(meshes, true, true)!;
  if (style.flatShaded) mesh.convertToFlatShadedMesh();
  mesh.name = `soldier-${style.id}-${type}-${side}${opts.pose === 'testudo' ? '-testudo' : ''}`;
  mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;
  mesh.material = soldierMaterial(scene, style);
  return mesh;
}
