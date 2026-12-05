// Style preview page. Owned by the Art agent. Not part of the game build.
// Renders the real battle (the sim, stepped headless to a chosen moment) with one style option,
// using the game's default camera, so options can be compared before Render wires them in.
//
// URL parameters:
//   style=sandbox|flat|painted|miniature   which option (default flat)
//   shot=advance|contact|deploy|mid|lineup   which moment or view (default advance)
//   cvd=protanopia|deuteranopia|tritanopia   simulate color blindness on the canvas
//   seed=<n>                                 battle seed (default 7)
//   caption=0                                hide the caption
//   shot=roster                              the v1 roster lineup (issue #33): each faction's units side by side
//   v1=1                                     battle shots: draw one line unit per side as River Marines and
//                                            Torcbearers, and hand-place both the generic cavalry and the
//                                            faction cavalry (Citizen Horse, Clan Riders)
//   before=1                                 draw v1 roster keys with the class fallback they got before #33
import { ArcRotateCamera, Camera, Color3, DirectionalLight, DynamicTexture, Engine, HemisphericLight, Matrix, Mesh, MeshBuilder, Quaternion, Scene, StandardMaterial, TransformNode, Vector3, VertexBuffer, VertexData } from '@babylonjs/core';
import { SIM } from '../../../sim';
import { STYLES, STYLE_IDS } from '../styles';
import { buildSoldierMesh } from '../build';
import { applySceneStyle, groundColor } from '../scene';
import { drawBanner } from '../banner';
import { CVD_MATRIX } from '../colorblind';
import type { Vision } from '../colorblind';
import type { Side, StyleId } from '../types';
import type { Soldier, Unit } from '../../../shared/battle';

const q = new URLSearchParams(location.search);
const styleId = (STYLE_IDS as string[]).includes(q.get('style') ?? '') ? q.get('style') as StyleId : 'flat';
const style = STYLES[styleId];
const shot = q.get('shot') ?? 'advance';
const cvd = q.get('cvd') as Vision | null;
const seed = Number(q.get('seed')) || 7;
const v1 = q.get('v1') === '1' || shot === 'roster';
const before = q.get('before') === '1';
// What buildSoldierMesh drew for these keys before issue #33: the class fallback.
const BEFORE: Record<string, string> = { rr_marine: 'heavy', hc_torc: 'warband', rr_horse: 'cavalry', hc_riders: 'cavalry', rr_legate: 'captain', hc_hearth: 'captain' };
const drawKey = (k: string) => (before ? BEFORE[k] ?? k : k);

if (cvd && cvd !== 'normal' && CVD_MATRIX[cvd]) {
  const m = CVD_MATRIX[cvd];
  document.getElementById('cvdm')!.setAttribute('values', `${m[0]} ${m[1]} ${m[2]} 0 0 ${m[3]} ${m[4]} ${m[5]} 0 0 ${m[6]} ${m[7]} ${m[8]} 0 0 0 0 0 1 0`);
  (document.getElementById('c') as HTMLCanvasElement).style.filter = 'url(#cvd)';
}
if (q.get('caption') !== '0') document.getElementById('cap')!.textContent = `${style.label} | ${shot}${before ? ' | before #33' : ''}${cvd ? ' | ' + cvd : ''}${shot !== 'lineup' && shot !== 'roster' ? ' | cavalry hand-placed' : ''}${v1 && shot !== 'roster' ? ' | v1 units stand in for a Legion and a Warband' : ''}`;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { stencil: false, antialias: true, preserveDrawingBuffer: true }, true);
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.75));
const scene = new Scene(engine);
scene.fogMode = Scene.FOGMODE_EXP2;
const H = SIM.H;

// ---------- camera: the game's default view ----------
const cam = new ArcRotateCamera('cam', -Math.PI / 2, 1.12, 115, new Vector3(0, H(0, -95), -95), scene);
cam.minZ = 0.4; cam.maxZ = 3000;
const portrait = canvas.clientHeight > canvas.clientWidth;
cam.fovMode = portrait ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED; cam.fov = portrait ? 1.25 : 0.85;

const hemi = new HemisphericLight('h', new Vector3(0.25, 1, 0.1), scene);
const sun = new DirectionalLight('s', new Vector3(-0.5, -1, 0.4), scene);
applySceneStyle(style, scene, hemi, sun);

