// Survey layer (spirals 4 to 6): colors the hexes by one survey at a time, puts ore sites and harbors
// on the map, and carries its own menu and legend. See surveys.ts for what is colored and why.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { BattlefieldsFile, BattleTagsFile, ResourcesFile } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import { hexCenter, hexCorners } from '../hexmath';
import { ALL, type Known } from '../holdings';
import { markHtml } from '../../../ui/tip';
import { marks, ORE_COLOR, surveys, type Mark, type Rgba, type Survey, type SurveyFiles, type SurveyId } from '../surveys';
import { GROUP, skipBuildings, type MapContext, type MapLayer } from './layer';

const CSS = `
#mapRoot .msurvey{min-height:44px;padding:0 8px;font:600 14px system-ui,sans-serif;color:#f3e6c4;background:#2a2f27;border:1px solid var(--bronze,#8a6a3a);border-radius:6px}
#mapRoot .mlegend{position:absolute;right:max(8px,env(safe-area-inset-right));top:calc(max(8px,env(safe-area-inset-top)) + 64px);padding:8px 10px;font:13px/1.45 system-ui,sans-serif;max-width:230px;z-index:2}
#mapRoot .mlegend h2{font:600 15px/1.1 "Cinzel",serif;color:var(--bronze2);margin:0 0 4px;display:flex;align-items:center;justify-content:space-between;gap:12px}
#mapRoot .smarks{position:absolute;inset:0;pointer-events:none;overflow:hidden}
#mapRoot .smarks>*{position:absolute;left:0;top:0;white-space:nowrap;font:600 12px/14px system-ui,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 5px #000}
#mapRoot .smarks>*::before{content:"";display:inline-block;width:9px;height:9px;margin:0 5px 0 0;border-radius:50%;background:var(--c);border:2px solid #14100a;box-shadow:0 0 0 1px #fff8;vertical-align:middle}
#mapRoot .smarks>*.big::before{width:15px;height:15px}
#mapRoot .smarks>*.harbor::before{border-radius:2px}
#mapRoot .smarks>a{pointer-events:auto;text-decoration:underline;padding:10px 6px 10px 0;margin:-10px 0 0}
#mapRoot .smarks>*.dot{color:transparent;text-shadow:none}
@media (max-height:500px){#mapRoot .msurvey{min-height:36px;font-size:13px;max-width:118px}#mapRoot .mlegend{top:calc(max(8px,env(safe-area-inset-top)) + 48px);font-size:11px;line-height:1.35;padding:6px 8px;max-width:190px}#mapRoot .mlegend h2{font-size:11px}#mapRoot .smarks>*{font-size:10px}}
`;

/** What the Survey menu is for. */
export const SURVEY_TIP = 'Colors the map by what the land yields, where its ores and harbors are, or how hard it is to march over.';
const files = { ...import.meta.glob('../../../../data/hex/{resources,battle-tags}-10mi.json', { query: '?url', import: 'default' }), ...import.meta.glob('../../../../data/hex/battlefields/index.json', { query: '?url', import: 'default' }) } as Record<string, () => Promise<string>>;
async function get<T>(name: string): Promise<T | undefined> {
  const key = Object.keys(files).find(k => k.endsWith(name));
  if (!key) return undefined;
  try { return await (await fetch(await files[key]!())).json() as T; } catch (e) { console.warn(`map: ${name} did not load`, e); return undefined; }
}
/** The survey files that exist, but for movement, which the armies load too (data.ts). Missing ones only leave their menu entries out. */
export async function loadSurveys(): Promise<SurveyFiles & { fields?: BattlefieldsFile }> {
  const [resources, battle, fields] = await Promise.all([get<ResourcesFile>('resources-10mi.json'), get<BattleTagsFile>('battle-tags-10mi.json'), get<BattlefieldsFile>('battlefields/index.json')]);
  return { resources, battle, fields };
}

/** Points of one hex in `hexFill`. */
const HEX_PTS = 19;
/** Every colored hex as one mesh that follows the ground: a middle, six points half way out and twelve round the edge. */
export function hexFill(ctx: MapContext, name: string, mat: StandardMaterial, colors: ReadonlyMap<string, Rgba>, radiusM: number, lift: number): Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], R = radiusM / 1000;
  for (const [id, c] of colors) {
    const [q, r] = id.split(',').map(Number) as [number, number], [x, y] = hexCenter(q, r, radiusM), cx = x / 1000, cz = y / 1000, b = pos.length / 3;
    const at = (px: number, pz: number) => { pos.push(px, ctx.groundY(px, pz) + lift, pz); col.push(...c); };
    const out = hexCorners(cx, cz, R * 0.97);
    at(cx, cz);
    for (const [px, pz] of out) at((cx + px) / 2, (cz + pz) / 2);
    out.forEach(([px, pz], i) => { const [nx, nz] = out[(i + 1) % 6]!; at(px, pz); at((px + nx) / 2, (pz + nz) / 2); });
    for (let i = 0; i < 6; i++) { const n = (i + 1) % 6, a = b + 1 + i, d = b + 1 + n, e = b + 7 + 2 * i, f = e + 1, g = b + 7 + 2 * n; idx.push(b, a, d, a, e, f, a, f, d, d, f, g); }
  }
  const m = new Mesh(name, ctx.scene), vd = new VertexData();
  vd.positions = pos; vd.colors = col; vd.indices = idx;
  vd.applyToMesh(m, true);
  m.hasVertexAlpha = true;
  m.material = mat;
  m.isPickable = false;
  m.renderingGroupId = GROUP.hexFill;
  skipBuildings(m.material);
  m.freezeWorldMatrix();
  return m;
}

