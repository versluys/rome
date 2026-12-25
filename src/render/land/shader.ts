// The look of the real ground, its rivers and its sky, in the graphics chip (#229). The ground stays the battle's own
// material 'gm', so mud and blood (soldiers/mire.ts) lie on it as on the open field. Without real ground none of this is
// in the shader.
import type { Scene } from '@babylonjs/core/scene';
import { Constants } from '@babylonjs/core/Engines/constants';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { GRAIN, SLOPE_MAX, STEEP, TONES, type C3, type FieldPictures } from './paint';
import type { Placing } from './shape';
import { SHADE_M, SHADE_PX } from './plants';

const f = (v: number): string => v.toFixed(5), v3 = (c: C3): string => `vec3(${c.map(f).join(',')})`;

/** The pictures of one piece of ground, on the graphics chip. */
export interface LandPictures {
  readonly growth: RawTexture; readonly wet: RawTexture; readonly slope: RawTexture; readonly shut: RawTexture; readonly shade: RawTexture; readonly grain: RawTexture;
  /** From the battle's metres to a place in the field's pictures. */ readonly map: readonly [number, number, number, number]; readonly shift: readonly [number, number];
  /** Half the battle square, and half of what the picture of closed ground covers. */ readonly half: number; readonly shutHalf: number;
  dispose(): void;
}
export interface Shut { /** Points a side. */ readonly n: number; readonly half: number; /** Red: too steep. Green: too deep. */ readonly px: Uint8Array }

export function landPictures(scene: Scene, p: FieldPictures, place: Placing, fieldHalf: number, half: number, shut: Shut, shade: Uint8Array, grain: Uint8Array): LandPictures {
  const tex = (px: Uint8Array, n: number, format: number, wrap: number, mips: boolean): RawTexture => {
    const t = new RawTexture(px, n, n, format, scene, mips, false, mips ? Texture.TRILINEAR_SAMPLINGMODE : Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE);
    t.wrapU = t.wrapV = wrap; if (mips) t.anisotropicFilteringLevel = 4; return t;
  };
  const RGBA = Constants.TEXTUREFORMAT_RGBA, field = (px: Uint8Array): RawTexture => tex(px, p.n, RGBA, Texture.MIRROR_ADDRESSMODE, false), w = 2 * fieldHalf, { k, s, c, x, y } = place;
  const t = { growth: field(p.growth), wet: field(p.wet), slope: field(p.slope), shut: tex(shut.px, shut.n, RGBA, Texture.CLAMP_ADDRESSMODE, false), shade: tex(shade, SHADE_PX, Constants.TEXTUREFORMAT_R, Texture.CLAMP_ADDRESSMODE, true), grain: tex(grain, GRAIN, RGBA, Texture.WRAP_ADDRESSMODE, true) };
  return { ...t, map: [(k * c) / w, (k * s) / w, (k * s) / w, (-k * c) / w], shift: [(x + fieldHalf) / w, (fieldHalf - y) / w], half, shutHalf: shut.half + shut.half / (shut.n - 1), dispose: () => { for (const q of Object.values(t)) q.dispose(); } };
}

const SAMPLERS = ['landGrowth', 'landWet', 'landSlope', 'landShut', 'landShade', 'landGrain'];
/** Shared by the ground and the water. */
const COMMON = `
uniform sampler2D landGrowth; uniform sampler2D landWet; uniform sampler2D landSlope; uniform sampler2D landShut; uniform sampler2D landShade; uniform sampler2D landGrain;
vec2 landUv(vec2 p) { return vec2(dot(landMap.xy, p), dot(landMap.zw, p)) + landShift.xy; }
`;
const UBO = [{ name: 'landMap', size: 4, type: 'vec4' }, { name: 'landShift', size: 4, type: 'vec4' }, { name: 'landMark', size: 4, type: 'vec4' }];
const EMBER = 'vec3(0.93, 0.36, 0.13)';

