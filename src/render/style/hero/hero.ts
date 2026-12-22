// North star preview page (issue #73). Owned by the Art agent. Not part of the game build.
// Shows the hero soldiers turning in late-afternoon light, beside today's battle soldier for scale
// and triangle count. Orbit with mouse or one finger, zoom with the wheel or a pinch.
//
// URL parameters:
//   hero=rr|hc|sl|bn    one soldier: Valley (rr), Cascadia (hc), Southland (sl), Basin (bn)
//   hero=both|new|all   the first pair (default), the Southland and Basin pair, or all four in a row
//   view=front|back|side|face|faceHc|kit   camera preset (default front)
//   old=1               stand today's battle soldier beside the hero
//   wire=1              wireframe, to show the mesh density
//   lod=hero|near|mid   level of detail (default hero): the same code at lower resolution
//   fx=high|low         post effects and shadow quality (default: low on small touch screens)
//   still=1             no turning and no idle motion (screenshots); t=<seconds> fixes the idle pose
//   cam=x,y,z,h,a,b     free camera: target, half height in view, alpha, beta
//   ui=0                hide the overlay
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { buildRepublic } from './republic';
import { buildClans } from './clans';
import { buildSouthland } from './southland';
import { buildBasin } from './basin';
import { heroMaterial } from './materials';
import type { Faction } from './materials';
import { addCaster, setupEnvironment, setupLights, setupPost } from './stage';
import type { Stage } from './stage';
import { BONES } from './model';
import type { Bone, Model } from './model';
import { buildSoldierMesh } from '../build';
import { STYLES } from '../styles';

const q = new URLSearchParams(location.search);
const LODS = { hero: 1, near: 0.3, mid: 0.12 } as const;
type Lod = keyof typeof LODS;
const HEROES: Record<Faction, { build: (d: number) => Model; label: string; short: string }> = {
  rr: { build: buildRepublic, label: 'Valley heavy infantryman', short: 'Valley' },
  hc: { build: buildClans, label: 'Cascadia Torcbearer', short: 'Cascadia' },
  sl: { build: buildSouthland, label: 'Southland armoured guardsman', short: 'Southland' },
  bn: { build: buildBasin, label: 'Basin Ward Shield', short: 'Basin' },
};
const GROUPS = { rr: ['rr'], hc: ['hc'], sl: ['sl'], bn: ['bn'], both: ['rr', 'hc'], new: ['sl', 'bn'], all: ['rr', 'hc', 'sl', 'bn'] } as const satisfies Record<string, readonly Faction[]>;
type Shown = keyof typeof GROUPS;
/** Distance between soldiers standing side by side: the pairs as they always stood, the four with room for the raised sword. */
const gap = () => (state.hero === 'all' ? 1.3 : 1.24);
const state = {
  hero: ((q.get('hero') ?? '') in GROUPS ? q.get('hero') : 'both') as Shown,
  old: q.get('old') === '1',
  wire: q.get('wire') === '1',
  lod: (q.get('lod') && q.get('lod')! in LODS ? q.get('lod') : 'hero') as Lod,
  still: q.get('still') === '1',
  view: q.get('view') ?? 'front',
};
const touchSmall = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;
const high = (q.get('fx') ?? (touchSmall ? 'low' : 'high')) === 'high';
const texSize = high ? 1024 : 512;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { stencil: true, antialias: false, preserveDrawingBuffer: true }, true);
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, high ? 2 : 2));
const scene = new Scene(engine);
const cam = new ArcRotateCamera('cam', Math.PI / 2 - 0.5, 1.38, 4.2, new Vector3(0, 1.0, 0), scene);
cam.fovMode = Camera.FOVMODE_VERTICAL_FIXED; cam.fov = 0.6;
cam.minZ = 0.05; cam.maxZ = 600;
cam.lowerRadiusLimit = 0.2; cam.upperRadiusLimit = 12; cam.lowerBetaLimit = 0.25; cam.upperBetaLimit = 1.62;
cam.wheelDeltaPercentage = 0.012; cam.pinchDeltaPercentage = 0.004; cam.panningSensibility = 0;
cam.attachControl(canvas, true);
if (!state.still) {
  cam.useAutoRotationBehavior = true;
  const ar = cam.autoRotationBehavior!; ar.idleRotationSpeed = 0.22; ar.idleRotationWaitTime = 3000; ar.idleRotationSpinupTime = 1500;
}

let stage: Stage;
interface Placed { model: Model; nodes: Map<Bone, TransformNode>; meshes: Mesh[]; phase: number }
let placed: Placed[] = [];
let oldMesh: Mesh | null = null;
const mats = new Map<string, PBRMaterial>();

function material(f: Faction, key: Parameters<typeof heroMaterial>[2]): PBRMaterial {
  const k = f + key;
  let m = mats.get(k);
  if (!m) { m = heroMaterial(scene, f, key, texSize); mats.set(k, m); }
  return m;
}

