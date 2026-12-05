// @ts-nocheck
// Battle view: Babylon.js scene, camera, touch input, HUD wiring. Owned by the Render / UI agent.
// Talks to the simulation only through the public API in src/sim/index.ts.
// Ported from the Battle Sandbox artifact; typing this file is tracked in its own issue.
import * as BABYLON from '@babylonjs/core';
import { SIM } from '../sim';
import { STYLES, buildSoldierMesh, drawUnitIcon } from './style';

const $ = id => document.getElementById(id);
if (typeof BABYLON === 'undefined') { $('ldMsg').textContent = 'The 3D engine could not load. Check your connection and reload.'; throw new Error('no babylon'); }
const H = SIM.H;
// Unit types this file has its own soldier mesh for. Other types are drawn by class (soldierMesh).
const MESH_KEYS = ['captain', 'heavy', 'warband', 'archer', 'skirm'];
// ?seed=123 replays a specific battle; otherwise each battle gets a fresh seed.
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
const newSeed = () => urlSeed || ((Math.random() * 4294967296) >>> 0);
let S = SIM.init({ seed: newSeed() });

// ---------- engine and scene ----------
const canvas = $('c');
let engine;
try { engine = new BABYLON.Engine(canvas, true, { stencil: false, antialias: true, preserveDrawingBuffer: true }, true); }
catch (e) { $('ldMsg').textContent = 'WebGL is not available on this device.'; throw e; }
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.75));
const scene = new BABYLON.Scene(engine);
const SKY = new BABYLON.Color3(0.67, 0.77, 0.87);
scene.clearColor = new BABYLON.Color4(SKY.r, SKY.g, SKY.b, 1);
scene.fogMode = BABYLON.Scene.FOGMODE_EXP2; scene.fogDensity = 0.0017; scene.fogColor = SKY;
scene.skipPointerMovePicking = true;

const cam = new BABYLON.ArcRotateCamera('cam', -Math.PI / 2, 1.12, 115, new BABYLON.Vector3(0, H(0, -95), -95), scene);
cam.lowerRadiusLimit = 10; cam.upperRadiusLimit = 520; cam.lowerBetaLimit = 0.2; cam.upperBetaLimit = 1.45;
cam.wheelDeltaPercentage = 0.012; cam.pinchDeltaPercentage = 0.004; cam.panningSensibility = 35;
cam.angularSensibilityX = 1100; cam.angularSensibilityY = 1100; cam.inertia = 0.82; cam.panningInertia = 0.82;
cam.mapPanning = true; cam.minZ = 0.4; cam.maxZ = 3000;
cam.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
cam.inputs.removeByType('ArcRotateCameraPointersInput');
cam.attachControl(canvas, true);

// ---------- camera control: 1 finger moves the map, 2 fingers rotate/tilt + pinch zoom ----------
const ptrs = new Map(); let lastMid = null, lastDist = 0, panVel = { x: 0, y: 0 }, fly = null;
const clampR = r => Math.max(cam.lowerRadiusLimit, Math.min(cam.upperRadiusLimit, r));
function pxScale() { const ref = cam.fovMode === BABYLON.Camera.FOVMODE_HORIZONTAL_FIXED ? canvas.clientWidth : canvas.clientHeight; return 2 * cam.radius * Math.tan(cam.fov / 2) / ref; }
function groundAt(cx, cy) {
  const rc = canvas.getBoundingClientRect(), r = scene.createPickingRay(cx - rc.left, cy - rc.top, BABYLON.Matrix.Identity(), cam);
  if (r.direction.y > -0.02) return null;
  const t = (cam.target.y - r.origin.y) / r.direction.y;
  return t > 0 && t < 1500 ? [r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t] : null;
}
function panBy(dx, dy, cx, cy) {
  // grab the ground under the finger so it stays under the finger
  if (cx !== undefined) {
    const a = groundAt(cx - dx, cy - dy), b = groundAt(cx, cy);
    if (a && b) { let mx = a[0] - b[0], mz = a[1] - b[1]; const m = Math.hypot(mx, mz), cap = pxScale() * Math.hypot(dx, dy) * 2.2; if (m > cap) { mx *= cap / m; mz *= cap / m; } cam.target.x += mx; cam.target.z += mz; return; }
  }
  const sc = pxScale(), fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha), k = 1 / Math.max(0.45, Math.cos(cam.beta));
  cam.target.x += (-fz * dx + fx * dy * k) * sc; cam.target.z += (fx * dx + fz * dy * k) * sc;
}
function rotBy(dx, dy) { cam.alpha -= dx * 0.006; cam.beta = Math.max(cam.lowerBetaLimit, Math.min(cam.upperBetaLimit, cam.beta - dy * 0.005)); }
canvas.addEventListener('pointerdown', e => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, type: e.pointerType, t: performance.now() });
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  fly = null; panVel.x = panVel.y = 0; lastMid = null;
});
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y, now = performance.now(), dt = Math.max(1, now - p.t) / 1000;
  p.x = e.clientX; p.y = e.clientY; p.t = now;
  if (ptrs.size === 1) {
    if (p.type === 'mouse' && p.b !== 0) rotBy(dx, dy);
    else { panBy(dx, dy, e.clientX, e.clientY); panVel.x = panVel.x * 0.6 + dx / dt * 0.4; panVel.y = panVel.y * 0.6 + dy / dt * 0.4; }
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(a.x - b.x, a.y - b.y);
    if (lastMid) { rotBy(mx - lastMid.x, my - lastMid.y); if (lastDist > 10 && d > 10) cam.radius = clampR(cam.radius * lastDist / d); }
    lastMid = { x: mx, y: my }; lastDist = d; panVel.x = panVel.y = 0;
  }
});
function ptrEnd(e) {
  const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId); lastMid = null;
  if (p && performance.now() - p.t > 80) panVel.x = panVel.y = 0;
  if (ptrs.size) panVel.x = panVel.y = 0;
}
canvas.addEventListener('pointerup', ptrEnd); canvas.addEventListener('pointercancel', ptrEnd);
function camInertia(dt) {
  if (!ptrs.size && (Math.abs(panVel.x) > 5 || Math.abs(panVel.y) > 5)) { panBy(panVel.x * dt * 0.7, panVel.y * dt * 0.7); const k = Math.exp(-dt * 6); panVel.x *= k; panVel.y *= k; }
}
function angD(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function flyTo(x, z, r, alpha, beta) {
  fly = { t: 0, d: 0.7, fx: cam.target.x, fz: cam.target.z, tx: x, tz: z, fr: cam.radius, tr: r === undefined ? cam.radius : r,
    fa: cam.alpha, ta: alpha === undefined ? cam.alpha : cam.alpha + angD(cam.alpha, alpha), fb: cam.beta, tb: beta === undefined ? cam.beta : beta };
  panVel.x = panVel.y = 0;
}
function flyStep(dt) {
  if (!fly) return;
  fly.t += dt; const p = Math.min(1, fly.t / fly.d), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
  cam.target.x = fly.fx + (fly.tx - fly.fx) * e; cam.target.z = fly.fz + (fly.tz - fly.fz) * e;
  cam.radius = fly.fr + (fly.tr - fly.fr) * e; cam.alpha = fly.fa + (fly.ta - fly.fa) * e; cam.beta = fly.fb + (fly.tb - fly.fb) * e;
  if (p >= 1) fly = null;
}
function focusUnits(us) {
  us = us.filter(u => SIM.active(u) && u.n > 0); if (!us.length) return;
  let x = 0, z = 0; for (const u of us) { x += u.mx; z += u.mz; } x /= us.length; z /= us.length;
  let spread = 0; for (const u of us) spread = Math.max(spread, Math.hypot(u.mx - x, u.mz - z));
  const a = us[0].a; // look from behind the (first) unit, the way it faces
  flyTo(x, z, Math.max(38, Math.min(260, spread * 2.2 + 38)), Math.atan2(-Math.cos(a), -Math.sin(a)), 1.1);
}

function fitFov() { const portrait = canvas.clientHeight > canvas.clientWidth; cam.fovMode = portrait ? BABYLON.Camera.FOVMODE_HORIZONTAL_FIXED : BABYLON.Camera.FOVMODE_VERTICAL_FIXED; cam.fov = portrait ? 1.25 : 0.85; }
fitFov();
canvas.addEventListener('contextmenu', e => e.preventDefault());

const hemi = new BABYLON.HemisphericLight('h', new BABYLON.Vector3(0.25, 1, 0.1), scene);
hemi.intensity = 0.72; hemi.groundColor = new BABYLON.Color3(0.38, 0.35, 0.3);
const sun = new BABYLON.DirectionalLight('s', new BABYLON.Vector3(-0.5, -1, 0.4), scene); sun.intensity = 0.8;

// ---------- terrain ----------
const ground = BABYLON.MeshBuilder.CreateGround('g', { width: 1500, height: 1500, subdivisions: 230, updatable: true }, scene);
{
  const pos = ground.getVerticesData(BABYLON.VertexBuffer.PositionKind), cols = new Float32Array(pos.length / 3 * 4);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], z = pos[i + 2], y = H(x, z); pos[i + 1] = y;
    const n = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.11 + Math.sin(x * 0.05));
    const dry = Math.max(0, Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.5) - 0.5) * 2;
    const j = i / 3 * 4;
    cols[j] = 0.33 + 0.07 * n + y * 0.004 + dry * 0.2; cols[j + 1] = 0.46 + 0.09 * n + y * 0.006 + dry * 0.07; cols[j + 2] = 0.2 + 0.03 * n + dry * 0.03; cols[j + 3] = 1;
  }
  ground.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos);
  ground.setVerticesData(BABYLON.VertexBuffer.ColorKind, cols);
  const nrm = []; BABYLON.VertexData.ComputeNormals(pos, ground.getIndices(), nrm);
  ground.updateVerticesData(BABYLON.VertexBuffer.NormalKind, nrm);
  ground.refreshBoundingInfo();
  const gm = new BABYLON.StandardMaterial('gm', scene); gm.specularColor = BABYLON.Color3.Black(); ground.material = gm;
}

