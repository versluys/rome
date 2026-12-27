// Takes the pictures of the units for the battle's panel on a large screen (#63). A work page, not part of the game
// build: capture.ts opens it and writes one .webp for each figure into this folder. They are the battle's own figures
// (src/render/style/troops/), as they are, posed and lit for the panel on an empty background.
// When Art changes a figure, take its picture anew:  npx tsx src/render/hud/portraits/capture.ts heavy
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { createEngine } from '../../scene/scene';
import { setY } from '../../scene/matrices';
import { loadTroops, motionOf, troopMaterial, troopMesh } from '../../style/troops/load';
import { FIGURES, troop, type FigureId } from '../../style/troops/roster';

const canvas = document.getElementById('c') as HTMLCanvasElement, engine = createEngine(canvas), scene = new Scene(engine);
engine.setHardwareScalingLevel(0.5); // drawn at twice the size, for smooth edges
scene.clearColor = new Color4(0, 0, 0, 0);
// The evening sun from the front, and the fire of the panel from below.
const sky = new HemisphericLight('sky', new Vector3(0.1, 1, 0.3), scene); sky.intensity = 0.55; sky.diffuse = new Color3(0.93, 0.95, 1); sky.groundColor = new Color3(0.62, 0.36, 0.22);
const sun = new DirectionalLight('sun', new Vector3(-0.35, -0.55, -1), scene); sun.intensity = 0.95; sun.diffuse = new Color3(1, 0.93, 0.82);
const cam = new ArcRotateCamera('c', 1.2, 1.4, 4, Vector3.Zero(), scene); cam.fov = 0.42; cam.minZ = 0.05;

/** What each kind is seen of: how high the camera looks, from how far, and from which side. */
const FOOT = { y: 1.24, r: 3.15, a: 1.12, b: 1.46, x: -0.12 }, HORSE = { y: 1.94, r: 4.2, a: 1.0, b: 1.44, x: -0.1 };

let shown: ReturnType<typeof troopMesh> | null = null;
function pose(id: FigureId): void {
  shown?.setEnabled(false);
  const m = shown = troopMesh(scene, id, 0), T = motionOf(id), v = troop(id).horse ? HORSE : FOOT, mat = new Float32Array(16), guard = T.at.guard?.[0] ?? 0;
  m.setEnabled(true); m.material = troopMaterial(scene, id); setY(mat, 0, 0, 0, 0, 0);
  m.thinInstanceSetBuffer('matrix', mat, 16, true); m.thinInstanceSetBuffer('color', new Float32Array([1, 1, 1, 1]), 4, true);
  m.thinInstanceSetBuffer('anim', new Float32Array([guard, guard, 1, 1]), 4, true); m.thinInstanceSetBuffer('dirt', new Float32Array([0, 0, 0.3, 0]), 4, true); m.thinInstanceCount = 1;
  cam.setTarget(new Vector3(v.x, v.y, 0)); cam.alpha = v.a; cam.beta = v.b; cam.radius = v.r;
  scene.render(); scene.render();
}
/** The picture at half the size it was drawn, as a data address. */
async function take(id: FigureId): Promise<string> {
  pose(id); await scene.whenReadyAsync(); await new Promise(r => setTimeout(r, 120)); scene.render();
  const out = document.createElement('canvas'), g = out.getContext('2d')!; out.width = 240; out.height = 300; g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, 240, 300); return out.toDataURL('image/webp', 0.86);
}
void loadTroops().then(() => { (window as unknown as { portraits: unknown }).portraits = { all: FIGURES.filter(i => i !== 'heavyT'), take }; });
