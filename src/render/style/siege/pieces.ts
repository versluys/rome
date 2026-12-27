// One mesh of many pieces, each moved by itself (#373). Owned by the Art agent.
// A small table on the graphics chip holds four rows for a piece: where it is and how it is turned (three), and how burnt, how battered and
// how hot it is (one). To move the ram's trunk or to break the gate is to change a few numbers in it. So the ram is one draw call, and so
// is the gate with everything on it.
import type { Scene } from '@babylonjs/core/scene';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { LAYERS, SIZE, siegePaint } from './paint';
import type { Solid, V } from './solid';

/** Pieces to a row of the table. */
const ROW = 64;

class PiecePlugin extends MaterialPluginBase {
  constructor(m: StandardMaterial, private readonly table: RawTexture, private readonly paint: RawTexture2DArray) { super(m, 'SiegePieces', 190, { SIEGEPIECES: false }); this._enable(true); }
  override getClassName(): string { return 'PiecePlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.SIEGEPIECES = true; }
  override getAttributes(a: string[]): void { a.push('at'); }
  override getSamplers(s: string[]): void { s.push('pieceTable', 'siegePaint'); }
  override bindForSubMesh(u: UniformBuffer): void { u.setTexture('pieceTable', this.table); u.setTexture('siegePaint', this.paint); }
  override hasTexture(t: unknown): boolean { return t === this.table || t === this.paint; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: `
attribute vec4 at;
uniform highp sampler2D pieceTable;
varying vec3 vAt; varying vec4 vHurt; varying vec3 vRest;
`,
      CUSTOM_VERTEX_UPDATE_POSITION: `
int pc = int(at.w + 0.5); ivec2 pt = ivec2((pc % ${ROW}) * 4, pc / ${ROW});
vec4 pr0 = texelFetch(pieceTable, pt, 0), pr1 = texelFetch(pieceTable, pt + ivec2(1, 0), 0), pr2 = texelFetch(pieceTable, pt + ivec2(2, 0), 0);
vAt = at.xyz; vHurt = texelFetch(pieceTable, pt + ivec2(3, 0), 0); vRest = position + vec3(at.w * 0.37, 0.0, at.w * 0.71);
positionUpdated = vec3(dot(pr0, vec4(position, 1.0)), dot(pr1, vec4(position, 1.0)), dot(pr2, vec4(position, 1.0)));
`,
      CUSTOM_VERTEX_UPDATE_NORMAL: `
#ifdef NORMAL
normalUpdated = vec3(dot(pr0.xyz, normal), dot(pr1.xyz, normal), dot(pr2.xyz, normal)) + normal * 1e-5;
#endif
`,
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
uniform highp sampler2DArray siegePaint;
varying vec3 vAt; varying vec4 vHurt; varying vec3 vRest;
float sGloss = 1.0, sHeat = 0.0;
`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
{
  float lay = floor(vAt.z + 0.5); vec2 dx = dFdx(vAt.xy), dy = dFdy(vAt.xy);
  vec4 pt = texture(siegePaint, vec3(vAt.xy, lay)); baseColor.rgb *= pt.rgb * 2.0 * vHurt.w;
  // the light catches the relief
  float hx = textureGrad(siegePaint, vec3(vAt.xy + dx, lay), dx, dy).a - pt.a, hy = textureGrad(siegePaint, vec3(vAt.xy + dy, lay), dx, dy).a - pt.a;
  vec3 px = dFdx(vPositionW), py = dFdy(vPositionW), r1 = cross(py, normalW), r2 = cross(normalW, px); float det = dot(px, r1);
  normalW = normalize(abs(det) * normalW - 0.022 * sign(det) * (hx * r1 + hy * r2));
  if (vHurt.x + vHurt.y > 0.004) {
    float n = texture(siegePaint, vec3(vRest.xz * 0.31 + vRest.y * vec2(0.23, 0.37), 7.0)).a, fine = pt.a;
    // battered: the grey skin is split off, pale wood shows, and cracks run along the grain
    if (lay < 1.5 && vHurt.y > 0.0) {
      float run = texture(siegePaint, vec3(vAt.x * 0.4 + 0.37, vAt.y * 1.3 + 0.21, 0.0)).a * 0.7 + n * 0.5, open = smoothstep(0.86 - vHurt.y * 0.62, 0.98 - vHurt.y * 0.62, run);
      baseColor.rgb = mix(baseColor.rgb, vec3(0.80, 0.61, 0.36) * (0.62 + 0.6 * fine), open * 0.85);
      baseColor.rgb *= 1.0 - 0.75 * smoothstep(0.93 - vHurt.y * 0.35, 0.98 - vHurt.y * 0.35, run) * step(fine, 0.62);
    }
    // burnt: black from the top down, cracked like the back of a lizard, with fire still in the cracks
    float c = vHurt.x, k = smoothstep(0.0, 0.5, c * 2.0 - (n * 1.1 + fine * 0.25)) * step(0.004, vHurt.x), metal = lay == 4.0 ? 0.45 : 1.0;
    k = max(k, smoothstep(0.0, 1.0, vHurt.x) * 0.35) * mix(1.0, metal, 0.75);
    float scale = smoothstep(0.35, 0.7, fine);
    baseColor.rgb = mix(baseColor.rgb, vec3(0.055, 0.050, 0.048) + vec3(0.10, 0.10, 0.105) * scale * n, k); sGloss *= 1.0 - 0.8 * k;
    sHeat = vHurt.z * k * step(0.9, metal) * (1.0 - smoothstep(0.28, 0.52, fine)) * smoothstep(0.38, 0.62, n);
  }
}
`,
      // the shine of the soldiers' metal (troops/load.ts), so that both stand in the same light
      CUSTOM_FRAGMENT_BEFORE_FOG: `
{
  float g = clamp(vColor.a, 0.0, 1.0) * sGloss;
  if (g > 0.01) {
    vec3 R = reflect(-viewDirectionW, normalW); float up = smoothstep(-0.12, 0.42, R.y);
    vec3 sky = mix(vec3(0.20, 0.17, 0.10), mix(vec3(1.12, 1.10, 1.02), vec3(0.72, 0.84, 1.0), smoothstep(0.3, 1.0, R.y)), up);
    float sun = pow(max(dot(R, normalize(vec3(0.42, 0.84, -0.34))), 0.0), mix(6.0, 42.0, g)); vec3 tint = mix(vec3(1.0), baseColor.rgb * 1.25, 0.94);
    color.rgb = mix(color.rgb, color.rgb * 0.38 + sky * tint * 0.80, g * 0.72) + tint * sun * g * 0.9;
  }
  color.rgb += vec3(1.0, 0.34, 0.06) * sHeat * 1.5;
}
`,
    };
  }
}