// ---------- mesh helpers ----------
function paint(m, c) { const n = m.getTotalVertices(), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = c[0]; a[i * 4 + 1] = c[1]; a[i * 4 + 2] = c[2]; a[i * 4 + 3] = 1; } m.setVerticesData(BABYLON.VertexBuffer.ColorKind, a); return m; }
function box(w, h, d, x, y, z, c, rx = 0, rz = 0) { const m = BABYLON.MeshBuilder.CreateBox('', { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); return paint(m, c); }
function sph(di, x, y, z, c) { const m = BABYLON.MeshBuilder.CreateSphere('', { diameter: di, segments: 5 }, scene); m.position.set(x, y, z); return paint(m, c); }
function cyl(h, dt, db, x, y, z, c, rx = 0, rz = 0, t = 8) { const m = BABYLON.MeshBuilder.CreateCylinder('', { height: h, diameterTop: dt, diameterBottom: db, tessellation: t }, scene); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); return paint(m, c); }
function merge(parts) { const m = BABYLON.Mesh.MergeMeshes(parts, true, true); m.isPickable = false; m.alwaysSelectAsActiveMesh = true; return m; }

const vmat = new BABYLON.StandardMaterial('vm', scene); vmat.specularColor = new BABYLON.Color3(0.08, 0.08, 0.08);
const deadMat = new BABYLON.StandardMaterial('dm', scene); deadMat.diffuseColor = new BABYLON.Color3(0.62, 0.58, 0.55); deadMat.specularColor = BABYLON.Color3.Black();

const TEAM = [
  { tunic: [0.16, 0.3, 0.74], shield: [0.24, 0.42, 0.88], trim: [0.88, 0.76, 0.36], legs: [0.36, 0.27, 0.18] },
  { tunic: [0.7, 0.17, 0.12], shield: [0.58, 0.4, 0.22], trim: [0.92, 0.86, 0.7], legs: [0.4, 0.3, 0.17] },
];
const SKIN = [0.86, 0.68, 0.52], METAL = [0.66, 0.66, 0.68], WOOD = [0.4, 0.27, 0.15], BRONZE = [0.78, 0.6, 0.3];

