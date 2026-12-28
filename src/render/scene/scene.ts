// Engine, scene, sky, fog and lights. Babylon is imported by module path so the bundle carries
// only the parts the battle uses.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { $ } from '../dom';

/** Create the WebGL engine on the canvas, or show a message and throw if the device has no WebGL. */
export function createEngine(canvas: HTMLCanvasElement): Engine {
  let engine: Engine;
  try { engine = new Engine(canvas, true, { stencil: false, antialias: true, preserveDrawingBuffer: true, loseContextOnDispose: true }, true); }
  // Only the page of a land battle has a place for the message. Everywhere else the error itself says it.
  catch (e) { const said = 'WebGL is not available on this device.', at = document.getElementById('ldMsg'); if (at) at.textContent = said; throw new Error(said, { cause: e }); }
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.75));
  return engine;
}

/** `wide`: how much wider the field is than the ordinary one. The haze thins with it, or the far wing would be lost in it. */
export function createScene(engine: Engine, wide = 1): Scene {
  const scene = new Scene(engine);
  const SKY = new Color3(0.67, 0.77, 0.87);
  scene.clearColor = new Color4(SKY.r, SKY.g, SKY.b, 1);
  scene.fogMode = Scene.FOGMODE_EXP2; scene.fogDensity = 0.0017 / (wide * wide); scene.fogColor = SKY;
  scene.skipPointerMovePicking = true;
  return scene;
}

export function createLights(scene: Scene): { hemi: HemisphericLight; sun: DirectionalLight } {
  const hemi = new HemisphericLight('h', new Vector3(0.25, 1, 0.1), scene);
  hemi.intensity = 0.72; hemi.groundColor = new Color3(0.38, 0.35, 0.3);
  const sun = new DirectionalLight('s', new Vector3(-0.5, -1, 0.4), scene); sun.intensity = 0.8;
  return { hemi, sun };
}
