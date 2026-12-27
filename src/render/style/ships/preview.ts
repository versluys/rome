// The warships on open water (#316, #319). Owned by the Art agent. A work page, not part of the game build:
// `npm run dev`, then /src/render/style/ships/index.html
//   ids=span_galley,sunbeak,fin_boat  lod=0|1|2  a, b, r = camera angles and distance  y = target height  gap = metres between ships
//   faction = whose colors all of them wear: valley, cascadia, southland or basin (without it, those of the people who build them)
//   yaw = heading in radians  t = a fixed moment in seconds (without it the ships row)  v = speed 0 to 1  bridge = 0 up to 1 down
//   hull = hull in a hundred  lean = 1 right, -1 left  sink = 0 afloat to 1 gone  strike = 0 sail set to 1 struck  flag = who has taken her: valley, cascadia, southland or basin  k = how far his flag is up
//   map=1  squadrons as the campaign map would show them: looking north, 60 degrees from straight down, px = pixels a ship is long
//   map=1&sheet=wear  every state side by side: whole, damaged, wrecked, taken, and three steps of sinking   sheet=wear alone shows them near
//   act=ram|board|turn  the blows: on = the ship that is hit, side = 1 or -1, p = how far it is, 0 to 1 (without it, it plays), by = radians of the turn, hull = hers after a ram
//            steps=6  that many moments beside each other, gap metres apart
//   over=1  drawn over the sea, as the campaign map draws its figures, with waterline() to hide what is under it (over=2 without it)
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { createEngine, createLights, createScene } from '../../scene/scene';
import { SHIP_IDS } from './fleet';
import { flagPose, prizeFlag, SHIP_PARTS, shipMeshes, shipPose, SHIPS, waterline, wearOf } from './load';
import { boarding, BRIDGE_LANDS, finTurn, marineMesh, marinesOf, marinesOver, RAM_HIT, ramming } from './load';
import type { Sailing, ShipId } from './load';
import type { FactionId } from '../types';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const canvas = document.getElementById('c') as HTMLCanvasElement, engine = createEngine(canvas), scene = createScene(engine);
createLights(scene); scene.fogMode = 0;
const map = q.get('map') === '1', ids = (q.get('ids')?.split(',') as ShipId[] | undefined) ?? SHIP_IDS, lod = num('lod', map ? 2 : 0) as 0 | 1 | 2;
// on the map a ship of 24 m is `px` pixels long at the middle of the screen
const fov = 0.6, r = map ? (24 * canvas.clientHeight) / (2 * Math.tan(fov / 2) * num('px', 70)) : num('r', 62);
const cam = new ArcRotateCamera('c', 0, 1, r, new Vector3(num('x', 0), num('y', map ? 0 : 3.5), 0), scene);
cam.alpha = num('a', map ? -Math.PI / 2 : 1.0); cam.beta = num('b', map ? 1.05 : 1.25); cam.radius = r; cam.fov = fov; cam.minZ = 0.5; cam.maxZ = 6000; cam.attachControl(canvas, true);
const sea = CreateGround('sea', { width: 5000, height: 5000 }, scene), sm = new StandardMaterial('sea', scene); sm.diffuseColor = map ? new Color3(0.24, 0.42, 0.52) : new Color3(0.13, 0.31, 0.40); sm.specularColor = new Color3(0.05, 0.05, 0.05); sea.material = sm;