function buildSoldier(type, side) {
  const t = TEAM[side], P = [];
  P.push(box(0.17, 0.8, 0.22, -0.1, 0.4, 0, t.legs), box(0.17, 0.8, 0.22, 0.1, 0.4, 0, t.legs));
  P.push(box(0.5, 0.66, 0.3, 0, 1.12, 0, t.tunic));
  P.push(box(0.12, 0.56, 0.13, -0.31, 1.12, 0.02, t.tunic), box(0.12, 0.56, 0.13, 0.31, 1.12, 0.05, t.tunic));
  P.push(sph(0.28, 0, 1.6, 0, SKIN));
  if (type === 'heavy') {
    P.push(box(0.54, 0.4, 0.34, 0, 1.24, 0, METAL));
    P.push(cyl(0.2, 0.2, 0.32, 0, 1.73, 0, METAL), box(0.05, 0.14, 0.32, 0, 1.88, 0, t.trim));
    P.push(box(0.64, 1.0, 0.08, -0.06, 1.02, 0.3, t.shield), sph(0.14, -0.06, 1.02, 0.35, BRONZE));
    P.push(box(0.05, 0.62, 0.05, 0.36, 1.08, 0.28, METAL, 1.0));
  } else if (type === 'warband') {
    P.push(sph(0.31, 0, 1.65, -0.04, [0.32, 0.2, 0.1]));
    P.push(cyl(0.06, 0.78, 0.78, -0.08, 1.05, 0.3, t.shield, Math.PI / 2, 0, 12), sph(0.12, -0.08, 1.05, 0.34, METAL));
    P.push(cyl(2.4, 0.04, 0.05, 0.33, 1.25, 0.15, WOOD, 0.18), cyl(0.25, 0.0, 0.09, 0.33, 2.44, 0.37, METAL, 0.18));
  } else if (type === 'archer') {
    P.push(cyl(0.12, 0.22, 0.3, 0, 1.72, 0, [0.42, 0.35, 0.22]));
    P.push(box(0.15, 0.55, 0.15, 0.12, 1.22, -0.22, WOOD, 0, 0.3));
    P.push(box(0.04, 1.35, 0.05, -0.36, 1.15, 0.14, [0.3, 0.2, 0.1]));
  } else if (type === 'heavyT') {
    // testudo pose: shield held flat overhead, arms up
    P.forEach(m => m.dispose()); P.length = 0;
    P.push(box(0.17, 0.8, 0.22, -0.1, 0.4, 0, t.legs), box(0.17, 0.8, 0.22, 0.1, 0.4, 0, t.legs));
    P.push(box(0.5, 0.66, 0.3, 0, 1.12, 0, t.tunic), box(0.54, 0.4, 0.34, 0, 1.24, 0, METAL));
    P.push(box(0.12, 0.6, 0.13, -0.24, 1.6, 0.02, t.tunic), box(0.12, 0.6, 0.13, 0.24, 1.6, 0.02, t.tunic));
    P.push(sph(0.28, 0, 1.6, 0, SKIN), cyl(0.2, 0.2, 0.32, 0, 1.73, 0, METAL));
    P.push(box(0.72, 0.08, 1.02, 0, 2.0, 0.05, t.shield), sph(0.14, 0, 2.05, 0.05, BRONZE));
  } else if (type === 'captain') {
    P.forEach(m => m.dispose()); P.length = 0;
    const HC = side ? [0.3, 0.21, 0.15] : [0.45, 0.3, 0.18], HD = [0.18, 0.13, 0.1];
    P.push(box(0.56, 0.62, 1.7, 0, 1.22, 0, HC));
    P.push(box(0.3, 0.8, 0.36, 0, 1.68, 0.78, HC, -0.6), box(0.26, 0.3, 0.62, 0, 2.0, 1.08, HC, 0.35));
    for (const [lx, lz] of [[-0.18, 0.62], [0.18, 0.62], [-0.18, -0.62], [0.18, -0.62]]) P.push(box(0.13, 0.95, 0.15, lx, 0.47, lz, HD));
    P.push(box(0.08, 0.62, 0.1, 0, 1.2, -0.92, HD, 0.45), box(0.62, 0.26, 0.74, 0, 1.5, 0, t.tunic));
    P.push(box(0.14, 0.5, 0.2, -0.32, 1.48, 0.06, t.legs), box(0.14, 0.5, 0.2, 0.32, 1.48, 0.06, t.legs));
    P.push(box(0.46, 0.6, 0.28, 0, 1.95, 0, METAL), box(0.5, 0.5, 0.06, 0, 1.92, -0.17, t.tunic));
    P.push(sph(0.27, 0, 2.42, 0, SKIN), cyl(0.2, 0.2, 0.3, 0, 2.54, 0, METAL), box(0.05, 0.16, 0.3, 0, 2.7, -0.02, t.trim));
    P.push(box(0.08, 0.72, 0.56, -0.34, 1.9, 0.08, t.shield));
    P.push(cyl(3.0, 0.04, 0.05, 0.33, 2.2, 0.55, WOOD, 1.2), cyl(0.3, 0, 0.09, 0.33, 2.73, 1.95, METAL, 1.2));
  } else {
    P.push(cyl(0.05, 0.5, 0.5, -0.27, 1.05, 0.22, t.shield, Math.PI / 2, 0, 10));
    P.push(box(0.03, 1.5, 0.03, 0.3, 1.25, 0.02, WOOD, -0.35), box(0.03, 1.5, 0.03, 0.36, 1.25, -0.04, WOOD, -0.3));
  }
  const m = merge(P); m.material = vmat; return m;
}
// Soldier mesh for any unit type. Line cavalry ('cav') uses the Art module's sandbox cavalry: the
// captain's horse and rider without his markings (no plume, cuirass, saddle cloth or levelled lance),
// carrying an upright spear instead. Other unknown types fall back to the mesh of their class.
// The ?style= switch is issue #20; until then this always uses the sandbox look.
function soldierMesh(tk, cls, side) {
  if (cls === 'cav') return buildSoldierMesh(scene, STYLES.sandbox, tk, side, { cls });
  if (MESH_KEYS.includes(tk)) return buildSoldier(tk, side);
  return buildSoldier(cls === 'cap' ? 'captain' : cls === 'archer' ? 'archer' : cls === 'skirm' ? 'skirm' : side === 0 ? 'heavy' : 'warband', side);
}

// ---------- trees ----------
{
  const tm = merge([cyl(2.2, 0.25, 0.4, 0, 1.1, 0, [0.35, 0.24, 0.14]), cyl(4.5, 0, 3.6, 0, 3.8, 0, [0.16, 0.33, 0.15], 0, 0, 7), cyl(3.4, 0, 2.6, 0, 5.6, 0, [0.2, 0.38, 0.17], 0, 0, 7)]);
  tm.material = vmat;
  const M = []; let tries = 0;
  while (M.length < 520 && tries < 20000) {
    tries++;
    const x = (Math.random() - 0.5) * 1300, z = (Math.random() - 0.5) * 1300;
    if (Math.abs(x) < 200 && Math.abs(z) < 215) continue;
    if (Math.sin(x * 0.019) * Math.cos(z * 0.023) + Math.sin(x * 0.007 + z * 0.006) * 0.6 < 0.15) continue;
    const s = 0.8 + Math.random() * 0.7;
    M.push(BABYLON.Matrix.Compose(new BABYLON.Vector3(s, s * (0.9 + Math.random() * 0.4), s), BABYLON.Quaternion.RotationYawPitchRoll(Math.random() * 6, 0, 0), new BABYLON.Vector3(x, H(x, z) - 0.2, z)));
  }
  const buf = new Float32Array(M.length * 16); M.forEach((m, i) => m.copyToArray(buf, i * 16));
  tm.thinInstanceSetBuffer('matrix', buf, 16, true);
}

// ---------- matrix writers ----------
function setY(b, o, x, y, z, a) { const c = Math.cos(a), s = Math.sin(a); b[o] = c; b[o + 1] = 0; b[o + 2] = -s; b[o + 3] = 0; b[o + 4] = 0; b[o + 5] = 1; b[o + 6] = 0; b[o + 7] = 0; b[o + 8] = s; b[o + 9] = 0; b[o + 10] = c; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1; }
function setYR(b, o, x, y, z, yaw, r) { const cy = Math.cos(yaw), sy = Math.sin(yaw), c = Math.cos(r), s = Math.sin(r); b[o] = c * cy; b[o + 1] = s; b[o + 2] = -c * sy; b[o + 3] = 0; b[o + 4] = -s * cy; b[o + 5] = c; b[o + 6] = s * sy; b[o + 7] = 0; b[o + 8] = sy; b[o + 9] = 0; b[o + 10] = cy; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1; }
function setYP(b, o, x, y, z, yaw, p) { const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(p), sp = Math.sin(p); b[o] = cy; b[o + 1] = 0; b[o + 2] = -sy; b[o + 3] = 0; b[o + 4] = sp * sy; b[o + 5] = cp; b[o + 6] = sp * cy; b[o + 7] = 0; b[o + 8] = cp * sy; b[o + 9] = -sp; b[o + 10] = cp * cy; b[o + 11] = 0; b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1; }

// ---------- projectiles ----------
function projMesh(len, th, cap, col) {
  const m = merge([box(th, th, len, 0, 0, 0, col), box(th * 4, th * 0.6, len * 0.15, 0, 0, -len * 0.42, [0.85, 0.85, 0.8])]);
  m.material = vmat; m._buf = new Float32Array(cap * 16); m._cap = cap; m.thinInstanceSetBuffer('matrix', m._buf, 16, false); m.thinInstanceCount = 0; m.isVisible = false; return m;
}
const flyM = [projMesh(0.85, 0.035, 2500, [0.25, 0.18, 0.1]), projMesh(1.6, 0.045, 600, [0.42, 0.3, 0.17])];
const stuckM = [projMesh(0.85, 0.035, 1800, [0.25, 0.18, 0.1]), projMesh(1.6, 0.045, 400, [0.42, 0.3, 0.17])];
const stuckN = [0, 0];