// ---------- terrain (same field as the game, colors from the style) ----------
{
  const ground = MeshBuilder.CreateGround('g', { width: 1500, height: 1500, subdivisions: 230, updatable: true }, scene);
  const pos = ground.getVerticesData(VertexBuffer.PositionKind)!, cols = new Float32Array(pos.length / 3 * 4);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, z = pos[i + 2]!, y = H(x, z); pos[i + 1] = y;
    const c = groundColor(style, x, z, y), j = i / 3 * 4;
    cols[j] = c[0]; cols[j + 1] = c[1]; cols[j + 2] = c[2]; cols[j + 3] = 1;
  }
  ground.updateVerticesData(VertexBuffer.PositionKind, pos);
  ground.setVerticesData(VertexBuffer.ColorKind, cols);
  const nrm: number[] = []; VertexData.ComputeNormals(pos, ground.getIndices(), nrm);
  ground.updateVerticesData(VertexBuffer.NormalKind, nrm);
  const gm = new StandardMaterial('gm', scene); gm.specularColor = Color3.Black(); ground.material = gm;
}

// ---------- trees (seeded so every screenshot matches) ----------
let rs = 12345; const rnd = () => ((rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0) / 4294967296);
{
  const T = style.terrain, parts: Mesh[] = [];
  const cyl = (h: number, dt: number, db: number, y: number, c: readonly [number, number, number], t: number) => {
    const m = MeshBuilder.CreateCylinder('', { height: h, diameterTop: dt, diameterBottom: db, tessellation: t }, scene); m.position.y = y; m.bakeCurrentTransformIntoVertices();
    const n = m.getTotalVertices(), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([c[0], c[1], c[2], 1], i * 4);
    m.setVerticesData(VertexBuffer.ColorKind, a); parts.push(m);
  };
  cyl(2.2, 0.25, 0.4, 1.1, T.trunk, 8); cyl(4.5, 0, 3.6, 3.8, T.leaf, 7); cyl(3.4, 0, 2.6, 5.6, T.leafTop, 7);
  const tm = Mesh.MergeMeshes(parts, true, true)!;
  if (style.flatShaded) tm.convertToFlatShadedMesh();
  const tmat = new StandardMaterial('tm', scene); tmat.specularColor = new Color3(0.05, 0.05, 0.05);
  tmat.emissiveColor = new Color3(style.material.emissive * 0.5, style.material.emissive * 0.5, style.material.emissive * 0.5);
  tm.material = tmat;
  const M: Matrix[] = []; let tries = 0;
  while (M.length < 520 && tries < 20000) {
    tries++;
    const x = (rnd() - 0.5) * 1300, z = (rnd() - 0.5) * 1300;
    if (Math.abs(x) < 200 && Math.abs(z) < 215) continue;
    if (Math.sin(x * 0.019) * Math.cos(z * 0.023) + Math.sin(x * 0.007 + z * 0.006) * 0.6 < 0.15) continue;
    const s = 0.8 + rnd() * 0.7;
    M.push(Matrix.Compose(new Vector3(s, s * (0.9 + rnd() * 0.4), s), Quaternion.RotationYawPitchRoll(rnd() * 6, 0, 0), new Vector3(x, H(x, z) - 0.2, z)));
  }
  const buf = new Float32Array(M.length * 16); M.forEach((m, i) => m.copyToArray(buf, i * 16));
  tm.thinInstanceSetBuffer('matrix', buf, 16, true);
}

function setY(b: Float32Array, o: number, x: number, y: number, z: number, a: number) {
  const c = Math.cos(a), s = Math.sin(a);
  b.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1], o);
}

// ---------- banners ----------
const poleMat = new StandardMaterial('pole', scene); poleMat.diffuseColor = new Color3(0.35, 0.25, 0.15);
function banner(side: Side, cls: string, x: number, z: number, scale: number) {
  const root = new TransformNode('b', scene);
  const pole = MeshBuilder.CreateCylinder('', { height: 5, diameter: 0.12, tessellation: 6 }, scene);
  pole.parent = root; pole.position.y = 2.5; pole.material = poleMat;
  const flag = MeshBuilder.CreatePlane('', { width: 2.8, height: 2 }, scene);
  flag.parent = root; flag.position.y = 5.6; flag.billboardMode = Mesh.BILLBOARDMODE_ALL;
  const tex = new DynamicTexture('', { width: 128, height: 92 }, scene, false); tex.hasAlpha = true;
  drawBanner(tex.getContext() as unknown as CanvasRenderingContext2D, 128, 92, style, { side, cls });
  tex.update();
  const mat = new StandardMaterial('', scene);
  mat.diffuseTexture = tex; mat.emissiveColor = Color3.White(); mat.disableLighting = true; mat.backFaceCulling = false; mat.useAlphaFromDiffuseTexture = true; mat.fogEnabled = false;
  flag.material = mat;
  root.position.set(x, H(x, z) + 0.5, z); root.scaling.setAll(scale);
}