/** One ship on the page, and who has taken it. */
interface Item { id: ShipId; s: Sailing; flag?: FactionId; k?: number; away?: boolean; /** Where it is after `t` seconds, for a blow that plays. */ now?: (t: number) => Sailing }
const items: Item[] = [], sheet = q.get('sheet'), yaw = num('yaw', 0.35), who = (q.get('flag') || undefined) as FactionId | undefined, owner = (q.get('faction') || undefined) as FactionId | undefined;
const asked = (): Partial<Sailing> => ({ hull: num('hull', 100), lean: num('lean', 1) as 1 | -1, sink: num('sink', 0), strike: num('strike', who ? 1 : 0), bridge: num('bridge', 0) });
/** Whose flag goes up on a ship on the sheet: that of another navy. */
const taker = (id: ShipId): FactionId => ({ span_galley: 'southland', sunbeak: 'cascadia', fin_boat: 'valley' } as const)[id];
const STATES: readonly (Partial<Sailing> & { taken?: boolean })[] = [{ hull: 100 }, { hull: 75 }, { hull: 35 }, { hull: 60, strike: 1, speed: 0, taken: true }, { hull: 20, sink: 0.3, speed: 0 }, { hull: 20, sink: 0.55, speed: 0 }, { hull: 20, sink: 0.8, speed: 0 }];
const act = q.get('act'), on = (q.get('on') ?? (q.get('act') === 'board' ? 'sunbeak' : 'span_galley')) as ShipId, side = num('side', 1) as 1 | -1, crossing: { put: (t: number, out: Float32Array) => void }[] = [];
if (act) {
  const steps = num('steps', 1), gap = num('gap', 50), SECONDS = 9;
  for (let i = 0; i < steps; i++) {
    const at = (t: number): number => (steps > 1 ? i / (steps - 1) : q.has('p') ? num('p', 0) : ((t / SECONDS) % 1.15)), her: Sailing = { x: (i - (steps - 1) / 2) * gap, y: 0, z: 0, heading: yaw, scale: 1, time: 1.1, speed: 0.4 }, still = steps > 1 || q.has('p');
    const add = (id: ShipId, f: (t: number) => Sailing, more: Partial<Item> = {}): void => { items.push({ id, s: f(0), now: f, ...more }); };
    if (act === 'turn') add('fin_boat', t => finTurn({ ...her, time: 1.1 + t, speed: 1 }, num('by', 2.4), at(t)));
    else if (act === 'ram') { const hurt = still && at(0) >= RAM_HIT ? num('hull', 45) : 100, f = (t: number) => ramming(on, { ...her, time: 1.1 + t, hull: hurt }, side, at(t)); add('sunbeak', t => f(t).beak); add(on, t => f(t).victim); }
    else { const f = (t: number) => boarding(on, { ...her, time: 1.1 + t, hull: num('hull', 100) }, side, at(t)); const away = !still || at(0) >= BRIDGE_LANDS; add('span_galley', t => f(t).galley, { away }); add(on, t => f(t).victim); if (away) crossing.push({ put: (t, out) => { const b = f(t); marinesOver(on, b.galley, b.victim, side, b.over, lod, out); } }); }
  }
} else if (sheet === 'wear') {
  const step = num('gap', 40); // every state of every navy
  ids.forEach((id, k) => STATES.forEach(({ taken, ...st }, i) => items.push({ id, s: { x: (i - (STATES.length - 1) / 2) * step, y: 0, z: ((ids.length - 1) / 2 - k) * step * 0.95, heading: q.has('yaw') ? yaw : 1.95, scale: 1, time: i * 2.7 + k, speed: 1, ...st }, ...(taken ? { flag: taker(id), k: 1 } : {}) })));
} else if (map) {
  const step = 34; // a squadron of each navy, one ship at each of eight headings
  ids.forEach((id, k) => { for (let i = 0; i < 8; i++) items.push({ id, s: { x: (i - 3.5) * step, y: 0, z: ((ids.length - 1) / 2 - k) * step * 1.25, heading: (i / 8) * Math.PI * 2, scale: 1, time: i * 2.7, speed: 1, ...asked() }, flag: who, k: num('k', 1) }); });
} else { const gap = num('gap', 20); ids.forEach((id, k) => items.push({ id, s: { x: (k - (ids.length - 1) / 2) * gap, y: 0, z: 0, heading: yaw, scale: 1, time: k * 1.7, speed: num('v', 1), ...asked() }, flag: who, k: num('k', 1) })); }

let tris = 0; const over = num('over', 0), figure = (m: Mesh): void => { if (over) m.renderingGroupId = 1; };
/** As many of a mesh as there are ships that use it, each with its own matrix. */
const many = (m: Mesh, n: number): Float32Array => { const b = new Float32Array(16 * n); m.thinInstanceSetBuffer('matrix', b, 16, false); m.thinInstanceCount = n; tris += (m.getTotalIndices() / 3) * n; figure(m); return b; };
const kinds = new Map<string, { id: ShipId; ships: Item[] }>();
for (const it of items) { const key = `${it.id}-${wearOf(it.s.hull ?? 100)}-${it.flag ?? ''}-${it.away ?? ''}`; if (!kinds.has(key)) kinds.set(key, { id: it.id, ships: [] }); kinds.get(key)!.ships.push(it); }
const draw = [...kinds.values()].map(({ id, ships }) => { const parts = shipMeshes(scene, id, lod, { wear: wearOf(ships[0]!.s.hull ?? 100), struck: !!ships[0]!.flag, marines: !ships[0]!.away, ...(owner && { faction: owner }) }); return { id, ships, parts, mats: SHIP_PARTS.map(p => (parts[p] ? many(parts[p]!, ships.length) : null)) }; });
const flags = items.filter(i => i.flag).map(it => { const m = prizeFlag(scene, it.flag!); return { it, m, b: many(m, 1) }; });
const men = crossing.map(c => { const m = marineMesh(scene, lod, owner); return { c, m, b: many(m, marinesOf(lod)) }; });
const water = over === 1 ? waterline(scene) : null, discs = water ? many(water, items.length) : null;
const one = new Float32Array(16 * SHIP_PARTS.length), start = performance.now();
engine.runRenderLoop(() => {
  const t = q.has('t') ? num('t', 0) : (performance.now() - start) / 1000;
  if (discs) { items.forEach(({ id, s, now }, i) => { const r = SHIPS[id].length, p = now ? now(t) : s; discs.set([r, 0, 0, 0, 0, r, 0, 0, 0, 0, r, 0, p.x, p.y, p.z, 1], i * 16); }); water!.thinInstanceBufferUpdated('matrix'); }
  for (const d of draw) { d.ships.forEach(({ s, now }, i) => { shipPose(d.id, now ? now(t) : { ...s, time: s.time + t }, one); d.mats.forEach((b, k) => b?.set(one.subarray(k * 16, k * 16 + 16), i * 16)); }); for (const p of SHIP_PARTS) d.parts[p]?.thinInstanceBufferUpdated('matrix'); }
  for (const { c, m, b } of men) { c.put(t, b); m.thinInstanceBufferUpdated('matrix'); }
  for (const { it, m, b } of flags) { flagPose(it.id, { ...it.s, time: it.s.time + t }, it.k ?? 1, b); m.thinInstanceBufferUpdated('matrix'); }
  scene.render();
});
document.getElementById('t')!.textContent = `${(act ? [...new Set(items.map(i => i.id))] : ids).map(i => SHIPS[i].name).join(', ')}: level ${lod}, ${tris} triangles`;
(window as unknown as { ready: boolean }).ready = true;