// ---------- armies ----------
let live = [], corpses = [], dying = [], banners = [];
function buildArmies() {
  for (const m of live) m.dispose(); for (const m of corpses) m.dispose();
  for (const b of banners) { b.tex.dispose(); b.mat.dispose(); b.root.dispose(); }
  live = []; corpses = []; dying = []; banners = [];
  // one live and one corpse mesh per unit type on the field, in the order types first appear
  const types = [...new Map(S.soldiers.map(s => [s.u.T.key, s.u.T])).values()];
  for (let side = 0; side < 2; side++) for (const T of types) {
    const tk = T.key, list = S.soldiers.filter(s => s.side === side && s.u.T.key === tk);
    if (!list.length) continue;
    const m = soldierMesh(tk, T.cls, side), dm = soldierMesh(tk, T.cls, side); dm.material = deadMat; // separate geometry: thin-instance buffers live on the geometry
    m._list = list; m._buf = new Float32Array(list.length * 16); m.thinInstanceSetBuffer('matrix', m._buf, 16, false);
    dm._buf = new Float32Array(list.length * 16); dm._n = 0; dm.thinInstanceSetBuffer('matrix', dm._buf, 16, false); dm.thinInstanceCount = 0; dm.isVisible = false;
    list.forEach(s => { s._dm = dm; s._alt = false; });
    if (tk === 'heavy') { const mt = buildSoldier('heavyT', side); mt._buf = new Float32Array(list.length * 16); mt.thinInstanceSetBuffer('matrix', mt._buf, 16, false); m._alt = mt; live.push(mt); mt._list = []; }
    live.push(m); corpses.push(dm);
  }
  for (const u of S.units) banners.push(makeBanner(u));
  for (let k = 0; k < 2; k++) { stuckN[k] = 0; stuckM[k].thinInstanceCount = 0; stuckM[k].isVisible = false; }
}

// ---------- banners ----------
const poleMat = new BABYLON.StandardMaterial('pole', scene); poleMat.diffuseColor = new BABYLON.Color3(0.35, 0.25, 0.15);
function makeBanner(u) {
  const root = new BABYLON.TransformNode('b' + u.id, scene);
  const pole = BABYLON.MeshBuilder.CreateCylinder('', { height: 5, diameter: 0.12, tessellation: 6 }, scene);
  pole.parent = root; pole.position.y = 2.5; pole.material = poleMat; pole.isPickable = false;
  const flag = BABYLON.MeshBuilder.CreatePlane('', { width: 2.8, height: 2 }, scene);
  flag.parent = root; flag.position.y = 5.6; flag.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  const tex = new BABYLON.DynamicTexture('', { width: 128, height: 92 }, scene, false); tex.hasAlpha = true;
  const mat = new BABYLON.StandardMaterial('', scene);
  mat.diffuseTexture = tex; mat.emissiveColor = BABYLON.Color3.White(); mat.disableLighting = true; mat.backFaceCulling = false; mat.useAlphaFromDiffuseTexture = true; mat.fogEnabled = false;
  flag.material = mat; flag.isPickable = true; flag.metadata = { unit: u };
  const b = { u, root, flag, tex, mat, key: '' }; drawBanner(b); return b;
}
function icon(ctx, cls, x, y, s) {
  if (cls === 'cav') { drawUnitIcon(ctx, cls, x, y, s); return; } // Art's horse head, the same shape as the card and minimap icon
  ctx.beginPath();
  if (cls === 'inf') { ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.moveTo(x - s * 0.6, y + s * 0.2); ctx.lineTo(x - s * 0.2, y + s * 0.6); ctx.moveTo(x + s * 0.6, y + s * 0.2); ctx.lineTo(x + s * 0.2, y + s * 0.6); }
  else if (cls === 'archer') { ctx.arc(x - s * 0.5, y, s * 1.05, -1.2, 1.2); ctx.moveTo(x - s * 0.5 + Math.cos(-1.2) * s * 1.05, y + Math.sin(-1.2) * s * 1.05); ctx.lineTo(x - s * 0.5 + Math.cos(1.2) * s * 1.05, y + Math.sin(1.2) * s * 1.05); ctx.moveTo(x - s * 0.6, y); ctx.lineTo(x + s * 1.1, y); ctx.moveTo(x + s * 0.7, y - s * 0.35); ctx.lineTo(x + s * 1.1, y); ctx.lineTo(x + s * 0.7, y + s * 0.35); }
  else if (cls === 'cap') { for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.45 : s * 1.15, an = -Math.PI / 2 + i * Math.PI / 5; i ? ctx.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r) : ctx.moveTo(x + Math.cos(an) * r, y + Math.sin(an) * r); } ctx.closePath(); }
  else { ctx.moveTo(x - s, y + s); ctx.lineTo(x + s * 0.7, y - s * 0.7); ctx.moveTo(x - s * 0.3, y + s * 1.1); ctx.lineTo(x + s * 1.1, y - s * 0.4); ctx.moveTo(x + s * 0.7, y - s * 0.7); ctx.lineTo(x + s, y - s); ctx.moveTo(x + s * 1.1, y - s * 0.4); ctx.lineTo(x + s * 1.35, y - s * 0.7); }
  ctx.stroke();
}
function drawBanner(b) {
  const u = b.u, isSel = sel.has(u), key = u.state + (isSel ? 's' : '');
  if (key === b.key) return; b.key = key;
  const ctx = b.tex.getContext(); ctx.clearRect(0, 0, 128, 92);
  const routing = u.state === 'routing';
  ctx.fillStyle = routing ? '#ece6d4' : (u.side === 0 ? '#2d58c8' : '#b52e22');
  ctx.beginPath(); ctx.moveTo(4, 4); ctx.lineTo(124, 4); ctx.lineTo(124, 70); ctx.lineTo(64, 88); ctx.lineTo(4, 70); ctx.closePath(); ctx.fill();
  ctx.lineWidth = isSel ? 8 : 3; ctx.strokeStyle = isSel ? '#ffd970' : 'rgba(20,16,10,.8)'; ctx.stroke();
  ctx.lineWidth = 6; ctx.strokeStyle = routing ? '#6b2a20' : '#f6efdc'; icon(ctx, u.T.cls, 64, 40, 18);
  b.tex.update();
}

