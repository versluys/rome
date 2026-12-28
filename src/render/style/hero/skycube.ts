// A sky worked out in code as a cube of light, so that metal, paint and water reflect the sky one sees. Nothing is downloaded.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial';
import type { Scene } from '@babylonjs/core/scene';

function toHalf(v: number): number {
  const f = new Float32Array([v]), i = new Uint32Array(f.buffer)[0]!;
  const s = (i >> 16) & 0x8000, e = ((i >> 23) & 0xff) - 112, m = i & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7c00;
  return s | (e << 10) | (m >> 13);
}

/** The cube for a sky: `sky` gives the light, in linear colors, that comes from a direction. `N`: pixels along an edge. */
export async function skyCube(scene: Scene, N: number, sky: (d: Vector3) => readonly [number, number, number]): Promise<RawCubeTexture> {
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
  return tex;
}