/** How the land turns away from the sun: 1 on the level, darker on slopes that face away. */
const SHADE = `
float landLit(vec3 n) { return clamp(0.40 + 0.60 * dot(n, vec3(0.4212, 0.8424, -0.3370)) / 0.8424, 0.30, 1.32); }
`;

abstract class LandPluginBase extends MaterialPluginBase {
  protected pics: LandPictures | null = null;
  /** 0 to 1: how strongly ground closed to formations is marked. Seconds, for the water. */
  mark = 0; time = 0;
  set(p: LandPictures | null): void { this.pics = p; this.markAllDefinesAsDirty(); }
  override prepareDefines(d: Record<string, unknown>): void { d.LAND = this.pics !== null; }
  override isReadyForSubMesh(): boolean { return true; }
  override getSamplers(s: string[]): void { s.push(...SAMPLERS); }
  override getUniforms(): { ubo: typeof UBO; fragment: string } { return { ubo: UBO, fragment: 'uniform vec4 landMap; uniform vec4 landShift; uniform vec4 landMark;' }; }
  override hasTexture(t: unknown): boolean { const p = this.pics; return !!p && [p.growth, p.wet, p.slope, p.shut, p.shade, p.grain].includes(t as RawTexture); }
  override bindForSubMesh(u: UniformBuffer): void {
    const p = this.pics; if (!p) return;
    u.updateFloat4('landMap', ...p.map); u.updateFloat4('landShift', p.shift[0], p.shift[1], p.half, p.shutHalf); u.updateFloat4('landMark', this.mark, this.time, 0, 0);
    u.setTexture('landGrowth', p.growth); u.setTexture('landWet', p.wet); u.setTexture('landSlope', p.slope); u.setTexture('landShut', p.shut); u.setTexture('landShade', p.shade); u.setTexture('landGrain', p.grain);
  }
}