// ---------- selection and orders ----------
const sel = new Set();
function mine() { return S.units.filter(u => u.side === 0); }
function selReady() { return [...sel].filter(u => u.state === 'ready'); }
function pickAt(px, py) {
  const pick = scene.pick(px, py, m => m.isPickable && m.isEnabled());
  if (!pick || !pick.hit) return {};
  const md = pick.pickedMesh.metadata;
  if (md && md.unit) return { unit: md.unit.state === 'ready' || md.unit.state === 'routing' ? md.unit : null };
  const p = pick.pickedPoint, v = cam.position.subtract(p);
  const q = v.y > 0.01 ? p.add(v.scale(1.0 / v.y)) : p;
  let best = null, bd = 2.4 * 2.4;
  for (const s of S.soldiers) {
    if (!s.alive) continue;
    const d = Math.min((s.x - p.x) ** 2 + (s.z - p.z) ** 2, (s.x - q.x) ** 2 + (s.z - q.z) ** 2);
    if (d < bd) { bd = d; best = s; }
  }
  return { unit: best ? best.u : null, point: p };
}
const marker = BABYLON.MeshBuilder.CreateTorus('mk', { diameter: 4, thickness: 0.35, tessellation: 24 }, scene);
const mkMat = new BABYLON.StandardMaterial('mkm', scene); mkMat.emissiveColor = new BABYLON.Color3(1, 0.85, 0.4); mkMat.disableLighting = true; mkMat.alpha = 0.85;
marker.material = mkMat; marker.isPickable = false; marker.setEnabled(false); let mkT = 0;
function showMarker(x, z, enemy) { marker.position.set(x, H(x, z) + 0.4, z); mkMat.emissiveColor = enemy ? new BABYLON.Color3(1, 0.3, 0.2) : new BABYLON.Color3(1, 0.85, 0.4); marker.setEnabled(true); mkT = 1.2; }

function handleTap(evt, dbl) {
  if (!S.started || $('startOv').classList.contains('hide') === false) return;
  const r = pickAt(scene.pointerX, scene.pointerY), right = evt.button === 2;
  if (r.unit && r.unit.side === 0 && !right && dbl) { sel.clear(); addSel(r.unit); refreshSel(); focusUnits([r.unit]); return; }
  if (r.unit && r.unit.side === 0 && !right) {
    if (evt.shiftKey || evt.ctrlKey || evt.metaKey) { sel.has(r.unit) ? delSel(r.unit) : addSel(r.unit); }
    else if (sel.has(r.unit) && [...sel].every(o => o === r.unit || (r.unit.group && o.group === r.unit.group))) sel.clear();
    else { sel.clear(); addSel(r.unit); }
    refreshSel(); return;
  }
  const us = selReady();
  if (!us.length) { if (r.unit) toast(`${r.unit.name}: ${r.unit.n} men, ${r.unit.mlabel}`); return; }
  if (r.unit && r.unit.side === 1) { SIM.orderAttack(us, r.unit); showMarker(r.unit.mx, r.unit.mz, true); toast(`Attack ${r.unit.name}`); return; }
  if (r.point) { SIM.orderMove(us, r.point.x, r.point.z, dbl); showMarker(r.point.x, r.point.z, false); }
}
scene.onPointerObservable.add(pi => {
  if (pi.type === BABYLON.PointerEventTypes.POINTERTAP) handleTap(pi.event, false);
  else if (pi.type === BABYLON.PointerEventTypes.POINTERDOUBLETAP) handleTap(pi.event, true);
});

// ---------- HUD ----------
// Icon outlines in a 32 x 32 box, shared by the unit cards (SVG) and the minimap (Path2D).
// The general is a five-pointed star. Line cavalry is a horse head in profile over a ground bar,
// the same shape as Art's banner icon (drawUnitIcon in src/render/style/banner.ts).
const STAR_D = 'M16 4l3.5 7.5 8 .9-6 5.5 1.7 8-7.2-4.2-7.2 4.2 1.7-8-6-5.5 8-.9z';
const HORSE_D = 'M9.4 27L11.6 13.8L17.1 5L20.4 8.3L27 14.9L23.7 17.6L18.8 14.4L19.9 27M5 27H27';
const ICONS = {
  inf: '<svg viewBox="0 0 32 32"><path d="M7 7l18 18M25 7L7 25M9 19l4 4M23 19l-4 4"/></svg>',
  archer: '<svg viewBox="0 0 32 32"><path d="M11 5a14 14 0 0 1 0 22M11 5v22M8 16h19M23 12l4 4-4 4"/></svg>',
  skirm: '<svg viewBox="0 0 32 32"><path d="M6 25L24 7M11 28L28 11M24 7l3-3M28 11l2-3"/></svg>',
  cav: `<svg viewBox="0 0 32 32"><path d="${HORSE_D}" stroke-linejoin="round"/></svg>`,
  cap: `<svg viewBox="0 0 32 32"><path d="${STAR_D}"/></svg>`,
};
function buildCards() {
  $('cards').innerHTML = mine().map(u => `<div class="card" data-id="${u.id}" role="button" tabindex="0"><span class="gb"></span><div class="ic">${ICONS[u.T.cls] || ''}</div><div class="nm"></div><div class="ct"></div><div class="ml"></div><div class="bar mo"><i></i></div>${u.T.mis ? '<div class="bar am"><i></i></div>' : ''}</div>`).join('');
  for (const el of $('cards').children) {
    const u = S.units[+el.dataset.id]; el.querySelector('.nm').textContent = u.name; el._u = u;
    el.addEventListener('click', () => {
      if (!SIM.active(u)) return; const now = performance.now();
      if (el._lt && now - el._lt < 450) { el._lt = 0; addSel(u); refreshSel(); focusUnits([u]); return; }
      el._lt = now; sel.has(u) ? delSel(u) : addSel(u); refreshSel();
    });
  }
}
function addSel(u) { if (u.group) { for (const o of S.units) if (o.group === u.group && SIM.active(o)) sel.add(o); } else sel.add(u); }
function delSel(u) { if (u.group) { for (const o of S.units) if (o.group === u.group) sel.delete(o); } else sel.delete(u); }
function show(id, on) { $(id).hidden = !on; }
function refreshSel() {
  for (const u of [...sel]) if (!SIM.active(u)) sel.delete(u);
  for (const el of $('cards').children) el.classList.toggle('sel', sel.has(el._u));
  const us = selReady(), has = us.length > 0, mis = us.filter(u => u.T.mis), hv = us.filter(u => u.T.special === 'testudo'), wb = us.filter(u => u.T.special === 'wall');
  const ln = us.filter(u => u.T.cls !== 'cap');
  for (const id of ['oHalt', 'oRun', 'oGuard', 'oWide', 'oDeep', 'oTL', 'oTR', 'oNone', 'oFocus']) show(id, has);
  show('oLoose', ln.length > 0); show('oTest', hv.length > 0); show('oWall', wb.length > 0);
  show('oFire', mis.length > 0); show('oSkirm', mis.length > 0);
  show('oForm', us.length >= 2);
  const grouped = has && us[0].group && us.every(u => u.group === us[0].group);
  show('oGroup', us.length >= 2 || grouped); $('oGroup').textContent = grouped ? 'Ungroup' : 'Group';
  $('oRun').classList.toggle('on', has && us.every(u => u.runToggle));
  $('oGuard').classList.toggle('on', has && us.every(u => u.guard));
  $('oLoose').classList.toggle('on', ln.length > 0 && ln.every(u => u.loose && u.form === 'normal'));
  $('oTest').classList.toggle('on', hv.length > 0 && hv.every(u => u.form === 'testudo'));
  $('oWall').classList.toggle('on', wb.length > 0 && wb.every(u => u.form === 'wall'));
  $('oFire').classList.toggle('on', mis.length > 0 && mis.every(u => u.fireAtWill));
  $('oSkirm').classList.toggle('on', mis.length > 0 && mis.every(u => u.skirmish));
  $('oAuto').classList.toggle('on', S.aiSides[0]);
  if (us.length < 2) $('fmenu').classList.add('hide');
  refreshRally();
}
function refreshRally() {
  const cu = S.captain[0], alive = cu && cu.state === 'ready' && !S.capDead[0];
  show('oRally', !!alive);
  const cd = Math.ceil(S.rallyCd[0]);
  $('oRally').disabled = cd > 0; $('oRally').textContent = cd > 0 ? 'Rally ' + cd + 's' : 'Rally';
}
$('oHalt').onclick = () => SIM.orderHalt(selReady());
$('oRun').onclick = () => { const us = selReady(); SIM.setRun(us, !us.every(u => u.runToggle)); refreshSel(); };
$('oGuard').onclick = () => { const us = selReady(); SIM.setGuard(us, !us.every(u => u.guard)); refreshSel(); };
$('oLoose').onclick = () => { const us = selReady().filter(u => u.T.cls !== 'cap'); SIM.setLoose(us, !us.every(u => u.loose && u.form === 'normal')); refreshSel(); };
$('oTest').onclick = () => { const us = selReady().filter(u => u.T.special === 'testudo'); SIM.setSpecial(us, !us.every(u => u.form === 'testudo')); refreshSel(); };
$('oWall').onclick = () => { const us = selReady().filter(u => u.T.special === 'wall'); SIM.setSpecial(us, !us.every(u => u.form === 'wall')); refreshSel(); };
$('oFire').onclick = () => { const us = selReady().filter(u => u.T.mis); SIM.setFire(us, !us.every(u => u.fireAtWill)); refreshSel(); };
$('oSkirm').onclick = () => { const us = selReady().filter(u => u.T.mis); SIM.setSkirm(us, !us.every(u => u.skirmish)); refreshSel(); };
$('oRally').onclick = () => { SIM.captainRally(0); refreshRally(); };
$('oWide').onclick = () => SIM.setWidth(selReady(), 4);
$('oDeep').onclick = () => SIM.setWidth(selReady(), -4);
$('oTL').onclick = () => SIM.turnUnits(selReady(), -Math.PI / 4);
$('oTR').onclick = () => SIM.turnUnits(selReady(), Math.PI / 4);
$('oForm').onclick = () => $('fmenu').classList.toggle('hide');
$('fClose').onclick = () => $('fmenu').classList.add('hide');
for (const b of document.querySelectorAll('[data-pre]')) b.onclick = () => { SIM.applyPreset(selReady(), b.dataset.pre); $('fmenu').classList.add('hide'); toast(b.textContent); };
$('oGroup').onclick = () => { const g = SIM.setGroup(selReady()); toast(g ? 'Grouped: they now move together' : 'Ungrouped'); refreshSel(); updateHUD(); };
$('oAll').onclick = () => { sel.clear(); mine().filter(u => u.state === 'ready').forEach(u => sel.add(u)); refreshSel(); };
$('oNone').onclick = () => { sel.clear(); refreshSel(); };
$('oFocus').onclick = () => focusUnits(selReady().length ? selReady() : [...sel]);
$('oAuto').onclick = () => { SIM.setAI(0, !S.aiSides[0]); refreshSel(); toast(S.aiSides[0] ? 'The AI now commands your army' : 'You have command'); };

