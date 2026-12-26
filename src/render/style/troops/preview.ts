// Lineup of the battle troops in the battle's own light (#201, #207). Owned by the Art agent. A work
// page, not part of the game build: `npm run dev`, then /src/render/style/troops/index.html
//   faction=valley|cascadia|basin|southland  side=0|1|both  ids=heavy,warband  lod=0|1|2  a, b, r = camera angles and distance  y = target height
//   do=walk:1.5 or do=strikeA (a speed, or an action from motion.ts)  n = men in a strip, spread over
//   the motion so one picture shows all of it (without n it plays)  mud, blood, wound = 0 to 1
//   field=basin,southland  two armies in blocks from the battle's own starting camera, the first seen
//   from behind and the second from the front (r = how far off, fov = 0.85 or less to magnify, lod= to force a level, do= as above)
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { createEngine, createLights, createScene } from '../../scene/scene';
import { setY } from '../../scene/matrices';
import { loadTroops, motionOf, troopMaterial, troopMesh } from './load';
import { STEPS } from './motion';
import type { Action } from './motion';
import { FIGURES, troop } from './roster';
import type { FigureId } from './roster';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const canvas = document.getElementById('c') as HTMLCanvasElement, engine = createEngine(canvas), scene = createScene(engine);
createLights(scene);
const cam = new ArcRotateCamera('c', num('a', 1.2), num('b', 1.35), num('r', 9), new Vector3(0, num('y', 1.1), 0), scene); cam.fov = 0.6; cam.minZ = 0.05; cam.attachControl(canvas, true);
const gr = CreateGround('g', { width: 200, height: 200 }, scene), gm = new StandardMaterial('g', scene); gm.diffuseColor = new Color3(0.36, 0.47, 0.22); gm.specularColor = Color3.Black(); gr.material = gm;
/** Blocks of men as the battle draws them, to judge whether units are told apart from far off. */
function field(armies: readonly string[]): void {
  cam.setTarget(new Vector3(num('x', 0), 0, num('z', 0))); cam.alpha = num('a', -Math.PI / 2); cam.beta = num('b', 1.12); cam.radius = num('r', 115); cam.fov = num('fov', 0.85);
  const what = q.get('do') ?? 'guard', FILES = 10, RANKS = 4; let tris = 0;
  armies.forEach((f, side) => {
    const ids = (q.get('ids')?.split(',') as FigureId[] | undefined)?.filter(i => troop(i).faction === f) ?? FIGURES.filter(i => troop(i).faction === f && i !== 'heavyT'), W = 15.5;
    ids.forEach((id, k) => {
      const mt = !!troop(id).horse, sx = mt ? 2.4 : 1.15, sz = mt ? 3.2 : 1.35, files = mt ? 5 : FILES, ranks = mt ? 3 : RANKS, n = files * ranks, X = (k - (ids.length - 1) / 2) * W, T = motionOf(id), dist = num('r', 115) + (side ? 9 : -9);
      const m = troopMesh(scene, id, num('lod', dist < 30 ? 0 : dist < 85 ? 1 : 2)), mat = new Float32Array(n * 16), anim = new Float32Array(n * 4), col = new Float32Array(n * 4).fill(1), dirt = new Float32Array(n * 4); m.material = troopMaterial(scene, id);
      for (let i = 0; i < n; i++) {
        const c = i % files, r = Math.floor(i / files), z = (side ? 9 : -9) + (side ? 1 : -1) * r * sz, a = T.at[what as Action], u = (i * 0.618) % 1, row = a && !(what === 'guard' && r > 0) ? a[0] + Math.floor(u * a[1]) : Math.floor(u * STEPS);
        setY(mat, i * 16, X + (c - (files - 1) / 2) * sx, 0, z, side ? Math.PI : 0); anim[i * 4] = anim[i * 4 + 1] = row; const b = 0.9 + 0.18 * ((i * 0.377) % 1); col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = b; dirt[i * 4 + 2] = i;
      }
      m.thinInstanceSetBuffer('matrix', mat, 16, true); m.thinInstanceSetBuffer('color', col, 4, true); m.thinInstanceSetBuffer('anim', anim, 4, true); m.thinInstanceSetBuffer('dirt', dirt, 4, true); m.thinInstanceCount = n; tris += (n * m.getTotalIndices()) / 3;
    });
  });
  document.getElementById('t')!.textContent = `${armies.join(' and ')}, ${what}, camera at ${num('r', 115)} m, ${Math.round(tris)} triangles`;
  engine.runRenderLoop(() => scene.render()); (window as unknown as { ready: boolean }).ready = true;
}
void loadTroops().then(() => {
  const armies = q.get('field'); if (armies) { field(armies.split(',')); return; }
  const ids = (q.get('ids')?.split(',') as FigureId[] | undefined) ?? FIGURES.filter(i => !q.get('faction') || troop(i).faction === q.get('faction')).filter(i => (q.get('side') ?? 'both') === 'both' || String(troop(i).side) === q.get('side')), lod = num('lod', 0);
  const what = q.get('do') ?? 'walk:0', strip = num('n', 0), gap = num('gap', 0); let tris = 0;
  const play: ((t: number) => void)[] = [], men = ids.flatMap(id => Array.from({ length: Math.max(1, strip) }, (_, i) => ({ id, i }))), w = men.map(m => gap || (troop(m.id).horse ? 1.7 : 1.35)), W = w.reduce((a, b) => a + b, 0); let x = 0;
  men.forEach(({ id, i }, k) => {
    const m = troopMesh(scene, id, lod), T = motionOf(id), mat = new Float32Array(16), anim = new Float32Array(4), dirt = new Float32Array([num('mud', 0), num('blood', 0), k * 0.137, num('wound', 0)]);
    m.material = troopMaterial(scene, id); setY(mat, 0, W / 2 - x - w[k]! / 2, 0, 0, num('yaw', 0)); x += w[k]!; tris += m.getTotalIndices() / 3;
    m.thinInstanceSetBuffer('matrix', mat, 16, true); m.thinInstanceSetBuffer('color', new Float32Array([1, 1, 1, 1]), 4, true); m.thinInstanceSetBuffer('anim', anim, 4, false); m.thinInstanceSetBuffer('dirt', dirt, 4, true); m.thinInstanceCount = 1;
    const pose = (u: number): void => {
      if (what.startsWith('walk')) { const v = Number(what.split(':')[1] ?? 0); let b = 0; T.speeds.forEach((s, j) => { if (Math.abs(s - v) < Math.abs(T.speeds[b]! - v)) b = j; }); anim[0] = b * STEPS + Math.floor((u % 1) * STEPS); anim[1] = anim[0]; anim[2] = anim[3] = 0; }
      else { const at = T.at[what as Action]; if (!at) return; anim[0] = anim[1] = at[0] + Math.min(at[1] - 1, Math.floor((strip ? u : u % 1) * at[1])); anim[2] = anim[3] = 1; }
      m.thinInstanceBufferUpdated('anim');
    };
    play.push(t => pose(strip ? (what.startsWith('walk') ? i / strip : i / Math.max(1, strip - 1)) : t));
  });
  document.getElementById('t')!.textContent = `${what}, level ${lod}, ${tris} triangles`;
  const secs = what.startsWith('walk') ? 1 : motionOf(ids[0]!).time[what as Action].s; let t = 0;
  engine.runRenderLoop(() => { t += engine.getDeltaTime() / 1000 / secs; for (const p of play) p(t); scene.render(); }); (window as unknown as { ready: boolean }).ready = true;
});
