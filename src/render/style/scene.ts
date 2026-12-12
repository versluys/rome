// Terrain colors, sky and lights for a style. Owned by the Art agent.
// Render keeps building the terrain mesh and the lights; it asks this module for the colors.
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import type { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { Scene } from '@babylonjs/core/scene';
import type { Rgb, StyleOption } from './types';

/**
 * Ground vertex color at (x, z) with height y. Same noise as the sandbox terrain, so the field
 * keeps its shape; only the colors come from the style.
 */
export function groundColor(style: StyleOption, x: number, z: number, y: number): Rgb {
  const T = style.terrain;
  const n = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.11 + Math.sin(x * 0.05));
  const dry = Math.max(0, Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.5) - 0.5) * 2;
  return [0, 1, 2].map(i => T.base[i]! + T.variation[i]! * n + T.dry[i]! * dry + T.heightTint[i]! * y) as unknown as Rgb;
}

/** Sky, fog and light settings for the style. Pass the scene's hemispheric and sun lights. */
export function applySceneStyle(style: StyleOption, scene: Scene, hemi: HemisphericLight, sun: DirectionalLight): void {
  const s = style.terrain.sky, L = style.lighting;
  scene.clearColor = new Color4(s[0], s[1], s[2], 1);
  scene.fogColor = new Color3(s[0], s[1], s[2]);
  scene.fogDensity = style.terrain.fogDensity;
  hemi.intensity = L.hemi; hemi.groundColor = new Color3(L.hemiGround[0], L.hemiGround[1], L.hemiGround[2]);
  sun.intensity = L.sun; sun.diffuse = new Color3(L.sunColor[0], L.sunColor[1], L.sunColor[2]);
}

export const color3 = (c: Rgb): Color3 => new Color3(c[0], c[1], c[2]);