let speed = 1;
for (const b of document.querySelectorAll('[data-sp]')) b.onclick = () => setSpeed(+b.dataset.sp);
function setSpeed(v) { speed = v; for (const b of document.querySelectorAll('[data-sp]')) b.classList.toggle('on', +b.dataset.sp === v); }

let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.style.opacity = 1; toastT = 2.2; }
let evIdx = 0;
function pushLog() {
  while (evIdx < S.events.length) {
    const e = S.events[evIdx++], d = document.createElement('div');
    d.className = 's' + (e.side < 0 ? 0 : e.side) + (e.kind ? ' ' + e.kind : ''); d.textContent = e.text; $('log').prepend(d);
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 700); }, 4200);
    while ($('log').children.length > 4) $('log').lastChild.remove();
  }
}
function fmt(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + String(s).padStart(2, '0'); }
function updateHUD() {
  let sb = 0, sr = 0, nb = 0, nr = 0;
  for (const u of S.units) { if (u.state === 'ready') { if (u.side === 0) sb += u.n * u.T.val; else sr += u.n * u.T.val; } if (u.side === 0) nb += u.n; else nr += u.n; }
  const tot = sb + sr || 1, mt = nb + nr || 1;
  $('bBar').style.width = (sb / tot * 100) + '%'; $('rBar').style.width = (sr / tot * 100) + '%';
  $('bMen').style.width = (nb / mt * 100) + '%'; $('rMen').style.width = (nr / mt * 100) + '%';
  if (!S.str0) S.str0 = [0, 1].map(sd => S.units.filter(u => u.side === sd).reduce((a, u) => a + u.start * u.T.val, 0));
  $('bS').textContent = Math.round(sb / S.str0[0] * 100) + '%'; $('rS').textContent = Math.round(sr / S.str0[1] * 100) + '%';
  $('bN').textContent = nb; $('rN').textContent = nr; $('clock').textContent = fmt(S.t);
  for (const el of $('cards').children) {
    const u = el._u, T = u.T;
    el.querySelector('.ct').textContent = u.n + '/' + u.start;
    el.querySelector('.ml').textContent = u.mlabel;
    el.querySelector('.mo i').style.width = (u.state === 'ready' ? Math.max(4, Math.min(100, u.morale / T.mor * 100)) : u.state === 'routing' ? 100 : 0) + '%';
    if (T.mis) el.querySelector('.am i').style.width = (u.n ? SIM.unitAmmo(u) / (u.n * T.mis.ammo) * 100 : 0) + '%';
    el.querySelector('.gb').textContent = u.group ? 'G' + u.group : ''; el.classList.toggle('insp', !!u.inspired && u.state === 'ready');
    el.classList.toggle('wav', u.mlabel === 'Wavering'); el.classList.toggle('rout', u.state === 'routing'); el.classList.toggle('dead', !SIM.active(u));
  }
  pushLog(); refreshRally();
}

