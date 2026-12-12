// Lighting and set for the hero preview (issue #73). Owned by the Art agent.
// A late-afternoon sky is computed in code as an HDR cube map, prefiltered for image-based lighting,
// so every metal and cloth reflects the same sky the viewer sees. A low warm sun casts soft shadows;
// a cool light from behind rims the silhouette. Nothing is downloaded.
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
// The non-pure module paths below also register the scene components each feature needs
// (shadow generator, render pipeline manager, prepass and geometry buffer for SSAO).
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Scene } from '@babylonjs/core/scene';
import { groundTex } from './textures';

export const SUN_DIR = new Vector3(-0.55, -0.62, -0.56).normalize();
const toSun = SUN_DIR.scale(-1);

const smoothEdge = (x: number) => Math.max(0, Math.min(1, x / 0.06 + 0.5));

/** Sky radiance (linear RGB) in direction d. */
function sky(d: Vector3, visible = false): [number, number, number] {
  const y = d.y, sd = Math.max(0, Vector3.Dot(d, toSun));
  const up = Math.max(0, y), k = Math.pow(up, 0.45);
  let r = 1.0 + (0.12 - 1.0) * k, g = 0.72 + (0.24 - 0.72) * k, b = 0.46 + (0.58 - 0.46) * k;     // golden haze to deep blue dome
  const glow = Math.pow(sd, 8) * 1.4 + Math.pow(sd, 64) * 6;                      // sun glow
  r += glow; g += glow * 0.8; b += glow * 0.55;
  // studio softboxes hidden in the sky: they give metal crisp highlights and readable shapes
  const box = (dir: Vector3, w: number, h: number, power: number, col: [number, number, number]) => {
    if (visible) return;
    const f = dir.normalize(), dt = Vector3.Dot(d, f);
    if (dt <= 0) return;
    const right = Vector3.Cross(Vector3.Up(), f).normalize(), upv = Vector3.Cross(f, right);
    const px = Vector3.Dot(d, right) / dt, py = Vector3.Dot(d, upv) / dt;
    const k = smoothEdge(w - Math.abs(px)) * smoothEdge(h - Math.abs(py));
    r += k * power * col[0]; g += k * power * col[1]; b += k * power * col[2];
  };
  box(new Vector3(0.7, 0.75, 0.9), 0.55, 0.38, 5, [1, 0.9, 0.75]);      // key, front right above
  box(new Vector3(-0.85, 0.35, -0.6), 0.18, 0.7, 4, [0.7, 0.8, 1]);     // rim strip, behind left
  box(new Vector3(0.1, 1, -0.2), 0.5, 0.5, 2.2, [1, 0.97, 0.92]);        // top light
  box(new Vector3(-0.9, 0.2, 0.7), 0.35, 0.25, 1.4, [1, 0.85, 0.7]);    // fill, front left
  // distant ridges in the haze: far blue hills, nearer darker ones
  const az = Math.atan2(d.z, d.x);
  const h1 = 0.05 + 0.025 * Math.sin(3 * az + 1) + 0.014 * Math.sin(7 * az + 2) + 0.006 * Math.sin(19 * az);
  const h2 = 0.022 + 0.012 * Math.sin(5 * az + 4) + 0.007 * Math.sin(11 * az + 1) + 0.003 * Math.sin(29 * az + 2);
  if (y > -0.01 && y < h1) { const t = 0.35; r = r * (1 - t) + 0.42 * t; g = g * (1 - t) + 0.4 * t; b = b * (1 - t) + 0.42 * t; }
  if (y > -0.01 && y < h2) { const t = 0.5; r = r * (1 - t) + 0.24 * t; g = g * (1 - t) + 0.22 * t; b = b * (1 - t) + 0.2 * t; }
  if (y < 0) { const k = Math.min(1, -y * 8); r = r * (1 - k) + 0.09 * k; g = g * (1 - k) + 0.08 * k; b = b * (1 - k) + 0.05 * k; } // ground
  return [r, g, b];
}
export const HORIZON = (() => { const c = sky(new Vector3(0.3, 0.02, 0.95).normalize()); return new Color3(c[0], c[1], c[2]); })();

