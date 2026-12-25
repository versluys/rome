// Battlefield viewer (spiral 6, issue #218), opened with ?view=field&f=<id>. It shows the real ground of
// each likely battlefield with the proposed battle square and where the two armies would stand, so Eric
// can judge whether it reads as a place to fight. It is a review page: no battle runs here yet (Phase 4).
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Scene } from '@babylonjs/core/scene';
import type { BattlefieldRecord, BattlefieldsFile } from '../../shared/hexmap';
import { joinTips, markHtml } from '../../ui/tip';
import { oakShape, pineShape } from '../map/layers/trees';
import { decodeGreyPng } from '../map/png16';
import { addRibbon, resample, type Ribbon, type Row } from '../map/ribbon';
import { battleBox, boxFacts, fieldGround, fieldTrees, heightAt, paintField, type FieldGround } from './ground';

const urls = import.meta.glob('../../../data/hex/battlefields/*.{png,json}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const urlOf = (name: string) => { const k = Object.keys(urls).find(u => u.endsWith(`/${name}`)); if (!k) throw new Error(`no file ${name}`); return urls[k]!; };
const AREA: Record<BattlefieldRecord['area'], string> = { bakersfield: 'Bakersfield', 'san-fernando': 'San Fernando Valley', cajon: 'Cajon Pass and Wrightwood', 'shasta-redding': 'Shasta and Redding', yuba: 'Yuba (story draft)' };
const SIDES = ['#3f6fd0', '#d9a520'], SKY = '#b9cbd6';
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const compass = (deg: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8]!;

const CSS = `
body.fieldview>*:not(#fieldRoot):not(#tip):not(style):not(script){display:none!important}
#fieldRoot{position:fixed;inset:0;background:${SKY};font:14px/1.4 system-ui,sans-serif;color:var(--ink,#e8dcc0)}
#fieldRoot canvas{position:absolute;inset:0;width:100%;height:100%;outline:none;touch-action:none}
#fieldRoot .fbar{position:absolute;top:max(8px,env(safe-area-inset-top));left:max(8px,env(safe-area-inset-left));display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:6px 8px;max-width:calc(100% - 16px)}
#fieldRoot select{min-height:44px;max-width:300px;padding:0 8px;font:600 14px system-ui,sans-serif;color:#f3e6c4;background:#2a2f27;border:1px solid var(--bronze,#8a6a3a);border-radius:6px}
#fieldRoot .fbar a{color:var(--mute);margin:0 6px}
#fieldRoot .finfo{position:absolute;left:max(8px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));width:320px;padding:10px 12px;max-height:55%;overflow-y:auto}
#fieldRoot .finfo h2{font:600 17px/1.2 "Cinzel",serif;color:var(--bronze2);margin:0 0 2px}
#fieldRoot .finfo p{margin:6px 0 0}
#fieldRoot .finfo h2{display:flex;align-items:center;justify-content:space-between;gap:12px}
#fieldRoot .finfo .sub{color:var(--mute);font-size:12px}
#fieldRoot .fnorth{position:absolute;right:max(14px,env(safe-area-inset-right));top:max(14px,env(safe-area-inset-top));width:44px;height:44px;border-radius:50%;background:#1d221bcc;border:1px solid #8a6a3a;font:700 13px/18px "Cinzel",serif;text-align:center;color:#f3e6c4}
#fieldRoot .fnorth::after{content:"";position:absolute;left:18px;top:18px;border:4px solid transparent;border-top:0;border-bottom:18px solid #ffcf5a}
#fieldRoot .flag{position:absolute;left:0;top:0;padding:1px 7px;font:700 12px/18px system-ui,sans-serif;color:#fff;border-radius:3px;white-space:nowrap;pointer-events:none;box-shadow:0 1px 4px #0008}
#fieldRoot .fload{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:10px 16px}
#fieldRoot [hidden]{display:none!important}
@media (max-height:500px){#fieldRoot button,#fieldRoot select{min-height:36px;font-size:13px;padding:0 8px}#fieldRoot select{max-width:190px}#fieldRoot .finfo{width:235px;font-size:12px;max-height:calc(100% - 66px);padding:7px 9px}#fieldRoot .finfo h2{font-size:14px}}
`;

export async function startFieldView(): Promise<void> {
  const css = document.createElement('style'), root = document.createElement('div');
  css.textContent = CSS;
  document.head.append(css);
  document.body.classList.add('fieldview');
  document.title = 'Rome USA: Battlefields';
  root.id = 'fieldRoot';
  root.innerHTML = `<canvas aria-label="Battlefield"></canvas><div class="fbar panel"><select aria-label="Battlefield"></select><button data-v="first">Blue side</button><button data-v="second">Gold side</button><button data-v="top">Above</button><button data-tall>Heights 2x</button><a href="?view=map">Map</a><a href="/play">Campaign</a></div>
    <div class="finfo panel" hidden></div><div class="fnorth" aria-hidden="true">N</div><div class="flag" style="background:${SIDES[0]}">Blue army</div><div class="flag" style="background:${SIDES[1]};color:#241a04">Gold army</div><div class="fload panel">Loading the field</div>`;
  document.body.append(root);
  const $ = <T extends Element>(q: string) => root.querySelector<T>(q)!, canvas = $<HTMLCanvasElement>('canvas'), pick = $<HTMLSelectElement>('select'), info = $<HTMLDivElement>('.finfo'), load = $<HTMLDivElement>('.fload'), north = $<HTMLDivElement>('.fnorth'), flags = [...root.querySelectorAll<HTMLDivElement>('.flag')];
  const small = Math.min(innerWidth, innerHeight) < 500;
  const engine = new Engine(canvas, true, { stencil: false, preserveDrawingBuffer: true }, true);
  engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio || 1, small ? 2 : 1.75));
  const scene = new Scene(engine);
  scene.clearColor = Color4.FromHexString(`${SKY}ff`);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogColor = Color3.FromHexString(SKY);
  scene.fogStart = 2600; scene.fogEnd = 7000;
  const cam = new ArcRotateCamera('field', -Math.PI / 2, 1.1, 1500, Vector3.Zero(), scene);
  cam.minZ = 2; cam.maxZ = 12000; cam.lowerRadiusLimit = 60; cam.upperRadiusLimit = 5200; cam.lowerBetaLimit = 0.02; cam.upperBetaLimit = 1.52;
  cam.wheelDeltaPercentage = 0.02; cam.pinchDeltaPercentage = 0.01; cam.panningSensibility = small ? 4 : 2.5; cam.panningAxis = new Vector3(1, 0, 1);
  cam.attachControl(canvas, true);

  const file = await (await fetch(urlOf('index.json'))).json() as BattlefieldsFile;
  if (file.meta?.format !== 'rome-battlefields/1') throw new Error('field: unknown format');
  const flat = (name: string) => { const m = new StandardMaterial(name, scene); m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.backFaceCulling = false; return m; };
  const treeMat = flat('fieldTree'), lineMat = flat('fieldLine');
  lineMat.zOffset = -4;
  for (const a of Object.keys(AREA) as BattlefieldRecord['area'][]) {
    const g = document.createElement('optgroup'); g.label = AREA[a];
    for (const f of file.fields.filter(x => x.area === a)) g.append(new Option(f.name, f.id));
    if (g.children.length) pick.append(g);
  }

  let made: { dispose(): void }[] = [], ground: FieldGround | null = null, field: BattlefieldRecord | null = null, tall = 1, dirty = true, turn = 0;
  const y = (x: number, z: number) => (ground ? heightAt(ground, x, z) * tall : 0);
  const mesh = (name: string, vd: VertexData, mat: StandardMaterial) => { const m = new Mesh(name, scene); vd.applyToMesh(m); m.material = mat; m.isPickable = false; made.push(m); return m; };

  /** Draw the ground, trees, battle square and armies of the current field. */
  const build = (f: BattlefieldRecord, g: FieldGround) => {
    for (const d of made) d.dispose();
    made = [];
    const step = small ? 2 : 1, k = Math.floor((g.n - 1) / step) + 1, pos = new Float32Array(k * k * 3), uv = new Float32Array(k * k * 2), idx = new Uint32Array((k - 1) * (k - 1) * 6 + (k - 1) * 24);
    for (let j = 0, p = 0; j < k; j++) for (let i = 0; i < k; i++, p++) {
      const x = -g.half + (i * step + 0.5) * g.cell, z = g.half - (j * step + 0.5) * g.cell;
      pos.set([x, g.h[j * step * g.n + i * step]! * tall, z], p * 3); uv.set([(x + g.half) / (2 * g.half), (g.half - z) / (2 * g.half)], p * 2);
    }
    let q = 0;
    for (let j = 0; j < k - 1; j++) for (let i = 0; i < k - 1; i++) { const a = j * k + i; idx.set([a, a + 1, a + k, a + 1, a + k + 1, a + k], q); q += 6; }
    const land = new VertexData(), px = small ? 1024 : 2048, mat = flat('fieldGround');
    land.positions = pos; land.uvs = uv; land.indices = idx.subarray(0, q);
    const tex = RawTexture.CreateRGBATexture(new Uint8Array(paintField(g, file.meta.cover, px).buffer), px, px, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE; tex.anisotropicFilteringLevel = 8;
    mat.emissiveTexture = tex; mat.emissiveColor = Color3.Black();
    mesh('fieldGround', land, mat); made.push(tex, mat);
    // The block of earth under the field, so its edge looks cut, not torn.
    const wall = new VertexData(), wp: number[] = [], wc: number[] = [], wi: number[] = [], e = g.half - g.cell / 2, low = -60 * tall;
    const rim: [number, number][] = [];
    for (let i = 0; i <= 200; i++) rim.push([-e + (2 * e * i) / 200, e]);
    for (let i = 1; i <= 200; i++) rim.push([e, e - (2 * e * i) / 200]);
    for (let i = 1; i <= 200; i++) rim.push([e - (2 * e * i) / 200, -e]);
    for (let i = 1; i <= 200; i++) rim.push([-e, -e + (2 * e * i) / 200]);
    rim.forEach(([x, z], i) => { wp.push(x, y(x, z), z, x, low, z); wc.push(0.42, 0.34, 0.25, 1, 0.24, 0.19, 0.14, 1); if (i) { const b = i * 2; wi.push(b - 2, b - 1, b, b - 1, b + 1, b); } });
    wall.positions = wp; wall.colors = wc; wall.indices = wi;
    mesh('fieldWall', wall, treeMat);
    const trees = fieldTrees(g, file.meta.cover, small ? 6000 : 22000);
    for (const oak of [false, true]) {
      const kind = trees.filter(t => t.oak === oak);
      if (!kind.length) continue;
      const m = mesh(oak ? 'fieldOak' : 'fieldPine', oak ? oakShape() : pineShape(), treeMat), mats = new Float32Array(kind.length * 16), cols = new Float32Array(kind.length * 4);
      kind.forEach((t, i) => { const a = t.tone * 6.28; Matrix.RotationY(a).multiply(Matrix.Scaling(t.size, t.size, t.size)).multiply(Matrix.Translation(t.x, y(t.x, t.z), t.z)).copyToArray(mats, i * 16); const s = 0.85 + 0.3 * t.tone; cols.set([s * (0.95 + 0.12 * t.tone), s, s * 0.96, 1], i * 4); });
      m.thinInstanceSetBuffer('matrix', mats, 16, true); m.thinInstanceSetBuffer('color', cols, 4, true); m.thinInstanceRefreshBoundingInfo();
    }
    // The battle square, and each army as a line of ten blocks the size of a unit.
    const r: Ribbon = { positions: [], colors: [], indices: [] }, { corners, armies } = battleBox(f), edge: Row[] = [{ at: -1, color: [1, 0.95, 0.8, 0.85] }, { at: 1, color: [1, 0.95, 0.8, 0.85] }];
    corners.forEach((c, i) => addRibbon(r, resample([c, corners[(i + 1) % 4]!], 12), edge, () => 3, y, 1.2));
    armies.forEach((a, s) => {
      const t = (a.facing * Math.PI) / 180, fx = Math.sin(t), fz = Math.cos(t), col = Color3.FromHexString(SIDES[s]!), rows: Row[] = [-1, 1].map(at => ({ at, color: [col.r, col.g, col.b, 0.95] as const }));
      for (let u = 0; u < 10; u++) { const o = (u % 5) * 82 - 164, back = u < 5 ? 0 : 60, cx = a.at[0] - fx * back, cz = a.at[1] - fz * back, p = (d: number): [number, number] => [cx + fz * (o + d), cz - fx * (o + d)]; addRibbon(r, resample([p(-32), p(32)], 6), rows, () => 9, y, 1.6); }
    });
    const lines = new VertexData();
    lines.positions = r.positions; lines.colors = r.colors; lines.indices = r.indices;
    mesh('fieldLines', lines, lineMat).hasVertexAlpha = true;
    dirty = true;
  };

  const look = (v: string) => {
    if (!field) return;
    const { armies } = battleBox(field), [a, b] = armies, me = v === 'second' ? b : a;
    if (v === 'top') { cam.target = new Vector3(field.box.x, y(field.box.x, field.box.y), field.box.y); cam.alpha = -Math.PI / 2; cam.beta = 0.05; cam.radius = small ? 3400 : 3000; }
    else {
      // From behind that army, looking the way it faces.
      const t = (me.facing * Math.PI) / 180, ahead = field.box.sizeM * 0.32, tx = me.at[0] + Math.sin(t) * ahead, tz = me.at[1] + Math.cos(t) * ahead;
      cam.target = new Vector3(tx, y(tx, tz), tz); cam.alpha = -Math.PI / 2 - t; cam.beta = 1.2; cam.radius = field.box.sizeM * 0.86;
    }
    dirty = true;
  };

  const open = async (id: string) => {
    const f = file.fields.find(x => x.id === id) ?? file.fields[0], mine = ++turn;
    if (!f) { load.textContent = 'No battlefields yet.'; return; }
    load.hidden = false;
    pick.value = f.id;
    const [h, c] = await Promise.all([f.height, f.coverMap].map(async n => decodeGreyPng(await (await fetch(urlOf(n))).arrayBuffer())));
    if (mine !== turn) return;
    field = f; ground = fieldGround(f, h!, c!, file.meta.codeStep);
    build(f, ground);
    const s = boxFacts(ground, f), up = Math.abs(s.higher) < 3 ? 'Neither side stands higher.' : `The ${s.higher > 0 ? 'blue' : 'gold'} army stands ${Math.round(Math.abs(s.higher))} m higher.`;
    info.innerHTML = `<h2><span>${esc(f.name)}</span>${markHtml(joinTips(f.why, f.changes.length > 0 && `Changed from today\t${f.changes.map(c => `${c.replace(/\.$/, '')}.`).join(' ')}`, `The square\tWhere a battle would be fought, with the two armies as they would stand.${s.steepShare > 0.02 ? ' What is steep is too steep to fight in ranks.' : ''}`, 'Heights 2x\tDraws the hills twice as high.'))}</h2><div class="sub">${esc(AREA[f.area])}, ${f.at[0].toFixed(3)}N ${(-f.at[1]).toFixed(3)}W, ${f.elevMinM.toFixed(0)} to ${f.elevMaxM.toFixed(0)} m</div>
      <p>${f.box.sizeM.toLocaleString('en-US')} m across, rises ${Math.round(s.rise)} m, slopes ${s.meanSlope.toFixed(1)}°${s.steepShare > 0.02 ? `, ${Math.round(s.steepShare * 100)}% steep` : ''}. ${up} Blue faces ${compass(f.box.facing)}.</p>`;
    info.hidden = false; load.hidden = true;
    const u = new URL(location.href); u.searchParams.set('f', f.id); history.replaceState(null, '', u);
    look('first');
  };
  pick.addEventListener('change', () => { void open(pick.value); pick.blur(); });
  for (const b of root.querySelectorAll<HTMLButtonElement>('button[data-v]')) b.addEventListener('click', () => look(b.dataset.v!));
  const tb = $<HTMLButtonElement>('button[data-tall]');
  tb.addEventListener('click', () => { tall = tb.classList.toggle('on') ? 2 : 1; if (field && ground) { build(field, ground); cam.target.y = y(cam.target.x, cam.target.z); } });
  addEventListener('resize', () => { engine.resize(); dirty = true; });
  cam.onViewMatrixChangedObservable.add(() => { dirty = true; });

  engine.runRenderLoop(() => {
    // Keep the eye above the ground and the target on the field.
    if (ground) {
      const lim = ground.half; cam.target.x = Math.min(lim, Math.max(-lim, cam.target.x)); cam.target.z = Math.min(lim, Math.max(-lim, cam.target.z));
      if (Math.abs(cam.position.x) < lim && Math.abs(cam.position.z) < lim) { const floor = y(cam.position.x, cam.position.z) + 6; if (cam.position.y < floor) cam.beta = Math.max(0.05, cam.beta - 0.02); }
    }
    if (!dirty) { cam.update(); if (!dirty) return; }
    dirty = false;
    scene.render();
    if (!scene.isReady()) dirty = true;
    north.style.transform = `rotate(${(cam.alpha + Math.PI / 2) * (180 / Math.PI)}deg)`;
    if (field) battleBox(field).armies.forEach((a, i) => {
      const p = Vector3.Project(new Vector3(a.at[0], y(...a.at) + 45, a.at[1]), Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(root.clientWidth, root.clientHeight)), on = p.z > 0 && p.z < 1;
      flags[i]!.style.transform = on ? `translate(${p.x}px,${p.y}px) translate(-50%,-100%)` : 'translate(-999px,0)';
    });
  });
  (window as unknown as { __field: unknown }).__field = { open, look, cam, get id() { return field?.id; }, ids: file.fields.map(f => f.id) };
  await open(new URLSearchParams(location.search).get('f') ?? '');
}