/** Turn a headless Model into Babylon meshes, one per bone and material, under a bone hierarchy. */
function place(model: Model, f: Faction, x: number, yaw: number, phase: number): Placed {
  const root = new TransformNode('hero-' + f, scene);
  root.position.x = x; root.rotation.y = yaw;
  const nodes = new Map<Bone, TransformNode>();
  const node = (b: Bone): TransformNode => {
    let n = nodes.get(b);
    if (n) return n;
    const parent = BONES[b].parent, pv = model.pivots[b] ?? [0, 0, 0];
    n = new TransformNode(`${f}-${b}`, scene);
    if (parent) {
      const pn = node(parent), pp = model.pivots[parent] ?? [0, 0, 0];
      n.parent = pn; n.position.set(pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]);
    } else { n.parent = root; n.position.set(pv[0], pv[1], pv[2]); }
    nodes.set(b, n);
    return n;
  };
  const meshes: Mesh[] = [];
  for (const { bone, mat, geo } of model.parts.values()) {
    if (!geo.idx.length) continue;
    const mesh = new Mesh(`${f}-${bone}-${mat}`, scene), vd = new VertexData(), pv = model.pivots[bone] ?? [0, 0, 0];
    const pos = new Float32Array(geo.pos.length);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = geo.pos[i]! - pv[0]; pos[i + 1] = geo.pos[i + 1]! - pv[1]; pos[i + 2] = geo.pos[i + 2]! - pv[2]; }
    const col = new Float32Array((geo.col.length / 3) * 4);
    for (let i = 0, j = 0; i < geo.col.length; i += 3, j += 4) { col[j] = geo.col[i]!; col[j + 1] = geo.col[i + 1]!; col[j + 2] = geo.col[i + 2]!; col[j + 3] = 1; }
    vd.positions = pos; vd.normals = new Float32Array(geo.nrm); vd.uvs = new Float32Array(geo.uv); vd.colors = col;
    vd.indices = geo.verts > 65535 ? new Uint32Array(geo.idx) : new Uint16Array(geo.idx);
    vd.applyToMesh(mesh, false);
    mesh.parent = node(bone);
    mesh.material = material(f, mat);
    mesh.isPickable = false;
    addCaster(stage, mesh);
    meshes.push(mesh);
  }
  return { model, nodes, meshes, phase };
}

function clearHeroes(): void {
  for (const p of placed) { for (const m of p.meshes) { stage.shadows.removeShadowCaster(m); m.dispose(); } for (const n of p.nodes.values()) n.dispose(); }
  scene.transformNodes.filter(n => n.name.startsWith('hero-')).forEach(n => n.dispose());
  placed = [];
}

function build(): void {
  clearHeroes();
  const d = LODS[state.lod];
  const list: readonly Faction[] = GROUPS[state.hero], mid = (list.length - 1) / 2, both = list.length > 1;
  list.forEach((f, i) => placed.push(place(HEROES[f].build(d), f, (i - mid) * gap(), list.length === 2 ? (i ? -0.12 : 0.12) : 0, i * 1.7)));
  for (const m of mats.values()) m.wireframe = state.wire;
  if (oldMesh) { oldMesh.dispose(); oldMesh = null; }
  if (state.old) {
    oldMesh = buildSoldierMesh(scene, STYLES.sandbox, 'heavy', 0);
    oldMesh.alwaysSelectAsActiveMesh = false;
    const bb = oldMesh.getBoundingInfo().boundingBox, h = bb.maximumWorld.y - bb.minimumWorld.y;
    oldMesh.scaling.setAll(1.8 / h);
    oldMesh.position.set(both ? -mid * gap() - 1.38 : -1.05, 0, -0.45);
    oldMesh.material!.wireframe = state.wire;
    addCaster(stage, oldMesh);
  }
  frame();
  stats();
}

function frame(): void {
  const count = GROUPS[state.hero].length, both = count > 1, tall = (GROUPS[state.hero] as readonly Faction[]).includes('bn'), wide = engine.getRenderWidth() / engine.getRenderHeight();
  const halfH = state.view === 'face' || state.view === 'faceHc' ? 0.2 : state.view === 'kit' ? 0.62 : tall ? (count > 1 ? 1.4 : 1.32) : 1.14; // the Basin spear is 2.5 m
  const halfW = state.view === 'face' || state.view === 'faceHc' ? 0.2 : state.view === 'kit' ? 0.5 : (both ? 0.73 + ((count - 1) / 2) * gap() : 0.62) + (state.old ? 0.55 : 0);
  const fitH = halfH / Math.tan(cam.fov / 2), fitW = halfW / (Math.tan(cam.fov / 2) * wide);
  cam.radius = Math.max(fitH, fitW) * 1.08;
  const tx = state.view === 'faceHc' ? 0.62 : state.view === 'face' ? (both ? -0.62 : 0) : state.old ? (both ? -0.3 : -0.45) : 0;
  const ty = state.view === 'face' || state.view === 'faceHc' ? 1.66 : state.view === 'kit' ? 1.25 : tall ? 1.22 : 1.02;
  cam.target.set(tx, ty, 0);
  cam.alpha = { front: Math.PI / 2 - (count > 2 ? 0.16 : 0.42), back: -Math.PI / 2 - 0.5, side: 0.15, face: Math.PI / 2 - 0.3, faceHc: Math.PI / 2 - 0.3, kit: Math.PI / 2 - 0.55 }[state.view] ?? Math.PI / 2 - 0.42;
  const free = q.get('cam')?.split(/[,;]/).map(Number); // cam=x,y,z,half height,alpha,beta: any framing, for close-ups
  if (free) { cam.target.set(free[0]!, free[1]!, free[2]!); cam.radius = free[3]! / Math.tan(cam.fov / 2); cam.alpha = free[4] ?? 1.2; cam.beta = free[5] ?? 1.45; return; }
  cam.beta = state.view === 'face' || state.view === 'faceHc' ? 1.5 : state.view === 'kit' ? 1.42 : 1.43;
}