// ---------- the battle ----------
interface Group { key: string; side: Side; cls: string; pose: 'stand' | 'testudo'; xs: [number, number, number][] }
const groups = new Map<string, Group>();
function add(key: string, side: Side, cls: string, pose: 'stand' | 'testudo', x: number, z: number, a: number) {
  const id = `${key}/${side}/${pose}`;
  let g = groups.get(id); if (!g) { g = { key: drawKey(key), side, cls, pose, xs: [] }; groups.set(id, g); }
  g.xs.push([x, z, a]);
}

if (shot === 'lineup') {
  // One small block of each type per faction, turned three quarters toward the camera.
  const rows: [Side, [string, string, 'stand' | 'testudo'][]][] = [
    [0, [['heavy', 'inf', 'stand'], ['heavy', 'inf', 'testudo'], ['archer', 'archer', 'stand'], ['skirm', 'skirm', 'stand'], ['cavalry', 'cav', 'stand'], ['captain', 'cap', 'stand']]],
    [1, [['warband', 'inf', 'stand'], ['warband', 'inf', 'testudo'], ['archer', 'archer', 'stand'], ['skirm', 'skirm', 'stand'], ['cavalry', 'cav', 'stand'], ['captain', 'cap', 'stand']]],
  ];
  const cz = 0, yaw = Math.PI - 0.55;
  for (const [side, types] of rows) {
    types.forEach(([key, cls, pose], i) => {
      const mounted = cls === 'cap' || cls === 'cav';
      const gx = -21 + i * 8.4, gz = cz + (side === 0 ? 5 : -5), sp = mounted ? 1.9 : cls === 'skirm' ? 1.6 : 1.2;
      const n = mounted ? 2 : 3;
      for (let a = 0; a < n; a++) for (let b = 0; b < 2; b++) add(key, side, cls, pose, gx + (a - (n - 1) / 2) * sp, gz + b * (mounted ? 2.6 : 1.4), yaw);
      if (pose === 'stand') banner(side, cls, gx, gz + 4.2, 0.55);
    });
  }
  cam.target.set(0, H(0, 0) + 1, 0); cam.radius = 29; cam.beta = 1.15; cam.alpha = -Math.PI / 2 - 0.08;
} else if (shot === 'roster') {
  // The v1 roster, one row per faction, with the generic line cavalry beside each faction's own
  // cavalry and the general's guard, so the three mounted looks can be compared side by side.
  const rows: [Side, [string, string, 'stand' | 'testudo'][]][] = [
    [0, [['heavy', 'inf', 'stand'], ['rr_marine', 'inf', 'stand'], ['archer', 'archer', 'stand'], ['skirm', 'skirm', 'stand'], ['rr_horse', 'cav', 'stand'], ['cavalry', 'cav', 'stand'], ['rr_legate', 'cap', 'stand']]],
    [1, [['warband', 'inf', 'stand'], ['hc_torc', 'inf', 'stand'], ['archer', 'archer', 'stand'], ['skirm', 'skirm', 'stand'], ['hc_riders', 'cav', 'stand'], ['cavalry', 'cav', 'stand'], ['hc_hearth', 'cap', 'stand']]],
  ];
  const yaw = Math.PI - 0.55;
  for (const [side, types] of rows) {
    types.forEach(([key, cls, pose], i) => {
      const mounted = cls === 'cap' || cls === 'cav';
      const gx = -27 + i * 9, gz = side === 0 ? 5.5 : -5.5, sp = mounted ? 1.9 : cls === 'skirm' ? 1.6 : 1.2;
      const n = mounted ? 2 : 3;
      for (let a = 0; a < n; a++) for (let b = 0; b < 2; b++) add(key, side, cls, pose, gx + (a - (n - 1) / 2) * sp, gz + b * (mounted ? 2.6 : 1.4), yaw);
      banner(side, cls, gx, gz + 4.2, 0.55);
    });
  }
  cam.target.set(0, H(0, 0) + 1, 0); cam.radius = 36; cam.beta = 1.12; cam.alpha = -Math.PI / 2 - 0.06;
} else {
  SIM.init({ seed });
  const S = SIM.S;
  // With v1=1, the left-hand line unit of each army is drawn as the faction's new infantry
  // (it keeps the sim's formation and head count), and the captains use their roster keys.
  const stand = new Map<Unit, string>();
  if (v1) for (const side of [0, 1] as const) {
    const line = (S.units as readonly Unit[]).filter(u => u.side === side && u.T.cls === 'inf');
    const left = line.reduce<Unit | null>((m, u) => (!m || (side === 0 ? u.mx < m.mx : u.mx > m.mx) ? u : m), null);
    if (left) stand.set(left, side === 0 ? 'rr_marine' : 'hc_torc');
  }
  const v1Key = (u: Unit): string => stand.get(u) ?? (v1 && u.T.cls === 'cap' ? (u.side === 0 ? 'rr_legate' : 'hc_hearth') : u.T.key);
  const T = shot === 'deploy' ? 0 : shot === 'advance' ? 24 : 62;
  if (T > 0) { SIM.setAI(0, true); SIM.start(); while (S.t < T && !S.over) SIM.step(SIM.DT); }
  for (const s of S.soldiers as readonly (Soldier & { rank?: number })[]) {
    if (!s.alive) continue;
    const u = s.u, alt = (u.form === 'testudo' || u.form === 'wall') && (s.rank ?? 0) > 0 && s.state !== 'rout';
    add(v1Key(u), s.side, u.T.cls, alt ? 'testudo' : 'stand', s.x, s.z, s.a);
  }
  const bs = Math.max(0.7, Math.min(4, (shot === 'mid' ? 60 : 115) / 110));
  // The sim has no cavalry yet (Sim #18, Render #19). Place one 24-rider block on each army's left
  // wing, beside its leftmost infantry unit and facing the same way, so the cavalry silhouette can
  // be judged at the real camera distance. Preview only: these riders do not move or fight.
  // With v1=1, the faction's own cavalry goes on the right wing as well.
  for (const side of [0, 1] as const) for (const wing of v1 ? [-1, 1] : [-1]) {
    const line = (S.units as readonly Unit[]).filter(u => u.side === side && u.T.cls === 'inf' && SIM.active(u));
    const outer = (side === 0) === (wing < 0);
    const ref = line.reduce<Unit | null>((m, u) => (!m || (outer ? u.mx < m.mx : u.mx > m.mx) ? u : m), null);
    const s0 = ref?.soldiers.find(x => x.alive);
    if (!ref || !s0) continue;
    const a = s0.a, fx = Math.sin(a), fz = Math.cos(a), rx = Math.cos(a), rz = -Math.sin(a);
    const files = 12, ranks = 2, sp = 2.4, rk = 3.2;
    const off = ((ref.T.files * ref.T.sp) / 2 + 10 + files * sp / 2) * -wing;
    const cx = ref.mx - rx * off, cz = ref.mz - rz * off;
    const key = wing < 0 ? 'cavalry' : side === 0 ? 'rr_horse' : 'hc_riders';
    for (let f = 0; f < files; f++) for (let r = 0; r < ranks; r++) {
      const lx = (f - (files - 1) / 2) * sp, lz = -r * rk;
      add(key, side, 'cav', 'stand', cx + rx * lx + fx * lz, cz + rz * lx + fz * lz, a);
    }
    banner(side, 'cav', cx, cz, bs);
  }
  for (const u of S.units as readonly Unit[]) {
    if (!SIM.active(u) || u.n <= 0) continue;
    let bx = u.mx, bz = u.mz, bd = 1e12;
    for (const s of u.soldiers) { if (!s.alive) continue; const d = (s.x - u.mx) ** 2 + (s.z - u.mz) ** 2; if (d < bd) { bd = d; bx = s.x; bz = s.z; } }
    banner(u.side, u.T.cls, bx, bz, bs);
  }
  if (shot === 'mid') {
    // Closer look at the River line from behind, about where a player zooms in to give orders.
    const mine = (S.units as readonly Unit[]).filter(u => u.side === 0 && u.T.key === 'heavy' && SIM.active(u));
    const x = mine.reduce((a, u) => a + u.mx, 0) / Math.max(1, mine.length), z = mine.reduce((a, u) => a + u.mz, 0) / Math.max(1, mine.length);
    cam.target.set(x, H(x, z) + 1, z + 25); cam.radius = 60; cam.beta = 1.08;
  }
}

const soldierTris: Record<string, number> = {};
for (const g of groups.values()) {
  const m = buildSoldierMesh(scene, style, g.key, g.side, { cls: g.cls, pose: g.pose });
  const buf = new Float32Array(g.xs.length * 16);
  g.xs.forEach(([x, z, a], i) => setY(buf, i * 16, x, H(x, z), z, a));
  m.thinInstanceSetBuffer('matrix', buf, 16, true);
  soldierTris[m.name] = m.getTotalIndices() / 3;
}
(window as unknown as { __soldierTris: Record<string, number> }).__soldierTris = soldierTris;

let frames = 0;
scene.executeWhenReady(() => {
  engine.runRenderLoop(() => {
    scene.render();
    if (++frames === 4) (window as unknown as { __ready: boolean }).__ready = true;
  });
});
(window as unknown as { __tris: () => number }).__tris = () => scene.getActiveIndices() / 3;
window.addEventListener('resize', () => engine.resize());
