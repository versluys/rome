// The warships on open water (#316). Owned by the Art agent. A work page, not part of the game build:
// `npm run dev`, then /src/render/style/ships/index.html
//   ids=span_galley,sunbeak,fin_boat  lod=0|1|2  a, b, r = camera angles and distance  y = target height  gap = metres between ships
//   yaw = heading in radians  t = a fixed moment in seconds (without it the ships row)  v = speed 0 to 1  bridge = 0 up to 1 down
//   map=1  squadrons as the campaign map would show them: looking north, 60 degrees from straight down, px = pixels a ship is long
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { createEngine, createLights, createScene } from '../../scene/scene';
import { SHIP_IDS } from './fleet';
import { SHIP_PARTS, shipMeshes, shipPose, SHIPS } from './load';
import type { Sailing, ShipId } from './load';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const canvas = document.getElementById('c') as HTMLCanvasElement, engine = createEngine(canvas), scene = createScene(engine);
createLights(scene); scene.fogMode = 0;
const map = q.get('map') === '1', ids = (q.get('ids')?.split(',') as ShipId[] | undefined) ?? SHIP_IDS, lod = num('lod', map ? 2 : 0) as 0 | 1 | 2;
// on the map a ship of 24 m is `px` pixels long at the middle of the screen
const fov = 0.6, r = map ? (24 * canvas.clientHeight) / (2 * Math.tan(fov / 2) * num('px', 70)) : num('r', 62);
const cam = new ArcRotateCamera('c', 0, 1, r, new Vector3(num('x', 0), num('y', map ? 0 : 3.5), 0), scene);
cam.alpha = num('a', map ? -Math.PI / 2 : 1.0); cam.beta = num('b', map ? 1.05 : 1.25); cam.radius = r; cam.fov = fov; cam.minZ = 0.5; cam.maxZ = 6000; cam.attachControl(canvas, true);
const sea = CreateGround('sea', { width: 5000, height: 5000 }, scene), sm = new StandardMaterial('sea', scene); sm.diffuseColor = map ? new Color3(0.24, 0.42, 0.52) : new Color3(0.13, 0.31, 0.40); sm.specularColor = new Color3(0.05, 0.05, 0.05); sea.material = sm;

const fleet: { id: ShipId; ships: Sailing[] }[] = [];
if (map) {
  const step = 34; // a squadron of each navy, one ship at each of eight headings
  ids.forEach((id, k) => { fleet.push({ id, ships: Array.from({ length: 8 }, (_x, i) => ({ x: (i - 3.5) * step, y: 0, z: ((ids.length - 1) / 2 - k) * step * 1.25, heading: (i / 8) * Math.PI * 2, scale: 1, time: i * 2.7, speed: 1 })) }); });
} else { const gap = num('gap', 20); ids.forEach((id, k) => { fleet.push({ id, ships: [{ x: (k - (ids.length - 1) / 2) * gap, y: 0, z: 0, heading: num('yaw', 0.35), scale: 1, time: k * 1.7, speed: num('v', 1), bridge: num('bridge', 0) }] }); }); }
let tris = 0;
const draw = fleet.map(({ id, ships }) => {
  const parts = shipMeshes(scene, id, lod), mats = SHIP_PARTS.map(() => new Float32Array(16 * ships.length));
  SHIP_PARTS.forEach((p, i) => { const m = parts[p]; if (!m) return; m.thinInstanceSetBuffer('matrix', mats[i]!, 16, false); m.thinInstanceCount = ships.length; tris += (m.getTotalIndices() / 3) * ships.length; });
  return { id, ships, parts, mats };
});
const one = new Float32Array(16 * SHIP_PARTS.length), start = performance.now();
engine.runRenderLoop(() => {
  const t = q.has('t') ? num('t', 0) : (performance.now() - start) / 1000;
  for (const d of draw) { d.ships.forEach((s, i) => { shipPose(d.id, { ...s, time: s.time + t }, one); SHIP_PARTS.forEach((_p, k) => d.mats[k]!.set(one.subarray(k * 16, k * 16 + 16), i * 16)); }); for (const p of SHIP_PARTS) d.parts[p]?.thinInstanceBufferUpdated('matrix'); }
  scene.render();
});
document.getElementById('t')!.textContent = `${ids.map(i => SHIPS[i].name).join(', ')}: level ${lod}, ${tris} triangles`;
(window as unknown as { ready: boolean }).ready = true;