// ---------- overlays ----------
function showStart() { $('startOv').classList.remove('hide'); }
$('bBegin').onclick = () => begin(false);
$('bWatch').onclick = () => begin(true);
function begin(auto) { SIM.setAI(0, auto); SIM.start(); $('startOv').classList.add('hide'); setSpeed(1); refreshSel(); toast(auto ? 'Watching the AI fight' : 'Select a unit, then tap where it should go'); }
let endShown = false, overAt = -1;
function verdict() {
  const loss = sd => S.units.filter(u => u.side === sd).reduce((a, u) => a + u.killed, 0);
  const start = sd => S.units.filter(u => u.side === sd).reduce((a, u) => a + u.start, 0);
  const lb = loss(0) / start(0), lr = loss(1) / start(1);
  if (S.winner === 0) return lb < 0.15 && lr > 0.35 ? 'Heroic Victory' : lr > lb * 1.5 ? 'Clear Victory' : lr > lb * 0.9 ? 'Close Victory' : 'Pyrrhic Victory';
  if (S.winner === 1) return lb > 0.6 ? 'Crushing Defeat' : lb > lr * 1.5 ? 'Clear Defeat' : 'Narrow Defeat';
  return 'Mutual Ruin';
}
function table(side) {
  const us = S.units.filter(u => u.side === side);
  const row = (n, a, b, c, d, e) => `<tr><td>${n}</td><td>${a}</td><td>${b}</td><td>${c}</td><td>${d}</td><td>${e}</td></tr>`;
  const sum = k => us.reduce((a, u) => a + u[k], 0);
  return `<h2 style="color:${side ? '#ffaa9e' : '#9db8ff'}">${SIM.ARMIES[side].name}</h2><table><thead><tr><th>Unit</th><th>Start</th><th>Killed</th><th>Fled</th><th>Left</th><th>Kills</th></tr></thead><tbody>`
    + us.map(u => row(u.name, u.start, u.killed, u.fled, u.n, u.kills)).join('')
    + `<tr class="tot"><td>Total</td><td>${sum('start')}</td><td>${sum('killed')}</td><td>${sum('fled')}</td><td>${sum('n')}</td><td>${sum('kills')}</td></tr></tbody></table>`;
}
function showEnd() {
  endShown = true;
  $('eTitle').textContent = verdict();
  $('eSub').textContent = (S.winner === 0 ? 'The clans are broken and flee the field.' : S.winner === 1 ? 'Your army has broken.' : 'Neither army holds the field.') + ' Battle time ' + fmt(S.t) + '.';
  $('eTables').innerHTML = table(0) + table(1);
  $('endOv').classList.remove('hide');
}
$('bKeep').onclick = () => $('endOv').classList.add('hide');
$('bAgain').onclick = () => { $('endOv').classList.add('hide'); restart(); };
$('restart').onclick = () => restart();
function restart() {
  S = SIM.init({ seed: newSeed() }); sel.clear(); evIdx = 0; endShown = false; overAt = -1; $('log').innerHTML = '';
  buildArmies(); buildCards(); refreshSel(); updateHUD(); setSpeed(1);
  cam.target.set(0, H(0, -95), -95); cam.alpha = -Math.PI / 2; cam.beta = 1.12; cam.radius = 115;
  showStart();
}

// ---------- keyboard ----------
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') { setSpeed(speed ? 0 : 1); e.preventDefault(); }
  if (e.key === 'Escape') { sel.clear(); refreshSel(); $('mmOv').classList.add('hide'); }
  if (e.key.toLowerCase() === 'f' && sel.size) focusUnits([...sel]);
  if (e.key.toLowerCase() === 'g' && selReady().length) $('oGroup').click();
  if (e.key.toLowerCase() === 'r') SIM.captainRally(0);
  if (e.key.toLowerCase() === 'm') $('mmOv').classList.toggle('hide');
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
function keyPan(dt) {
  let f = 0, r = 0;
  if (keys.w || keys.arrowup) f++; if (keys.s || keys.arrowdown) f--; if (keys.d || keys.arrowright) r++; if (keys.a || keys.arrowleft) r--;
  if (keys.q) cam.alpha += dt * 1.2; if (keys.e) cam.alpha -= dt * 1.2;
  if (!f && !r) return;
  const fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha), sp = dt * (30 + cam.radius * 0.9);
  cam.target.x += (fx * f + fz * r) * sp; cam.target.z += (fz * f - fx * r) * sp;
}


