// Loads the baked troop figures and turns them into Babylon meshes (North Star troops, #201).
// Owned by the Art agent. Render calls loadTroops() once, then troopMesh() per figure and level.
import type { Scene } from '@babylonjs/core/scene';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import url from '../../../../assets/troops/troops.bin?url';
import { decode } from './format';
import type { LodMesh } from './format';
import type { FigureId } from './roster';

let data: Record<string, LodMesh[]> | null = null;
/** Fetch the figures. Returns false if they cannot be loaded; the caller then keeps the box figures. */
export async function loadTroops(): Promise<boolean> {
  if (data) return true;
  try { const r = await fetch(url); if (!r.ok) return false; data = decode(await r.arrayBuffer()); return true; }
  catch (e) { console.warn('troop figures did not load', e); return false; }
}
export const troopsReady = (): boolean => data !== null;
export const LODS = 3;

/**
 * Shine for the baked figures. The vertex alpha is gloss: polished surfaces reflect a simple sky
 * (pale above, earth below) tinted by their own color, and catch the sun. No textures are needed.
 */
class GlossPlugin extends MaterialPluginBase {
  constructor(m: StandardMaterial) { super(m, 'TroopGloss', 210, { TROOPGLOSS: false }); this._enable(true); }
  override getClassName(): string { return 'GlossPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.TROOPGLOSS = true; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return { CUSTOM_FRAGMENT_BEFORE_FOG: `
#if defined(VERTEXCOLOR) || defined(INSTANCESCOLOR) && defined(INSTANCES)
{
  float g = clamp(vColor.a, 0.0, 1.0) * ${this._material.name === 'troop-dead' ? '0.4' : '1.0'};
  vec3 R = reflect(-viewDirectionW, normalW);
  float up = smoothstep(-0.12, 0.42, R.y);
  vec3 sky = mix(vec3(0.20, 0.17, 0.10), mix(vec3(1.12, 1.10, 1.02), vec3(0.72, 0.84, 1.0), smoothstep(0.3, 1.0, R.y)), up);
  float sun = pow(max(dot(R, normalize(vec3(0.42, 0.84, -0.34))), 0.0), mix(6.0, 42.0, g));
  float rim = pow(1.0 - max(dot(normalW, viewDirectionW), 0.0), 4.0) * 0.12;
  vec3 tint = mix(vec3(1.0), vColor.rgb * 1.25, 0.94);
  color.rgb = mix(color.rgb, color.rgb * 0.38 + sky * tint * 0.80, g * 0.72) + tint * sun * g * 0.9 + sky * rim * (0.3 + g);
}
#endif
` };
  }
}

/** Soldier material: vertex colors, a little ambient light and the gloss above. `dead` is dulled for corpses. */
export function troopMaterial(scene: Scene, dead = false): StandardMaterial {
  const m = new StandardMaterial(dead ? 'troop-dead' : 'troop', scene);
  m.diffuseColor = dead ? new Color3(0.62, 0.58, 0.55) : new Color3(1, 1, 1);
  m.specularColor = Color3.Black();
  new GlossPlugin(m);
  return m;
}

/** One figure at one level of detail (0 near, 2 far), facing +z with feet at y = 0, ready for thin instances. */
export function troopMesh(scene: Scene, id: FigureId, lod: number): Mesh {
  const d = data?.[id]?.[lod];
  if (!d) throw new Error(`troop figure ${id} level ${lod} is not loaded`);
  const m = new Mesh(`troop-${id}-${lod}`, scene), vd = new VertexData();
  vd.positions = d.pos; vd.normals = d.nrm; vd.colors = d.col; vd.indices = d.idx;
  vd.applyToMesh(m);
  m.hasVertexAlpha = false; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
  return m;
}
