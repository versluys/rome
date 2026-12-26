// Puts a smith's work (smith.ts, #359) on a figure of the baked troops. The pieces join the figure's own mesh, and
// every man has one number that says what he was given: so a crowd in which some units are armed and some are not is still
// drawn in one call for each level of detail, and only the types that have such a unit carry the pieces at all.
//
// The spare fourth number of each point's bones says what the point is (MARK). The vertex shader folds away the pieces a
// man was not given, and the fragment shader makes the steel he already had brighter.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Kit } from '../../shared/battle';
import { B, rigOf } from '../style/troops/rig';
import { troopMesh } from '../style/troops/load';
import type { FigureId } from '../style/troops/roster';
import { smithWork, type Extra } from './smith';

/** What a point is: nothing new, a blade he had, metal he wore, then the pieces: of arms, a new blade among them, and of armor. */
export const MARK = { none: 0, blade: 1, worn: 2, arms: 10, point: 11, armor: 20 } as const;
/** What a man was given, in one number for the shader. */
export const kitCode = (k: Kit | undefined): number => (k?.arms ? 1 : 0) + (k?.armor ? 2 : 0);

const made = new Map<string, Extra>();
export function work(id: FigureId, lod: number): Extra { const k = `${id}-${lod}`; let e = made.get(k); if (!e) { e = smithWork(id, lod); made.set(k, e); } return e; }

/**
 * Which of a figure's own points are metal a smith would work on, told by their shine, color and bone: a blade is grey
 * and polished and hangs on the weapon, worn metal shines anywhere on the body.
 */
export function marks(id: FigureId, col: ArrayLike<number>, bone: ArrayLike<number>): Uint8Array {
  const cloak = rigOf(id).cloak, out = new Uint8Array(col.length / 4);
  for (let i = 0; i < out.length; i++) {
    const [r, g, b, a] = [0, 1, 2, 3].map(k => col[i * 4 + k]!) as [number, number, number, number], q = bone[i * 4]!, hi = Math.max(r, g, b), grey = hi - Math.min(r, g, b) < 0.14;
    if (hi < 0.14) continue;
    if (q === B.prop1 || (q === B.prop2 && !cloak) || q === B.handL) { if (grey && a > 0.32) out[i] = MARK.blade; }
    else if (a > 0.16 && q < B.hBody && !(q === B.prop2 && cloak)) out[i] = MARK.worn;
  }
  return out;
}

/** The figure at one level of detail with everything a smith can add. */
export function smithedMesh(scene: Scene, id: FigureId, lod: number): Mesh {
  const base = troopMesh(scene, id, lod), read = (k: string): ArrayLike<number> => base.getVerticesData(k)!, pos = read('position'), nrm = read('normal'), col = read('color'), bone = read('bone'), wgt = read('wgt'), e = work(id, lod), n = pos.length / 3, m = e.piece.length;
  const join = (a: ArrayLike<number>, b: ArrayLike<number>): Float32Array => { const f = new Float32Array(a.length + b.length); f.set(a); f.set(b, a.length); return f; }, own = marks(id, col, bone);
  const b4 = new Float32Array((n + m) * 4), w4 = new Float32Array((n + m) * 4);
  b4.set(bone); w4.set(wgt);
  for (let i = 0; i < n; i++) b4[i * 4 + 3] = own[i]!;
  for (let i = 0; i < m; i++) {
    for (let k = 0; k < 3; k++) { b4[(n + i) * 4 + k] = e.bone[i * 3 + k]!; w4[(n + i) * 4 + k] = e.wgt[i * 3 + k]!; }
    b4[(n + i) * 4 + 3] = e.piece[i] ? MARK.armor : e.bone[i * 3] === B.prop1 && Math.min(e.col[i * 4]!, e.col[i * 4 + 2]!) > 0.6 ? MARK.point : MARK.arms;
  }
  const out = new Mesh(`troop-${id}-${lod}`, scene), vd = new VertexData();
  vd.positions = join(pos, e.pos); vd.normals = join(nrm, e.nrm); vd.colors = join(col, e.col);
  vd.indices = Uint32Array.from([...base.getIndices()!, ...e.idx.map(i => i + n)]);
  vd.applyToMesh(out);
  out.setVerticesData('bone', b4, false, 4); out.setVerticesData('wgt', w4, false, 4);
  out.hasVertexAlpha = false; out.isPickable = false; out.alwaysSelectAsActiveMesh = true;
  base.dispose();
  return out;
}

/** Runs between Art's two plugins (style/troops/load.ts): after the bones have moved the point, before mud and blood lie on it. */
class SmithPlugin extends MaterialPluginBase {
  constructor(m: StandardMaterial) { super(m, 'TroopSmith', 205, { TROOPSMITH: false }); this._enable(true); }
  override getClassName(): string { return 'SmithPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.TROOPSMITH = true; }
  override getAttributes(a: string[]): void { a.push('kit'); }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: `
attribute float kit;
varying vec2 vSmith;
`,
      CUSTOM_VERTEX_UPDATE_POSITION: `
{
  float has = floor(kit + 0.5), armed = mod(has, 2.0), clad = step(1.5, has), what = bone.w;
  vSmith = vec2(armed * (step(0.5, what) * step(what, 1.5) + step(10.5, what) * step(what, 11.5)), clad * step(1.5, what) * step(what, 2.5));
  if (what > 9.5 && (what > 15.0 ? clad : armed) < 0.5) positionUpdated = vec3(0.0); // not his: all its corners in one point
}
`,
    };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
varying vec2 vSmith;
`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
if (vSmith.x > 0.5) {
  // folded steel: bright, with the grain of the hammer in it where one can see it
  float px = length(fwidth(vRest)), gr = abs(fract(dNoise(vRest * vec3(46.0, 17.0, 46.0)) * 5.0) - 0.5) * 2.0, near = 1.0 - smoothstep(0.0012, 0.0045, px);
  float lit = clamp(max(baseColor.r, max(baseColor.g, baseColor.b)) * 1.25, 0.55, 1.0);
  baseColor.rgb = vec3(0.80, 0.86, 0.96) * lit * mix(1.0, 0.62 + 0.42 * gr, near * 0.75);
  troopGloss = 1.0 / clamp(vColor.a, 0.25, 1.0);
}
if (vSmith.y > 0.5) { // what he wore already, polished
  baseColor.rgb = min(baseColor.rgb * 1.22 + 0.02, vec3(1.0));
  troopGloss = min(2.0, 0.95 / clamp(vColor.a, 0.25, 1.0));
}
`,
    };
  }
}
/** Lets this figure's material show a smith's work. */
export function smithed(m: StandardMaterial): void { new SmithPlugin(m); }