// ---------- minimap ----------
const ME = SIM.HALF + 20, tCache = {};
function terrainImg(n) {
  if (tCache[n]) return tCache[n];
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -ME + (i + 0.5) / n * 2 * ME, z = ME - (j + 0.5) / n * 2 * ME, h = H(x, z);
    const sh = Math.max(0.62, Math.min(1.35, 1 + ((H(x - 3, z) - H(x + 3, z)) + (H(x, z + 3) - H(x, z - 3))) * 0.09));
    const o = (j * n + i) * 4;
    d[o] = (78 + h * 2.2) * sh; d[o + 1] = (112 + h * 3) * sh; d[o + 2] = (58 + h) * sh; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); tCache[n] = c; return c;
}
const toMap = (x, z, W) => [(x + ME) / (2 * ME) * W, (ME - z) / (2 * ME) * W];
let foot = null;
function footprint() {
  const w = canvas.clientWidth, h = canvas.clientHeight, ty = cam.target.y, pts = [];
  for (const [sx, sy] of [[0, h * 0.08], [w, h * 0.08], [w, h], [0, h]]) {
    const r = scene.createPickingRay(sx, sy, BABYLON.Matrix.Identity(), cam);
    let t = r.direction.y < -0.002 ? (ty - r.origin.y) / r.direction.y : 1200; t = Math.min(t, 1200);
    pts.push([r.origin.x + r.direction.x * t, r.origin.z + r.direction.z * t]);
  }
  foot = pts;
}
function drawMap(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(cv.clientWidth * dpr);
  if (!W) return;
  if (cv.width !== W) { cv.width = W; cv.height = W; }
  const g = cv.getContext('2d');
  g.drawImage(terrainImg(Math.min(512, W)), 0, 0, W, W);
  const [ex0, ez0] = toMap(-SIM.HALF, SIM.HALF, W), [ex1, ez1] = toMap(SIM.HALF, -SIM.HALF, W);
  g.strokeStyle = 'rgba(20,16,10,.45)'; g.lineWidth = Math.max(1, W / 200); g.setLineDash([W / 60, W / 80]); g.strokeRect(ex0, ez0, ex1 - ex0, ez1 - ez0); g.setLineDash([]);
  const k = Math.max(1.2, W / 170);
  for (const s of S.soldiers) {
    if (!s.alive) continue;
    const [px, py] = toMap(s.x, s.z, W);
    g.fillStyle = sel.has(s.u) ? '#ffd970' : s.state === 'rout' ? (s.side ? '#ffc2b8' : '#c9d6ff') : (s.side ? '#ff4a35' : '#4f7dff');
    g.fillRect(px - k / 2, py - k / 2, k, k);
  }
  if (foot) {
    g.beginPath(); foot.forEach(([x, z], i) => { const [px, py] = toMap(x, z, W); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(1.2, W / 140); g.stroke();
  }
  mapGlyphs(g, W);
}
// Mounted units get an icon on the map so the general (star) and line cavalry (horse head) can be
// found at a glance: light fill in the side's tint, dark halo, gold when selected.
let glyphs = null;
function mapGlyphs(g, W) {
  if (!glyphs) glyphs = { cap: new Path2D(STAR_D), cav: new Path2D(HORSE_D) };
  const sc = Math.min(1.1, Math.max(0.6, W / 330)); // about 8 CSS px on the phone minimap, 12 on the full map
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const u of S.units) {
    const p = glyphs[u.T.cls]; if (!p || !SIM.active(u) || u.n <= 0) continue;
    const [px, py] = toMap(u.mx, u.mz, W), col = sel.has(u) ? '#ffd970' : u.side ? '#ffd6ce' : '#dce6ff';
    g.save(); g.translate(px, py); g.scale(sc, sc); g.translate(-16, -16);
    g.strokeStyle = 'rgba(20,16,10,.9)'; g.lineWidth = 6; g.stroke(p);
    g.fillStyle = col; g.fill(p); g.strokeStyle = col; g.lineWidth = 2.2; g.stroke(p);
    g.restore();
  }
}
function mapTap(cv, e, close) {
  const r = cv.getBoundingClientRect(), x = -ME + (e.clientX - r.left) / r.width * 2 * ME, z = ME - (e.clientY - r.top) / r.height * 2 * ME;
  flyTo(Math.max(-SIM.HALF, Math.min(SIM.HALF, x)), Math.max(-SIM.HALF, Math.min(SIM.HALF, z)));
  if (close) $('mmOv').classList.add('hide');
}
$('mmc').addEventListener('pointerdown', e => { e.stopPropagation(); mapTap($('mmc'), e, false); });
$('mmBigC').addEventListener('pointerdown', e => { e.stopPropagation(); mapTap($('mmBigC'), e, true); });
$('mmBig').onclick = () => { $('mmOv').classList.remove('hide'); drawMap($('mmBigC')); };
$('mmClose').onclick = () => $('mmOv').classList.add('hide');
$('mmOv').addEventListener('pointerdown', e => { if (e.target === $('mmOv')) $('mmOv').classList.add('hide'); });
function placeMM() { $('mm').style.bottom = ($('bottom').offsetHeight + 6) + 'px'; }
let mmT = 0;
function mapTick(dt) {
  mmT -= dt; if (mmT > 0) return; mmT = 0.12;
  footprint(); drawMap($('mmc'));
  if (!$('mmOv').classList.contains('hide')) drawMap($('mmBigC'));
}

// ---------- per-frame render ----------
function renderFrame(dt) {
  const t = S.t;
  for (const m of live) {
    const list = m._list; if (!list.length) continue;
    const alt = m._alt, ab = alt ? alt._buf : null;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], o = i * 16;
      if (!s.alive) { if (!s._z) { m._buf.fill(0, o, o + 16); if (ab) ab.fill(0, o, o + 16); s._z = true; } continue; }
      const useAlt = !!ab && s.u.form === 'testudo' && s.rank > 0 && s.state !== 'rout';
      if (useAlt !== s._alt) { (useAlt ? m._buf : ab).fill(0, o, o + 16); s._alt = useAlt; }
      const b = useAlt ? ab : m._buf;
      const sp = Math.hypot(s.vx, s.vz), mt = s.u.T.mounted;
      const y = H(s.x, s.z) + (sp > 0.4 ? Math.abs(Math.sin(t * (sp > 3.2 ? (mt ? 9 : 13) : 8) + s.phase)) * (mt ? 0.16 : 0.09) : 0);
      const l = s.lunge * (mt ? 0.5 : 0.32);
      setY(b, o, s.x + Math.sin(s.a) * l, y, s.z + Math.cos(s.a) * l, s.a);
    }
    m.thinInstanceBufferUpdated('matrix'); if (alt) alt.thinInstanceBufferUpdated('matrix');
  }
  // new dead
  for (const s of S.dead) {
    if (s.fled || !s._dm) continue;
    const dm = s._dm, idx = dm._n++;
    dying.push({ s, dm, idx, t0: t, x: s.x, z: s.z, a: s.a, dir: s.dieDir, mt: !!s.u.T.mounted });
    dm.thinInstanceCount = dm._n; dm.isVisible = true;
  }
  S.dead.length = 0;
  const touched = new Set();
  for (let i = dying.length - 1; i >= 0; i--) {
    const d = dying[i], p = Math.min(1, (t - d.t0) / 0.5), e = p * p;
    if (d.mt) setYR(d.dm._buf, d.idx * 16, d.x, H(d.x, d.z) + 0.3 * e, d.z, d.a, d.dir * Math.PI / 2 * e);
    else setYP(d.dm._buf, d.idx * 16, d.x, H(d.x, d.z) + 0.16 * e, d.z, d.a, d.dir * Math.PI / 2 * e);
    touched.add(d.dm);
    if (p >= 1) dying.splice(i, 1);
  }
  for (const dm of touched) dm.thinInstanceBufferUpdated('matrix');
  // projectiles in flight
  const cnt = [0, 0];
  for (const p of S.proj) {
    const m = flyM[p.kind]; if (cnt[p.kind] >= m._cap) continue;
    const hv = Math.hypot(p.vx, p.vz);
    setYP(m._buf, cnt[p.kind]++ * 16, p.x, p.y, p.z, Math.atan2(p.vx, p.vz), -Math.atan2(p.vy, hv));
  }
  for (let k = 0; k < 2; k++) { flyM[k].thinInstanceCount = cnt[k]; flyM[k].isVisible = cnt[k] > 0; if (cnt[k]) flyM[k].thinInstanceBufferUpdated('matrix'); }
  // stuck arrows
  if (S.newStuck.length) {
    for (const a of S.newStuck) {
      const m = stuckM[a.kind], i = stuckN[a.kind] % m._cap; stuckN[a.kind]++;
      const L = a.kind ? 0.5 : 0.3;
      setYP(m._buf, i * 16, a.x - Math.sin(a.yaw) * Math.cos(a.pitch) * L, a.y + Math.sin(a.pitch) * L, a.z - Math.cos(a.yaw) * Math.cos(a.pitch) * L, a.yaw, a.pitch);
    }
    S.newStuck.length = 0;
    for (let k = 0; k < 2; k++) { const n = Math.min(stuckN[k], stuckM[k]._cap); stuckM[k].thinInstanceCount = n; stuckM[k].isVisible = n > 0; if (n) stuckM[k].thinInstanceBufferUpdated('matrix'); }
  }
  // banners
  const bs = Math.max(0.7, Math.min(4, cam.radius / 110));
  for (const b of banners) {
    const u = b.u, on = SIM.active(u) && u.n > 0;
    b.root.setEnabled(on); if (!on) continue;
    let bx = u.mx, bz = u.mz, bd = 1e12; for (const s of u.soldiers) { if (!s.alive) continue; const d = (s.x - u.mx) ** 2 + (s.z - u.mz) ** 2; if (d < bd) { bd = d; bx = s.x; bz = s.z; } }
    b.root.position.set(bx, H(bx, bz) + 0.5, bz); b.root.scaling.setAll(bs);
    drawBanner(b);
  }
  if (mkT > 0) { mkT -= dt; marker.scaling.setAll(1 + (1.2 - mkT) * 0.6); mkMat.alpha = Math.max(0, mkT / 1.2); if (mkT <= 0) marker.setEnabled(false); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
}

// ---------- main loop ----------
let acc = 0, hudT = 0;
scene.onBeforeRenderObservable.add(() => {
  const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
  if (S.started && speed > 0) {
    acc += dt * speed; let k = 0;
    while (acc >= SIM.DT && k < 10) { SIM.step(SIM.DT); acc -= SIM.DT; k++; }
    if (k >= 10) acc = 0;
  }
  keyPan(dt); camInertia(dt); flyStep(dt);
  cam.target.x = Math.max(-600, Math.min(600, cam.target.x)); cam.target.z = Math.max(-600, Math.min(600, cam.target.z));
  cam.target.y = H(cam.target.x, cam.target.z) + 1;
  renderFrame(dt);
  hudT -= dt; if (hudT <= 0) { hudT = 0.2; updateHUD(); placeMM(); }
  mapTick(dt);
  if (S.over && !endShown) { if (overAt < 0) overAt = S.t; if (S.t - overAt > 3 || speed === 0) showEnd(); }
});
buildArmies(); buildCards(); refreshSel(); updateHUD();
engine.runRenderLoop(() => scene.render());
window.addEventListener('resize', () => { engine.resize(); fitFov(); placeMM(); });
$('loading').remove(); showStart();
window.__battle = { get S() { return S; }, scene, cam, SIM, setSpeed, begin };