function toHalf(v: number): number {
  const f = new Float32Array([v]), i = new Uint32Array(f.buffer)[0]!;
  const s = (i >> 16) & 0x8000, e = ((i >> 23) & 0xff) - 112, m = i & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7c00;
  return s | (e << 10) | (m >> 13);
}

/** Build the sky cube, prefilter it, and set it as the scene environment and a blurred backdrop. */
export async function setupEnvironment(scene: Scene): Promise<void> {
  const N = 128;
  // Face orientation matches Babylon's own cube readers (CubeMapToSphericalPolynomialTools).
  const faces: [string, number[], number[], number[]][] = [
    ['right', [1, 0, 0], [0, 0, -1], [0, -1, 0]], ['left', [-1, 0, 0], [0, 0, 1], [0, -1, 0]],
    ['up', [0, 1, 0], [1, 0, 0], [0, 0, 1]], ['down', [0, -1, 0], [1, 0, 0], [0, 0, -1]],
    ['front', [0, 0, 1], [1, 0, 0], [0, -1, 0]], ['back', [0, 0, -1], [-1, 0, 0], [0, -1, 0]],
  ];
  const f32: Float32Array[] = [], f16: Uint16Array[] = [];
  for (const [, n, xa, ya] of faces) {
    const a = new Float32Array(N * N * 4), h = new Uint16Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1;
      const d = new Vector3(n[0]! + u * xa[0]! + v * ya[0]!, n[1]! + u * xa[1]! + v * ya[1]!, n[2]! + u * xa[2]! + v * ya[2]!).normalize();
      const c = sky(d), k = (j * N + i) * 4;
      a[k] = c[0]; a[k + 1] = c[1]; a[k + 2] = c[2]; a[k + 3] = 1;
      h[k] = toHalf(c[0]); h[k + 1] = toHalf(c[1]); h[k + 2] = toHalf(c[2]); h[k + 3] = toHalf(1);
    }
    f32.push(a); f16.push(h);
  }
  const tex = new RawCubeTexture(scene, f16, N, Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_HALF_FLOAT, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  tex.gammaSpace = false;
  tex.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
    size: N, right: f32[0]!, left: f32[1]!, up: f32[2]!, down: f32[3]!, front: f32[4]!, back: f32[5]!,
    format: Constants.TEXTUREFORMAT_RGBA, type: Constants.TEXTURETYPE_FLOAT, gammaSpace: false,
  });
  try { await new HDRFiltering(scene.getEngine(), { quality: Constants.TEXTURE_FILTERING_QUALITY_HIGH }).prefilter(tex); } catch { /* WebGL1: unfiltered reflections */ }
  scene.environmentTexture = tex;
  scene.environmentIntensity = 0.6;
  // the visible sky: a dome colored per vertex from the same sky function, unlit, so it stays crisp
  const dome = CreateSphere('sky', { diameter: 400, segments: 96, sideOrientation: Mesh.BACKSIDE }, scene);
  const dp = dome.getVerticesData(VertexBuffer.PositionKind)!, dc: number[] = [];
  for (let i = 0; i < dp.length; i += 3) { const c = sky(new Vector3(dp[i]!, dp[i + 1]!, dp[i + 2]!).normalize(), true); dc.push(c[0] * 0.92, c[1] * 0.8, c[2] * 0.72, 1); }
  dome.setVerticesData(VertexBuffer.ColorKind, dc);
  const dm = new PBRMaterial('sky', scene); dm.unlit = true; dm.albedoColor = Color3.White(); dm.fogEnabled = false; dm.backFaceCulling = false;
  dome.material = dm; dome.infiniteDistance = true; dome.isPickable = false; dome.applyFog = false;
}

export interface Stage { sun: DirectionalLight; shadows: ShadowGenerator; ground: Mesh }