/** The materials, once for a scene. */
const paints = new WeakMap<Scene, RawTexture2DArray>();
function paintOf(scene: Scene): RawTexture2DArray {
  let t = paints.get(scene);
  if (!t) { t = new RawTexture2DArray(siegePaint(), SIZE, SIZE, LAYERS, Constants.TEXTUREFORMAT_RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = 4; t.name = 'siege-paint'; paints.set(scene, t); }
  return t;
}

export class Pieces {
  readonly mesh: Mesh; private readonly data: Float32Array; private readonly table: RawTexture; private readonly mat: StandardMaterial; private changed = true;
  /** `lo`, `hi`: the room its pieces ever take, so that it is not drawn when he looks away. */
  constructor(scene: Scene, name: string, s: Solid, count: number, lo: V, hi: V) {
    const rows = Math.ceil(count / ROW), vd = new VertexData(), m = new Mesh(name, scene); this.data = new Float32Array(rows * ROW * 16);
    for (let i = 0; i < count; i++) { this.set(i, 0, 0, 0, STILL); this.hurt(i, 0, 0, 0, 1); }
    vd.positions = s.pos; vd.normals = s.nrm; vd.colors = s.col; vd.indices = s.idx; vd.applyToMesh(m); m.setVerticesData('at', Float32Array.from(s.at), false, 4);
    this.table = new RawTexture(this.data, ROW * 4, rows, Constants.TEXTUREFORMAT_RGBA, scene, false, false, Texture.NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
    this.mat = new StandardMaterial(`${name}-mat`, scene); this.mat.specularColor = Color3.Black(); new PiecePlugin(this.mat, this.table, paintOf(scene));
    m.material = this.mat; m.isPickable = false; m.hasVertexAlpha = false; m.setBoundingInfo(new BoundingInfo(new Vector3(...lo), new Vector3(...hi))); this.mesh = m;
  }
  /** Its middle, how it is turned, and its size: 0 is not there. */
  set(i: number, x: number, y: number, z: number, q: readonly [number, number, number, number], size = 1): void {
    const d = this.data, o = i * 16, [a, b, c, w] = q, s = size, xx = 2 * a * a, yy = 2 * b * b, zz = 2 * c * c, xy = 2 * a * b, xz = 2 * a * c, yz = 2 * b * c, wx = 2 * w * a, wy = 2 * w * b, wz = 2 * w * c;
    d[o] = (1 - yy - zz) * s; d[o + 1] = (xy - wz) * s; d[o + 2] = (xz + wy) * s; d[o + 3] = x;
    d[o + 4] = (xy + wz) * s; d[o + 5] = (1 - xx - zz) * s; d[o + 6] = (yz - wx) * s; d[o + 7] = y;
    d[o + 8] = (xz - wy) * s; d[o + 9] = (yz + wx) * s; d[o + 10] = (1 - xx - yy) * s; d[o + 11] = z; this.changed = true;
  }
  /** How burnt it is, how battered, how much fire is in the cracks (0 to 1 each), and how bright it is. */
  hurt(i: number, char: number, scar: number, hot = 0, bright = 1): void { const o = i * 16 + 12, d = this.data; d[o] = char; d[o + 1] = scar; d[o + 2] = hot; d[o + 3] = bright; this.changed = true; }
  /** Send what changed. */
  send(): void { if (this.changed) { this.table.update(this.data); this.changed = false; } }
  dispose(): void { this.mesh.dispose(); this.mat.dispose(); this.table.dispose(); }
}
const STILL = [0, 0, 0, 1] as const;

/** The soft shadow that something heavy stands in: `wide` and `long` are half its sides. */
export function softShadow(scene: Scene, wide: number, long: number, dark = 0.5): Mesh {
  const m = new Mesh('siege-shadow', scene), vd = new VertexData(), pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [], xs = [-1.35, -1.15, -1, -0.8, 0, 0.8, 1, 1.15, 1.35], n = xs.length;
  const fade = (k: number, w: number): number => { const over = (Math.abs(k) - 0.75) * w; return over <= 0 ? 1 : Math.max(0, 1 - over / (0.56 * Math.min(wide, long))) ** 1.6; };
  for (const j of xs) for (const i of xs) { pos.push(i * wide, 0, j * long); nrm.push(0, 1, 0); col.push(0.05, 0.045, 0.03, dark * fade(i, wide) * fade(j, long)); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const o = j * n + i; idx.push(o, o + 1, o + n + 1, o, o + n + 1, o + n); }
  vd.positions = pos; vd.normals = nrm; vd.colors = col; vd.indices = idx; vd.applyToMesh(m); m.hasVertexAlpha = true;
  const mat = new StandardMaterial('siege-shadow', scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.specularColor = Color3.Black(); mat.zOffset = -14; mat.zOffsetUnits = -40; mat.backFaceCulling = false; m.material = mat; m.isPickable = false; return m;
}
