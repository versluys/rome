// The things of a siege without a battle (#373). Owned by the Art agent. A work page, not part of the game build:
// `npm run dev`, then /src/render/style/siege/index.html
//   show=ram,roof,gate  a, b, r = camera angles and distance  x, y, z = what it looks at
//   swing, char, heap=1  the engines      wear, shake, open, fallen  the gate (fallen = seconds)      hot=1  as if it burned just now
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { createEngine, createLights, createScene } from '../../scene/scene';
import { createMeshKit } from '../../scene/mesh-kit';
import { makeEngine, makeGate, swingAt } from '../../siege/props';
import { SIDE } from '../../hud/faction-colors';
import { hex } from '../palettes';

const q = new URLSearchParams(location.search), num = (k: string, d: number): number => Number(q.get(k) ?? d), show = (q.get('show') ?? 'ram').split(',');
const engine = createEngine(document.getElementById('c') as HTMLCanvasElement), scene = createScene(engine), kit = createMeshKit(scene); createLights(scene);
const cam = new ArcRotateCamera('c', num('a', -2.3), num('b', 1.2), num('r', 15), new Vector3(num('x', 0), num('y', 1.6), num('z', 0)), scene); cam.fov = 0.8; cam.minZ = 0.2; cam.attachControl(engine.getRenderingCanvas(), true);
const lawn = CreateGround('lawn', { width: 400, height: 400 }, scene), lm = new StandardMaterial('lawn', scene); lm.diffuseColor = new Color3(0.42, 0.50, 0.24); lm.specularColor = Color3.Black(); lawn.material = lm;
const cloth = { field: hex(SIDE[0].palette.banner.field), trim: hex(SIDE[0].palette.banner.trim) }, t0 = performance.now(), all: { frame(t: number): void }[] = [];
for (const [i, k] of (['ram', 'roof'] as const).filter(k => show.includes(k)).entries()) {
  const e = makeEngine(kit, k, cloth); e.place(show.length > 1 ? i * 13 - (show.length - 1) * 6 : 0, 0, show.includes('gate') ? -5.5 : 0, num('f', 0), 0);
  all.push({ frame: t => e.show({ rolled: num('rolled', 0), swing: q.has('swing') ? num('swing', 0) : q.has('play') ? swingAt(t * 30) : 0, char: num('char', 0) + (q.has('hot') ? Math.min(0.02, t * 1e-3) : 0), heap: q.get('heap') === '1' }) });
}
if (show.includes('gate')) { const g = makeGate(kit, 30, () => 0); all.push({ frame: () => g.show({ wear: num('wear', 0), shake: num('shake', 0), open: num('open', 0), fallen: q.has('fallen') ? num('fallen', 0) : null }) }); }
console.log(`built in ${(performance.now() - t0).toFixed(0)} ms`, scene.meshes.filter(m => m !== lawn).map(m => `${m.name} ${m.getTotalIndices() / 3}`).join(', '));
engine.runRenderLoop(() => { const t = (performance.now() - t0) / 1000; for (const p of all) p.frame(t); scene.render(); });
Object.assign(window, { ready: true, cam });