export class SurveyLayer implements MapLayer {
  private readonly all: Survey[];
  private readonly mat: StandardMaterial;
  private readonly legend = document.createElement('div');
  private readonly root = document.createElement('div');
  private mesh: Mesh | null = null;
  private known: Known = ALL;
  /** In a campaign: only what the player has found is colored or marked (#287). */
  private hides = false;
  private items: { el: HTMLElement; m: Mark; w: number }[] = [];
  private now: SurveyId = 'none';
  private visible = true;
  readonly menu = document.createElement('select');
  onChange: () => void = () => {};

  constructor(private readonly ctx: MapContext, parent: HTMLElement, private readonly camera: MapCamera, private readonly f: SurveyFiles, private readonly radiusM: number) {
    this.all = surveys(f);
    const css = document.createElement('style');
    css.textContent = CSS;
    parent.append(css);
    const mat = this.mat = new StandardMaterial('mapSurveyMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    this.menu.className = 'msurvey';
    this.menu.setAttribute('aria-label', 'Survey: color the map by');
    this.menu.dataset.tip = SURVEY_TIP;
    this.menu.innerHTML = `<option value="none">Survey</option>${this.all.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}`;
    this.menu.hidden = !this.all.length;
    this.menu.addEventListener('change', () => { this.show(this.menu.value as SurveyId); this.menu.blur(); });
    this.legend.className = 'mlegend panel';
    this.legend.hidden = true;
    this.root.className = 'smarks';
    const bar = parent.querySelector('.mbar'), link = bar?.querySelector('.tipm,a');
    if (link) link.before(this.menu); else bar?.append(this.menu);
    parent.append(this.legend);
    parent.querySelector('#mapCanvas')!.after(this.root);
  }

  get current(): SurveyId { return this.now; }

  show(id: SurveyId): void {
    const s = this.all.find(x => x.id === id);
    this.now = s ? id : 'none';
    this.menu.value = this.now;
    this.mesh?.dispose();
    this.mesh = s?.fill.size ? hexFill(this.ctx, 'mapSurvey', this.mat, s.fill, this.radiusM, 0.25) : null;
    this.mesh?.setEnabled(this.visible);
    this.legend.hidden = !s || !this.visible;
    if (s) this.legend.innerHTML = `<h2>${s.label}${markHtml((this.hides && s.found) || s.note)}</h2>${s.legend.map(l => `<div><span class="sw" style="background:${l.color}"></span>${l.text}</div>`).join('')}`;
    this.tint();
    this.mark();
    this.onChange();
  }

  /** The hexes the player has seen. What is on show follows. */
  setKnown(known: Known): void {
    this.known = known; this.hides = true;
    this.tint();
    if (marks(this.f, this.now, known).length !== this.items.length) this.mark();
  }

  /** Leave the color out of hexes he has not seen, when it would tell him what they yield. */
  private tint(): void {
    const s = this.all.find(x => x.id === this.now);
    if (!this.hides || !this.mesh || !s?.tells) return;
    const col = this.mesh.getVerticesData(VertexBuffer.ColorKind)!;
    let v = 0;
    for (const [id, c] of s.fill) { const a = this.known(id) ? c[3] : 0; for (let i = 0; i < HEX_PTS; i++) col[4 * v++ + 3] = a; }
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, col);
  }

  private mark(): void {
    this.root.replaceChildren();
    this.items = marks(this.f, this.now, this.known).sort((a, b) => Number(b.big) - Number(a.big)).map(m => {
      const el = document.createElement(m.href ? 'a' : 'div');
      if (m.href) (el as HTMLAnchorElement).href = m.href;
      el.textContent = m.name;
      el.className = `${m.big ? 'big' : ''}${m.kind === 'harbor' ? ' harbor' : ''}`;
      el.style.setProperty('--c', m.kind === 'harbor' ? '#8fd0ff' : m.kind === 'field' ? '#e0392c' : ORE_COLOR[m.kind]);
      this.root.append(el);
      return { el, m, w: 0 };
    });
    for (const i of this.items) i.w = i.el.offsetWidth;
  }

  /** Move the marks with the camera. A name that would cover another is left out until there is room. */
  update(): void {
    if (!this.items.length || !this.visible) return;
    const w = this.root.clientWidth, h = this.root.clientHeight, boxes: [number, number, number, number][] = [];
    for (const { el, m, w: ew } of this.items) {
      const x = m.xy[0] / 1000, z = m.xy[1] / 1000, s = this.camera.toScreen(x, this.ctx.groundY(x, z), z);
      if (!s || s.x < -20 || s.x > w + 20 || s.y < -20 || s.y > h + 20) { el.style.display = 'none'; continue; }
      const l = s.x - (m.big ? 9 : 6), t = s.y - 7, b: [number, number, number, number] = [l, t, l + ew, t + 14], hit = boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
      el.style.display = '';
      el.classList.toggle('dot', hit);
      boxes.push(hit ? [l, t, l + 16, t + 14] : b);
      el.style.transform = `translate(${l}px,${t}px)`;
    }
  }

  /** Off for hex sizes the surveys were not made for. */
  setVisible(on: boolean): void { this.visible = on; this.mesh?.setEnabled(on); this.root.hidden = !on; this.legend.hidden = !on || this.now === 'none'; }
  dispose(): void { this.mesh?.dispose(); this.mat.dispose(); this.menu.remove(); this.legend.remove(); this.root.remove(); }
}
