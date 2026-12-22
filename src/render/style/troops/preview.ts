// Lineup of the battle troops in the battle's own light (#201). Owned by the Art agent. A work page,
// not part of the game build: `npm run dev`, then /src/render/style/troops/index.html
//   side=0|1|both  ids=heavy,warband  lod=0|1|2  a, b, r = camera angles and distance  y = target height
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { createEngine, createLights, createScene } from '../../scene/scene';
import { loadTroops, troopMaterial, troopMesh } from './load';
import { FIGURES, troop } from './roster';
import type { FigureId } from './roster';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const canvas = document.getElementById('c') as HTMLCanvasElement, engine = createEngine(canvas), scene = createScene(engine);
createLights(scene);
const cam = new ArcRotateCamera('c', num('a', 1.2), num('b', 1.35), num('r', 9), new Vector3(0, num('y', 1.1), 0), scene); cam.fov = 0.6; cam.minZ = 0.05; cam.attachControl(canvas, true);
const gr = CreateGround('g', { width: 200, height: 200 }, scene), gm = new StandardMaterial('g', scene); gm.diffuseColor = new Color3(0.36, 0.47, 0.22); gm.specularColor = Color3.Black(); gr.material = gm;
void loadTroops().then(() => {
  const ids = (q.get('ids')?.split(',') as FigureId[] | undefined) ?? FIGURES.filter(i => (q.get('side') ?? 'both') === 'both' || String(troop(i).side) === q.get('side')), mat = troopMaterial(scene), lod = num('lod', 0);
  let x = 0, tris = 0; const w = ids.map(i => (troop(i).horse ? 1.7 : 1.35)), W = w.reduce((a, b) => a + b, 0);
  ids.forEach((id, i) => { const m = troopMesh(scene, id, lod); m.material = mat; m.position.x = W / 2 - x - w[i]! / 2; x += w[i]!; m.rotation.y = num('yaw', 0); tris += m.getTotalIndices() / 3; });
  document.getElementById('t')!.textContent = `level ${lod}, ${tris} triangles`;
  engine.runRenderLoop(() => scene.render()); (window as unknown as { ready: boolean }).ready = true;
});
