import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { Scene } from "@babylonjs/core/scene";

export interface BattleScene {
  scene: Scene;
  camera: ArcRotateCamera;
}

export function createBattleScene(engine: Engine, canvas: HTMLCanvasElement): BattleScene {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.62, 0.72, 0.8, 1);
  scene.ambientColor = new Color3(0.3, 0.3, 0.3);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = new Color3(0.62, 0.72, 0.8);
  scene.fogStart = 220;
  scene.fogEnd = 650;
  scene.skipPointerMovePicking = true;

  // Camera starts behind the southern army looking north across the field.
  const camera = new ArcRotateCamera("cam", -Math.PI / 2, 1.05, 110, new Vector3(0, 0, -45), scene);
  camera.lowerRadiusLimit = 6;
  camera.upperRadiusLimit = 450;
  camera.lowerBetaLimit = 0.15;
  camera.upperBetaLimit = 1.48;
  camera.minZ = 0.5;
  camera.maxZ = 1200;
  camera.wheelDeltaPercentage = 0.01;
  camera.pinchDeltaPercentage = 0.004;
  camera.panningSensibility = 40;
  camera.mapPanning = true; // two-finger pan slides across the ground instead of up into the sky
  camera.attachControl(canvas, true);

  const sky = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
  sky.intensity = 0.65;
  sky.groundColor = new Color3(0.35, 0.32, 0.25);
  const sun = new DirectionalLight("sun", new Vector3(-0.4, -1, 0.35), scene);
  sun.intensity = 0.85;

  const ground = CreateGround("ground", { width: 1400, height: 1400, subdivisions: 1 }, scene);
  const groundMat = new StandardMaterial("groundMat", scene);
  groundMat.diffuseTexture = grassTexture(scene);
  groundMat.specularColor = Color3.Black();
  ground.material = groundMat;
  ground.isPickable = false;
  ground.freezeWorldMatrix();

  return { scene, camera };
}

/** Procedural mottled grass so the plain reads as ground, not a flat green sheet. */
function grassTexture(scene: Scene): DynamicTexture {
  const size = 512;
  const tex = new DynamicTexture("grass", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = "#5d6b3a";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const shade = 70 + Math.random() * 50;
    ctx.fillStyle = `rgba(${shade + 10}, ${shade + 30}, ${shade - 20}, ${0.08 + Math.random() * 0.12})`;
    const r = 2 + Math.random() * 10;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.update();
  tex.uScale = 40;
  tex.vScale = 40;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}