export function setupLights(scene: Scene, high: boolean): Stage {
  scene.clearColor = new Color4(HORIZON.r, HORIZON.g, HORIZON.b, 1);
  scene.fogMode = 2; // exp2
  scene.fogDensity = 0.014; scene.fogColor = HORIZON;
  const sun = new DirectionalLight('sun', SUN_DIR, scene);
  sun.position = SUN_DIR.scale(-12);
  sun.intensity = 4.2; sun.diffuse = new Color3(1, 0.88, 0.72); sun.specular = sun.diffuse;
  sun.shadowMinZ = 1; sun.shadowMaxZ = 30;
  const rim = new DirectionalLight('rim', new Vector3(0.45, -0.25, 0.85).normalize(), scene);
  rim.intensity = 1.6; rim.diffuse = new Color3(0.62, 0.74, 1); rim.specular = rim.diffuse;
  const shadows = new ShadowGenerator(high ? 4096 : 2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = high ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_MEDIUM;
  shadows.bias = 0.0008; shadows.normalBias = 0.012;
  shadows.transparencyShadow = false;
  // ground: trodden earth and grass, fading into the haze
  const ground = CreateGround('ground', { width: 120, height: 120, subdivisions: 2 }, scene);
  const gt = groundTex(high ? 1024 : 512, 77), gm = new PBRMaterial('ground', scene);
  const mk = (t: { size: number; data: Uint8Array }, srgb: boolean) => {
    const r = RawTexture.CreateRGBATexture(t.data, t.size, t.size, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    r.gammaSpace = srgb; r.uScale = r.vScale = 70; r.anisotropicFilteringLevel = 8; return r;
  };
  gm.albedoTexture = mk(gt.albedo, true); gm.bumpTexture = mk(gt.normal, false); gm.metallicTexture = mk(gt.orm, false);
  gm.useAmbientOcclusionFromMetallicTextureRed = gm.useRoughnessFromMetallicTextureGreen = gm.useMetallnessFromMetallicTextureBlue = true;
  gm.useRoughnessFromMetallicTextureAlpha = false;
  gm.metallic = 1; gm.roughness = 1;
  ground.material = gm; ground.receiveShadows = true; ground.isPickable = false;
  // soft contact darkening under the feet (a cheap baked ambient occlusion disc)
  const disc = CreateDisc('contact', { radius: 1.1, tessellation: 48 }, scene);
  disc.rotation.x = Math.PI / 2; disc.position.y = 0.002;
  const cols: number[] = [], pos = disc.getVerticesData(VertexBuffer.PositionKind)!;
  for (let i = 0; i < pos.length; i += 3) { const r = Math.hypot(pos[i]!, pos[i + 1]!) / 1.1; cols.push(0, 0, 0, 0.55 * Math.pow(Math.max(0, 1 - r), 2)); }
  disc.setVerticesData(VertexBuffer.ColorKind, cols, false, 4);
  const dm = new PBRMaterial('contact', scene); dm.albedoColor = Color3.Black(); dm.unlit = true; dm.alpha = 0.999; dm.useAlphaFromAlbedoTexture = false;
  disc.hasVertexAlpha = true; disc.material = dm; disc.isPickable = false;
  return { sun, shadows, ground };
}

export function addCaster(st: Stage, m: AbstractMesh): void {
  st.shadows.addShadowCaster(m, false);
  m.receiveShadows = true;
}

export function setupPost(scene: Scene, cam: Camera, high: boolean): DefaultRenderingPipeline {
  if (high) {
    const ao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.75, blurRatio: 1 }, [cam], false, Constants.TEXTURETYPE_HALF_FLOAT);
    ao.radius = 0.12; ao.totalStrength = 1.1; ao.base = 0.15; ao.samples = 16; ao.maxZ = 40; ao.minZAspect = 0.4; ao.expensiveBlur = true;
  }
  const p = new DefaultRenderingPipeline('post', true, scene, [cam]);
  p.samples = 4;
  p.imageProcessingEnabled = true;
  const ip = p.imageProcessing;
  ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.15; ip.contrast = 1.12;
  ip.vignetteEnabled = true; ip.vignetteWeight = 1.6; ip.vignetteColor = new Color4(0.05, 0.03, 0.02, 0); ip.vignetteCameraFov = 0.6;
  p.bloomEnabled = true; p.bloomThreshold = 0.9; p.bloomWeight = 0.18; p.bloomKernel = 48; p.bloomScale = 0.5;
  p.sharpenEnabled = true; p.sharpen.edgeAmount = 0.22;
  p.fxaaEnabled = !high;
  return p;
}
