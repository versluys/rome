// The daylight of the naval battle (#379): a clear sky with a few clouds, worked out in code, that lights the ships and lies on the water,
// and a sun that throws the shadows of masts, sails and men on the decks and on the sea.
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Scene } from '@babylonjs/core/scene';
import { skyCube } from '../style/hero/skycube';
import { fbm } from '../style/hero/textures';

/** Toward the sun. It stands to the right, so that hulls and sails show their shape from where the camera begins. */
export const SUN = new Vector3(0.74, 0.66, -0.16).normalize();
type Light = [number, number, number];
const HAZE: Light = [0.56, 0.70, 0.82], BLUE: Light = [0.085, 0.215, 0.52], WATER: Light = [0.05, 0.13, 0.18];
/** The light of the sky from a direction, without its clouds, in linear colors. */
export function sky(d: { readonly x: number; readonly y: number; readonly z: number }): Light {
  const sun = Math.max(0, d.x * SUN.x + d.y * SUN.y + d.z * SUN.z), glow = 0.5 * Math.pow(sun, 6) * 0.3 + 1.6 * Math.pow(sun, 90), k = Math.pow(Math.max(0, d.y), 0.55), under = Math.min(1, Math.max(0, -d.y * 2.2));
  return [0, 1, 2].map(i => { const c = HAZE[i]! + (BLUE[i]! - HAZE[i]!) * k + glow * [1, 0.92, 0.78][i]!; return c + (WATER[i]! - c) * under; }) as Light;
}
const gamma = (x: number): number => Math.pow(Math.max(0, Math.min(1, x)), 1 / 2.2);

export class Day {
  private readonly sun: DirectionalLight; private readonly shadows: ShadowGenerator; private readonly size: number;
  constructor(private readonly scene: Scene, small: boolean) {
    const haze = new Color3(gamma(HAZE[0]), gamma(HAZE[1]), gamma(HAZE[2]));
    scene.clearColor = new Color4(haze.r, haze.g, haze.b, 1); scene.fogMode = Scene.FOGMODE_EXP2; scene.fogColor = haze; scene.fogDensity = 0.00036;
    const ip = scene.imageProcessingConfiguration; ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL; ip.exposure = 1.0; ip.contrast = 1.12;
    this.sun = new DirectionalLight('sun', SUN.scale(-1), scene); this.sun.intensity = 3.3; this.sun.diffuse = new Color3(1, 0.93, 0.80); this.sun.specular = new Color3(1, 0.95, 0.86);
    this.sun.autoUpdateExtends = false; this.sun.autoCalcShadowZBounds = false; this.sun.shadowMinZ = 1; this.sun.shadowMaxZ = 2600;
    this.size = small ? 1024 : 2048; this.shadows = new ShadowGenerator(this.size, this.sun);
    this.shadows.usePercentageCloserFiltering = true; this.shadows.filteringQuality = small ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_MEDIUM; this.shadows.bias = 0.0006; this.shadows.normalBias = 0.02;
    this.dome(small ? 256 : 512);
    void skyCube(scene, 64, sky).then(t => { if (scene.isDisposed) t.dispose(); else scene.environmentTexture = t; }); scene.environmentIntensity = 0.95;
  }
  /** These throw shadows. */
  cast(...m: readonly Mesh[]): void { for (const x of m) this.shadows.addShadowCaster(x, false); }
  /** The part of the sea whose shadows are drawn: round what the camera looks at. */
  aim(x: number, z: number, radius: number): void {
    const half = Math.max(48, Math.min(1000, radius * 0.95)), s = this.sun, texel = 2 * half / this.size;
    // It moves by whole points of the shadow picture, or the edges of the shadows would crawl.
    const at = (v: number): number => Math.round(v / texel) * texel; s.position.set(at(x) + SUN.x * 1300, SUN.y * 1300, at(z) + SUN.z * 1300);
    s.orthoLeft = -half; s.orthoRight = half; s.orthoBottom = -half; s.orthoTop = half; s.forceProjectionMatrixCompute(); this.shadows.normalBias = Math.min(0.5, texel * 0.8);
  }
  private dome(size: number): void {
    const N = size, noise = fbm(N, 6, 6, 91), data = new Uint8Array(N * N * 4), d = new Vector3();
    // Seen from above, the clouds are a flat layer: they crowd together toward the horizon and thin out into the haze.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const up = (y / (N - 1) - 0.5) * Math.PI, a = x / N * Math.PI * 2; d.set(Math.cos(up) * Math.cos(a), Math.sin(up), Math.cos(up) * Math.sin(a));
      const c = sky(d), o = (y * N + x) * 4; let k = 0;
      if (d.y > 0.01) { const r = 0.16 / (d.y + 0.10), u = ((0.5 + d.x * r) % 1 + 1) % 1, v = ((0.5 + d.z * r) % 1 + 1) % 1, n = noise[Math.floor(v * N) * N + Math.floor(u * N)]!; k = Math.max(0, Math.min(1, (n - 0.50) / 0.16)) * Math.min(1, d.y * 9) * 0.85; }
      for (let i = 0; i < 3; i++) data[o + i] = 255 * gamma(c[i]! + ([1.0, 0.99, 0.97][i]! - c[i]!) * k); data[o + 3] = 255;
    }
    const m = CreateSphere('sky', { diameter: 11000, segments: 32, sideOrientation: Mesh.BACKSIDE }, this.scene), p = m.getVerticesData('position')!, uv: number[] = [], t = RawTexture.CreateRGBATexture(data, N, N, this.scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
    const ROW = 69; let was = 0; /* corners in a ring of a sphere of 32 segments */ for (let i = 0; i < p.length; i += 3) { let a = Math.atan2(p[i + 2]!, p[i]!) / (Math.PI * 2); const n = i / 3; if (n % ROW !== 0) a += Math.round(was - a); was = a; uv.push(a, 0.5 + Math.asin(Math.max(-1, Math.min(1, p[i + 1]! / 5500))) / Math.PI); }
    m.setVerticesData('uv', uv); t.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE; t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    const mat = new PBRMaterial('sky', this.scene); mat.unlit = true; mat.albedoTexture = t; mat.fogEnabled = false; mat.backFaceCulling = false; m.material = mat; m.infiniteDistance = true; m.isPickable = false; m.applyFog = false;
  }
}