/** The ground: what covers it, sun and shade on it, rock where it is steep. Runs before the mud of the battle. */
export class GroundPlugin extends LandPluginBase {
  constructor(m: StandardMaterial) { super(m, 'LandGround', 205, { LAND: false }); this._enable(true); }
  override getClassName(): string { return 'LandGroundPlugin'; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    const T = TONES;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `\n#ifdef LAND\n${COMMON}${SHADE}\n#endif\n`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef LAND
{
  vec2 P = vPositionW.xz, uv = landUv(P);
  float eye = length(vEyePosition.xyz - vPositionW), close = clamp(1.0 - eye / 150.0, 0.0, 1.0);
  vec4 g1 = texture2D(landGrain, P / 211.0), g2 = texture2D(landGrain, P.yx / 47.0 + 0.31), g3 = texture2D(landGrain, P / 13.0), g4 = texture2D(landGrain, P.yx / 3.1);
  // wander the lookup so that the edges between covers look like ground and not like squares
  vec2 lost = (vec2(g2.r, g2.g) - 0.5) * 0.0075 + (vec2(g3.g, g3.r) - 0.5) * 0.0022;
  vec4 gr = texture2D(landGrowth, uv + lost), wt = texture2D(landWet, uv + lost * 0.45), sl = texture2D(landSlope, uv);
  float rag = (g3.g - 0.5) * 0.5 + (g2.b - 0.5) * 0.3;
  gr = smoothstep(0.36, 0.64, gr + rag * vec4(1.0, 0.7, 0.8, 0.7)); float bare = smoothstep(0.36, 0.64, wt.g + rag);
  // slope, turned from the field's compass to the battle's; past the field's edge the land is mirrored
  vec2 fl = 1.0 - 2.0 * mod(floor(uv), 2.0), ge = (sl.rg - 0.5) * ${f(2 * SLOPE_MAX)} * fl, dirE = normalize(landMap.xy), dirN = normalize(-landMap.zw);
  vec2 grad = dirE * ge.x + dirN * ge.y; float slope = length(grad), hollow = (sl.b - 0.5) * 2.0;
  // grass: dry on the ridges, green in the hollows and by the water
  float green = clamp(0.30 + (g1.r - 0.5) * 1.25 + (g2.r - 0.5) * 0.55 + (g3.r - 0.5) * 0.30 + hollow * 1.1 + wt.a * 0.95 - slope * 0.5, 0.0, 1.0);
  vec3 grass = mix(${v3(T.dry)}, ${v3(T.green)}, smoothstep(0.12, 0.78, green)); grass = mix(grass, ${v3(T.lush)}, smoothstep(0.72, 1.0, green) * 0.8);
  grass = mix(grass, ${v3(T.gravelB)} * 0.98, smoothstep(0.70, 0.86, g2.b * 0.6 + g3.b * 0.4) * (1.0 - green) * 0.55);
  vec3 col = grass;
  col = mix(col, mix(${v3(T.scrubA)}, ${v3(T.scrubB)}, clamp(green + (g3.r - 0.5) * 0.9, 0.0, 1.0)), gr.r * 0.9);
  col = mix(col, mix(${v3(T.woodA)}, ${v3(T.woodB)}, clamp(g2.r * 0.8 + (g3.r - 0.5) * 0.9 + 0.1, 0.0, 1.0)), gr.g * 0.88);
  col = mix(col, col * vec3(0.90, 0.94, 0.86), gr.b);
  col = mix(col, mix(${v3(T.marshA)}, ${v3(T.marshB)}, clamp(g3.g * 0.9 + g2.g * 0.9 - 0.4, 0.0, 1.0)) * (0.86 + 0.3 * g4.g), gr.a);
  float pool = gr.a * smoothstep(0.62, 0.80, g3.b * 0.72 + g2.b * 0.18 + g4.g * 0.14); col = mix(col, vec3(0.19, 0.27, 0.27), pool * 0.7);
  float bank = smoothstep(0.10, 0.34, wt.r + rag * 0.16);
  vec3 gravel = mix(${v3(T.gravelA)}, ${v3(T.gravelB)}, clamp(g3.g * 0.8 + g4.g * 0.5 - 0.15, 0.0, 1.0));
  col = mix(col, gravel, max(bare, bank * 0.8));
  // grain, more of it close by
  col *= 0.86 + 0.28 * g3.g + close * ((g4.g - 0.5) * 0.34 + (g4.b - 0.5) * 0.12) + (g2.g - 0.5) * 0.10;
  // where no formation can stand: the sim's word inside the square, the slope outside it
  float side = max(abs(P.x), abs(P.y)), inside = smoothstep(landShift.z + 1.0, landShift.z - 9.0, side);
  vec4 sh = texture2D(landShut, P / (2.0 * landShift.w) + 0.5);
  // past the edge the sim's word fades out raggedly, so that no line shows where the square ends
  float fade = smoothstep(landShift.z + 62.0, landShift.z - 4.0, side + (g2.g - 0.5) * 90.0 * step(landShift.z - 4.0, side) + (g3.g - 0.5) * 24.0 * step(landShift.z - 4.0, side));
  float shut = mix(smoothstep(${f(STEEP - 0.06)}, ${f(STEEP + 0.06)}, slope), sh.r, max(fade, inside));
  float rock = smoothstep(0.40, 0.60, shut + ((g3.b - 0.5) * 0.30 + (g2.g - 0.5) * 0.24) * (1.0 - abs(2.0 * shut - 1.0) * 0.55));
  float loose = smoothstep(${f(STEEP * 0.52)}, ${f(STEEP)}, slope + (g3.g - 0.5) * 0.16) * smoothstep(0.35, 0.62, g3.b * 0.6 + g4.b * 0.25 + g2.b * 0.2) * (1.0 - bank);
  col = mix(col, gravel * 0.96, loose * 0.7);
  vec2 bump = vec2(0.0); float lift = 0.0;
  if (rock > 0.01) {
    // beds of stone that lie nearly level, and gullies that run down the slope: two fixed directions, mixed by which way it falls
    float h = vPositionW.y; vec2 down = grad / max(slope, 0.05); float ew = smoothstep(0.25, 0.75, down.x * down.x);
    float gully = mix(texture2D(landGrain, vec2(P.x + g2.r * 9.0, P.y * 0.42) / 43.0).g, texture2D(landGrain, vec2(P.y + g2.r * 9.0, P.x * 0.42) / 43.0 + 0.4).g, ew);
    gully = mix(0.5, gully, 0.35 + 0.65 * smoothstep(0.35, 0.65, g1.b)) * 0.72 + g3.b * 0.28;
    float bed = texture2D(landGrain, vec2((P.x + P.y) / 160.0, h / 19.0 + g2.r * 0.16)).g, crack = smoothstep(0.60, 0.30, gully);
    vec3 stone = mix(${v3(T.rockA)}, ${v3(T.rockC)}, clamp(g1.g * 1.5 - 0.40 + (bed - 0.5) * 0.7 + (g3.r - 0.5) * 0.35, 0.0, 1.0));
    stone = mix(stone, ${v3(T.rockB)}, clamp(crack * 0.34 + (0.48 - g2.g) * 0.8, 0.0, 0.75));
    stone *= 0.92 + 0.16 * g4.g + (g3.g - 0.5) * 0.10;
    col = mix(col, stone, rock); lift = rock * ((gully - 0.5) * 0.50 + (bed - 0.5) * 0.18);
    float e = 0.035; bump = vec2(texture2D(landGrain, P / 13.0 + vec2(e, 0.0)).g - g3.g, texture2D(landGrain, P / 13.0 + vec2(0.0, e)).g - g3.g) * 0.8 * rock;
  }
  bump += vec2(texture2D(landGrain, P.yx / 3.1 + vec2(0.0, 0.03)).g - g4.g, texture2D(landGrain, P.yx / 3.1 + vec2(0.03, 0.0)).g - g4.g) * close * 0.55;
  float lit = landLit(normalize(vec3(-grad.x * 1.5 - bump.x, 1.0, -grad.y * 1.5 - bump.y)));
  lit += lift;
  lit *= 1.0 - clamp(hollow, 0.0, 1.0) * 0.30 + clamp(-hollow, 0.0, 1.0) * 0.12;
  vec2 su = P / ${f(SHADE_M)} + 0.5; float open = max(abs(su.x - 0.5), abs(su.y - 0.5)) < 0.499 ? texture2D(landShade, su).r : 1.0;
  lit *= mix(1.0, open, 0.92);
  if (wt.r > 0.3) lit *= mix(1.0, 0.72, smoothstep(0.30, 0.50, wt.r)); // wet
  col *= lit * mix(vec3(0.86, 0.94, 1.12), vec3(1.03, 1.0, 0.95), smoothstep(0.45, 1.05, lit));
  if (landMark.x > 0.003) {
    float m = max(sh.r, sh.g) * inside, in1 = smoothstep(0.47, 0.53, m), line = 1.0 - smoothstep(0.0, 0.09, abs(m - 0.5)), hatch = smoothstep(0.30, 0.36, abs(fract((P.x + P.y) / 7.0) - 0.5));
    col = mix(col, ${EMBER}, landMark.x * clamp(in1 * (0.16 + 0.46 * hatch) + line * 0.75, 0.0, 0.85));
  }
  baseColor.rgb = col;
  normalW = vec3(0.0, 1.0, 0.0); // the sun is in the color already
}
#endif
`,
    };
  }
}

/** Rivers and ponds: a sheet just over their bed. Deep water is dark and mirrors the sky, a ford is thin and broken over its stones. */
export class WaterPlugin extends LandPluginBase {
  constructor(m: StandardMaterial) { super(m, 'LandWater', 205, { LAND: false }); this._enable(true); }
  override getClassName(): string { return 'LandWaterPlugin'; }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `\n#ifdef LAND\n${COMMON}\nvec3 landSky = vec3(0.0); float landGlint = 0.0;\n#endif\n`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef LAND
{
  vec2 P = vPositionW.xz, uv = landUv(P); float t = landMark.y;
  vec4 g2 = texture2D(landGrain, P.yx / 47.0 + 0.31), g3 = texture2D(landGrain, P / 13.0);
  vec2 lost = (vec2(g2.r, g2.g) - 0.5) * 0.0075 + (vec2(g3.g, g3.r) - 0.5) * 0.0022;
  vec4 wt = texture2D(landWet, uv + lost * 0.45);
  float w = wt.r + (g3.g - 0.5) * 0.10, ford = smoothstep(0.25, 0.75, wt.b + (g2.g - 0.5) * 0.3);
  float a1 = texture2D(landGrain, P / 9.0 + vec2(t * 0.021, t * 0.013)).g, a2 = texture2D(landGrain, P.yx / 6.1 + vec2(-t * 0.017, t * 0.026)).g, a3 = texture2D(landGrain, P / 31.0 - vec2(t * 0.006, t * 0.004)).r;
  float b1 = texture2D(landGrain, (P + vec2(0.45, 0.0)) / 9.0 + vec2(t * 0.021, t * 0.013)).g, b2 = texture2D(landGrain, (P + vec2(0.0, 0.45)) / 9.0 + vec2(t * 0.021, t * 0.013)).g;
  float eye = length(vEyePosition.xyz - vPositionW), rough = mix(0.20, 0.55, ford) * clamp(1.4 - eye / 260.0, 0.25, 1.0);
  normalW = normalize(vec3((a1 - b1) * 3.2 * rough + (a3 - 0.5) * 0.10, 1.0, (a1 - b2) * 3.2 * rough + (a2 - 0.5) * 0.10));
  float depth = smoothstep(0.46, 0.80, w) * (1.0 - ford * 0.78);
  vec3 col = mix(vec3(0.36, 0.42, 0.34), vec3(0.085, 0.205, 0.235), depth); col *= 0.9 + 0.2 * a3;
  float ripple = smoothstep(0.68, 0.84, a1 * 0.6 + a2 * 0.55 - 0.06) * ford;
  float edge = smoothstep(0.44, 0.50, w) * (1.0 - smoothstep(0.50, 0.60, w)) * smoothstep(0.42, 0.62, a1 * 0.5 + a2 * 0.5 + 0.04);
  float foam = clamp(ripple * 0.6 + edge * 0.45, 0.0, 1.0);
  col = mix(col, vec3(0.86, 0.90, 0.89), foam);
  float fres = 0.04 + 0.70 * pow(1.0 - max(dot(normalW, viewDirectionW), 0.0), 4.0);
  landSky = vec3(0.60, 0.72, 0.84) * fres * (1.0 - foam);
  landGlint = pow(max(dot(reflect(-viewDirectionW, normalW), vec3(0.4212, 0.8424, -0.3370)), 0.0), 220.0) * 0.8;
  if (landMark.x > 0.003) {
    vec4 sh = texture2D(landShut, P / (2.0 * landShift.w) + 0.5); float side = max(abs(P.x), abs(P.y)), m = sh.g * smoothstep(landShift.z + 1.0, landShift.z - 9.0, side), line = 1.0 - smoothstep(0.0, 0.09, abs(m - 0.5)), hatch = smoothstep(0.30, 0.36, abs(fract((P.x + P.y) / 7.0) - 0.5));
    col = mix(col, ${EMBER}, landMark.x * clamp(smoothstep(0.47, 0.53, m) * (0.14 + 0.42 * hatch) + line * 0.75, 0.0, 0.85));
  }
  baseColor.rgb = col; normalW = vec3(0.0, 1.0, 0.0);
  alpha = clamp(smoothstep(0.42, 0.50, w) * mix(0.96, 0.44, ford * (1.0 - foam)) * mix(0.72, 1.0, smoothstep(0.48, 0.66, w)) + fres * 0.3 * smoothstep(0.45, 0.5, w), 0.0, 1.0);
}
#endif
`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef LAND
color.rgb = color.rgb + landSky + vec3(1.0, 0.95, 0.82) * landGlint;
#endif
`,
    };
  }
}