function stats(): void {
  const el = document.getElementById('stats')!;
  const list: readonly Faction[] = GROUPS[state.hero];
  const rows = placed.map((p, i) => `${HEROES[list[i]!].label}: <b>${p.model.tris.toLocaleString('en-US')}</b> triangles`);
  const oldTris = oldTriangles();
  rows.push(`Today's battle soldier (sandbox heavy infantry): <b>${oldTris.toLocaleString('en-US')}</b> triangles`);
  const k = (t: number) => (t >= 10000 ? Math.round(t / 1000) + 'k' : String(t));
  const short = placed.map((p, i) => `${HEROES[list[i]!].short} <b>${k(p.model.tris)}</b>`).join(' · ') + ` · today <b>${oldTris}</b> triangles`;
  el.innerHTML = `<span class="long">${rows.join('<br>')}<br><span class="dim">Level of detail: ${state.lod}. Drag to orbit, wheel or pinch to zoom.</span></span><span class="short">${short}</span>`;
  (window as unknown as Record<string, unknown>).__stats = { heroes: placed.map(p => ({ tris: p.model.tris, verts: p.model.verts })), old: oldTris, lod: state.lod };
}
function oldTriangles(): number {
  const m = oldMesh ?? buildSoldierMesh(scene, STYLES.sandbox, 'heavy', 0);
  const n = (m.getTotalIndices() || 0) / 3;
  if (!oldMesh) m.dispose();
  return n;
}

// ---------- overlay controls ----------
function bindUi(): void {
  if (q.get('ui') === '0') { document.getElementById('ui')!.style.display = 'none'; return; }
  const set = (id: string, on: boolean) => document.getElementById(id)?.classList.toggle('on', on);
  const refresh = () => {
    for (const k of Object.keys(GROUPS)) set('b-' + k, state.hero === k);
    set('b-old', state.old); set('b-wire', state.wire);
    for (const k of Object.keys(LODS)) set('b-' + k, state.lod === k);
  };
  const on = (id: string, f: () => void) => document.getElementById(id)?.addEventListener('click', () => { f(); refresh(); });
  for (const k of Object.keys(GROUPS) as Shown[]) on('b-' + k, () => { state.hero = k; build(); });
  on('b-old', () => { state.old = !state.old; build(); });
  on('b-wire', () => { state.wire = !state.wire; for (const m of mats.values()) m.wireframe = state.wire; if (oldMesh) oldMesh.material!.wireframe = state.wire; });
  for (const k of Object.keys(LODS) as Lod[]) on('b-' + k, () => { state.lod = k; build(); });
  refresh();
}

// ---------- idle motion: breathing, a slow look around, the crest and cloak swaying ----------
const t0 = performance.now(), fixedT = q.get('t') ? Number(q.get('t')) : null;
scene.onBeforeRenderObservable.add(() => {
  const t = fixedT ?? (state.still ? 0 : (performance.now() - t0) / 1000);
  for (const p of placed) {
    const s = t + p.phase, n = p.nodes;
    const torso = n.get('torso'), head = n.get('head'), crest = n.get('crest'), cloak = n.get('cloak');
    if (torso) { torso.rotation.x = 0.012 * Math.sin(s * 1.25); torso.rotation.z = 0.008 * Math.sin(s * 0.45); torso.scaling.z = 1 + 0.006 * Math.sin(s * 1.25); }
    if (head) { head.rotation.y = 0.1 * Math.sin(s * 0.31) + 0.03 * Math.sin(s * 0.93); head.rotation.x = 0.02 * Math.sin(s * 0.53); }
    if (crest) crest.rotation.x = 0.03 * Math.sin(s * 2.3) + 0.02 * Math.sin(s * 0.9);
    if (cloak) { cloak.rotation.x = 0.02 * Math.sin(s * 0.8); cloak.rotation.z = 0.01 * Math.sin(s * 0.55); }
  }
});

async function main(): Promise<void> {
  stage = setupLights(scene, high);
  await setupEnvironment(scene);
  setupPost(scene, cam, high);
  build();
  bindUi();
  engine.runRenderLoop(() => scene.render());
  addEventListener('resize', () => { engine.resize(); frame(); });
  await scene.whenReadyAsync();
  let frames = 0;
  scene.onAfterRenderObservable.add(() => { if (++frames === 4) (window as unknown as Record<string, unknown>).__ready = true; });
}
main().catch(e => { document.getElementById('stats')!.textContent = 'Error: ' + e; console.error(e); });