/** Leaves and stone close up: speckled, and ragged where a crown meets the sky. */
export class LeafPlugin extends MaterialPluginBase {
  constructor(m: StandardMaterial, private readonly grain: RawTexture, private readonly stone: boolean) { super(m, stone ? 'LandStone' : 'LandLeaf', 205, { LEAF: true }); this._enable(true); }
  override getClassName(): string { return 'LandLeafPlugin'; }
  override getSamplers(s: string[]): void { s.push('leafGrain'); }
  override hasTexture(t: unknown): boolean { return t === this.grain; }
  override bindForSubMesh(u: UniformBuffer): void { u.setTexture('leafGrain', this.grain); }
  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: '\nuniform sampler2D leafGrain;\n',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
{
  vec3 q = vPositionW; float s = texture2D(leafGrain, vec2(q.x + q.y * 0.63, q.z - q.y * 0.77) / ${this.stone ? '5.0' : '7.5'}).g, m = texture2D(leafGrain, vec2(q.x - q.z, q.y * 1.4) / ${this.stone ? '9.0' : '4.2'}).g;
  ${this.stone ? 'baseColor.rgb *= 0.62 + 0.40 * s + 0.36 * m;' : `float edge = abs(dot(normalize(cross(dFdx(vPositionW), dFdy(vPositionW))), viewDirectionW));
  if (edge < 0.52 * s + 0.40 * m - 0.10) discard;
  baseColor.rgb *= 0.30 + 0.80 * s + 0.62 * m;`}
}
`,
    };
  }
}

/** A sky with a haze at its foot in the color of the fog, and thin cloud. */
export function skyMaterial(scene: Scene, haze: C3, grain: RawTexture): ShaderMaterial {
  const m = new ShaderMaterial('landSky', scene, {
    vertexSource: 'precision highp float; attribute vec3 position; uniform mat4 worldViewProjection; varying vec3 way; void main() { way = position; gl_Position = worldViewProjection * vec4(position, 1.0); }',
    fragmentSource: `precision highp float; varying vec3 way; uniform sampler2D grain; uniform vec3 haze;
void main() {
  vec3 d = normalize(way); float up = max(d.y, 0.0);
  vec3 c = mix(haze, vec3(0.47, 0.64, 0.84), smoothstep(0.03, 0.34, up)); c = mix(c, vec3(0.27, 0.46, 0.73), smoothstep(0.25, 0.95, up));
  float sun = max(dot(d, vec3(0.4212, 0.8424, -0.3370)), 0.0); c += vec3(0.20, 0.17, 0.10) * pow(sun, 6.0);
  vec2 q = d.xz / (up + 0.16); float cl = texture2D(grain, q * 0.105).r * 0.62 + texture2D(grain, q.yx * 0.31 + 0.2).r * 0.28 + texture2D(grain, q * 0.9).g * 0.12;
  c = mix(c, vec3(0.97, 0.965, 0.95), smoothstep(0.50, 0.74, cl) * smoothstep(0.05, 0.22, up) * 0.78);
  gl_FragColor = vec4(c, 1.0);
}`,
  }, { attributes: ['position'], uniforms: ['worldViewProjection', 'haze'], samplers: ['grain'] });
  m.setArray3('haze', [...haze]); m.setTexture('grain', grain); m.backFaceCulling = false; m.disableDepthWrite = true;
  return m;
}
