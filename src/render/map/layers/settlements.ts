// Settlement layer (issue #232): capitals, towns and villages as small 3D buildings on the relief.
// Places are grouped in square tiles; a tile's layouts are worked out the first time it comes near.
// Every kind of building is one mesh drawn many times (thin instances), so a view costs one draw per
// kind in sight. Each tile also has one ground mesh: trodden earth, fields and shadows.
// In a campaign a place shows only once the player has seen its hex (#287). A tile is worked out whole,
// with the hidden places in it, so showing one more only picks other parts of what is ready: no layout runs.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { FactionCode } from '../../../shared/hexmap';
import { KIT, type AnyPart, type MinePart, type Part, type WorkPart } from '../settlements/kit';
import { findMine, MINE_KIT, mineLayout, mineRadius, type MineLayout, type MinePlace } from '../settlements/mines';
import { floorOf, layout, matrix, RADIUS, stream, VIEWS, type Item, type Layout, type Place, type Site } from '../settlements/layout';
import { findLanding, harborLayout, type HarborLayout, type HarborPlace, type HarborSite, type Landing } from '../settlements/harbor';
import type { Rgb } from '../settlements/solid';
import { WORK_KIT, worksLayout } from '../settlements/works';
import { ALL, type Known } from '../holdings';
import { GROUP, markBuildings, skipBuildings, type MapContext, type MapLayer } from './layer';

const TILE_KM = 64;
/** Screen px (CSS) that one km takes at the middle of the window where the view changes: close, middle, far, and past the last only the flat markers show. */
const VIEW_PX = [7.4, 3.7, 1.55] as const;
/** Colors gain this much as the buildings get small on the screen, and shadows lose as much. */
const BRIGHT = [1, 1.14, 1.26] as const, SHADE = [0.3, 0.22, 0.14] as const;
/** Villages are whole above the first and gone below the second. */
const VILLAGE_PX = [6.5, 5.7] as const;
/** How far from the camera places are drawn, km for each km between the camera and the middle of the window: [towns and capitals, villages]. */
const REACH = [3.2, 2.1] as const;
/** Trodden or paved ground, [middle, edge]. */
const EARTH: Record<FactionCode, readonly [Rgb, Rgb]> = { valley: [[0.76, 0.69, 0.54], [0.68, 0.58, 0.41]], southland: [[0.85, 0.74, 0.53], [0.74, 0.61, 0.41]], cascadia: [[0.6, 0.51, 0.35], [0.5, 0.46, 0.29]], basin: [[0.8, 0.78, 0.7], [0.66, 0.61, 0.5]] };
const MINE_EARTH: Rgb = [0.55, 0.49, 0.4];
const CROPS: readonly Rgb[] = [[0.8, 0.67, 0.3], [0.45, 0.52, 0.24], [0.5, 0.38, 0.25]];
/** Drawn height of each part's shadow caster, km. */
const TALL: Partial<Record<AnyPart, number>> = { cut: 0.7, seam: 0, adit: 0.8, vein: 0, frame: 1.7, windlass: 0.6, heap: 0.35, sluice: 0.4, kiln: 0.9, landmark: 1.9, second: 0.9, market: 0.45, hall: 0.8, tower: 1.2, gate: 1.1, plant: 0.6, beacon: 1.7, wall: 0.7, ship: 0.7, skiff: 0.1, hut: 0.45, plot: 0.12, bones: 0.5, shell: 0.6, cover: 0, tent: 0.45, band: 0, lumber: 0.35, hoist: 0.9, pole: 1.3, flag: 0, char: 0.25, smoke: 0 };

/** Where an army stands beside a place, degrees from east toward north, the best first. Beside a small new town he stands to one side, for he is taller than all of it. */
const FRONT = [-48, -70, -25, -95, -120, -140, 0, -165, 25, 180, 60, 120], SIDES = [-14, -166, 4, 176, -30, -150, 20, 160, -60, -120, -90];
/** He stands there while he is within the first of the middle of its hex, and on his own way past the second, km. */
const POST_KM = [4.5, 8] as const;
const ramp = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
interface Port { h: HarborPlace; at: Landing }
/** What one place adds to its tile: its buildings by kind, and its pieces of the ground mesh. */
interface Share { hex?: string | undefined; packs: Map<string, { m: Float32Array; c: Float32Array }>; ground: number[] }
interface Built { shares: Share[]; ground: Mesh | null; /** Which shares the ground mesh shows now. */ drawn: string }
interface Tile { x: number; z: number; minor: boolean; places: Place[]; harbors: Port[]; mines: MinePlace[]; /** One for each view, worked out when first needed. */ built: (Built | undefined)[] }

export class SettlementLayer implements MapLayer {
  private readonly protos = new Map<string, Mesh>();
  private readonly tiles: Tile[] = [];
  private readonly solid: StandardMaterial; private readonly flat: StandardMaterial;
  /** The same for villages, which fade as the camera pulls out. */
  private readonly solidV: StandardMaterial; private readonly flatV: StandardMaterial;
  private readonly lights: [HemisphericLight, DirectionalLight];
  private shown = ''; private visible = true; private fade = 1;
  /** The tiles in sight that are still to be worked out, nearest first, and the one that is being. */
  private wait: Tile[] = []; private building: { t: Tile; view: number; steps: Generator<void, Built> } | null = null;
  /** One more place, or part of it. True when a tile is done and setView is to be called again. */
  step(): boolean {
    let b = this.building;
    if (!b) { const t = this.wait.find(x => !x.built[this.view]); if (!t || this.view < 0) { this.wait = []; return false; } b = this.building = { t, view: this.view, steps: this.build(t, this.view) }; }
    const s = b.steps.next();
    if (!s.done) return false;
    if (this.building === b) { b.t.built[b.view] = s.value; this.building = null; }
    this.wait = this.wait.filter(x => x !== b.t);
    return true;
  }
  get busy(): boolean { return this.wait.length > 0; }
  private majors: Place[] = []; private all: readonly Place[] = [];
  /** The towns founded in this campaign, and those being built (#316), each in a tile of its own, so that no other place is laid out again when one comes. */
  private fresh: { p: Place; tile: Tile }[] = [];
  /** Draw these and no others. One that has changed is on the map at once: it is small, and its place never goes bare. */
  setFresh(list: readonly Place[]): void {
    for (const { p, tile } of this.fresh) {
      if (list.includes(p)) continue;
      for (const b of tile.built) b?.ground?.dispose();
      this.tiles.splice(this.tiles.indexOf(tile), 1); this.majors.splice(this.majors.indexOf(p), 1);
      if (this.building?.t === tile) this.building = null;
      this.wait = this.wait.filter(t => t !== tile);
      this.forget(p.id);
    }
    this.fresh = list.map(p => this.fresh.find(f => f.p === p) ?? this.settle(p));
    this.shown = '';
  }
  private settle(p: Place): { p: Place; tile: Tile } {
    const tile: Tile = { x: p.x, z: p.z, minor: false, places: [p], harbors: [], mines: [], built: [] };
    this.tiles.push(tile); this.majors.push(p);
    if (this.view >= 0) { const steps = this.build(tile, this.view); let s = steps.next(); while (!s.done) s = steps.next(); tile.built[this.view] = s.value; }
    return { p, tile };
  }
  private forget(id: string): void { for (const m of [this.layouts, this.feet, this.docks, this.digs]) for (const v of [0, 1, 2]) m.delete(`${v}|${id}`); }
  private known: Known = ALL;
  private seen(p: { hex?: string | undefined }): boolean { return !p.hex || this.known(p.hex); }
  /** Which hexes the player has seen. The places in all others are not drawn. */
  setKnown(known: Known): void {
    this.known = known;
    let n = 0;
    for (const t of this.tiles) for (const p of [...t.places, ...t.harbors.map(q => q.h), ...t.mines]) if (this.seen(p)) n++;
    if (n !== this.found) { this.found = n; this.shown = ''; } // he never forgets one
  }
  private found = -1;
  /** Harbors and mines drawn now, for the names that make room for them. */
  sites(): { ports: Port[]; mines: MinePlace[] } { return { ports: this.ports.filter(p => this.seen(p.h)), mines: this.mines.filter(m => this.seen(m)) }; }
  /** Every harbor that found its shore. */
  readonly ports: Port[] = [];
  private readonly docks = new Map<string, HarborLayout>();
  /** A harbor as drawn in one view. */
  dock(p: Port, view: number): HarborLayout { const k = `${view}|${p.h.id}`; let d = this.docks.get(k); if (!d) this.docks.set(k, d = harborLayout(p.h, p.at, this.site, VIEWS[view])); return d; }
  /** Every mine, where it is drawn. */
  readonly mines: MinePlace[] = [];
  private readonly digs = new Map<string, MineLayout>();
  /** A mine as drawn in one view. */
  dig(m: MinePlace, view: number): MineLayout { const k = `${view}|${m.id}`; let d = this.digs.get(k); if (!d) this.digs.set(k, d = mineLayout(m, this.clearOf(m, view), VIEWS[view])); return d; }
  /** The land as a mine sees it: harbors, villages, the heart of a town, and mines placed before it. */
  private clearOf(m: { id: string; x: number; z: number }, view: number): HarborSite {
    const near: (readonly [number, number, number])[] = this.ports.filter(q => Math.hypot(q.at.x - m.x, q.at.z - m.z) < 40).flatMap(q => this.dock(q, view).takes);
    for (const p of this.all) if (Math.hypot(p.x - m.x, p.z - m.z) < 40) near.push([p.x, p.z, RADIUS[p.size] * (p.village ? 0.85 : 1.12)]);
    for (const o of this.mines) { if (o.id === m.id) break; if (Math.hypot(o.x - m.x, o.z - m.z) < 40) near.push(...this.dig(o, view).takes); }
    return near.length ? { ...this.site, taken: (x, z) => near.some(([a, b, r]) => Math.hypot(a - x, b - z) < r) } : this.site;
  }
  /** The land as a town sees it: a harbor's quay and sheds and a mine were there first. */
  private around(p: Place, view: number): Site {
    const near = this.ports.filter(q => Math.hypot(q.at.x - p.x, q.at.z - p.z) < 30).flatMap(q => this.dock(q, view).takes);
    if (p.founded) for (const o of this.all) if (Math.hypot(o.x - p.x, o.z - p.z) < 30) near.push([o.x, o.z, RADIUS[o.size] * (o.village ? 0.7 : 1.1)]); // they were there before it
    const pits = view === 2 && p.village ? [] : this.mines.filter(q => this.shows(q, view) && Math.hypot(q.x - p.x, q.z - p.z) < 30).flatMap(q => this.dig(q, view).takes);
    const hit = (l: readonly (readonly [number, number, number])[]) => (x: number, z: number) => l.some(([a, b, r]) => Math.hypot(a - x, b - z) < r);
    return near.length || pits.length ? { ...this.site, taken: hit([...near, ...pits]), ...(pits.length && { outside: hit(pits) }) } : this.site;
  }
  /** From far off, only mines that a town or capital holds. */
  private shows(m: MinePlace, view: number): boolean { return m.held || view < 2; }
  /** The view in use: an index into VIEWS, or -1 when only the flat markers show. */
  view = -1;
  /** Each settlement's layout, by view and id. */
  readonly layouts = new Map<string, Layout>();

  constructor(private readonly ctx: MapContext, places: readonly Place[], private readonly site: HarborSite, harbors: readonly HarborPlace[] = [], mines: readonly MinePlace[] = [], private readonly sameHex: (a: MinePlace) => (x: number, z: number) => boolean = () => () => true) {
    const hemi = new HemisphericLight('mapTownHemi', new Vector3(-0.25, 1, -0.55), ctx.scene), sun = new DirectionalLight('mapTownSun', new Vector3(0.8, -0.58, 0.1), ctx.scene);
    hemi.intensity = 0.72; hemi.groundColor = new Color3(0.42, 0.4, 0.42); hemi.specular = Color3.Black();
    sun.intensity = 0.5; sun.diffuse = new Color3(1, 0.95, 0.84); sun.specular = Color3.Black();
    this.lights = [hemi, sun];
    this.solid = new StandardMaterial('mapTownMat', ctx.scene);
    this.solid.specularColor = Color3.Black(); this.solid.backFaceCulling = false; this.solid.maxSimultaneousLights = 2;
    this.flat = new StandardMaterial('mapTownGroundMat', ctx.scene);
    this.flat.disableLighting = true; this.flat.emissiveColor = Color3.White(); this.flat.diffuseColor = Color3.Black(); this.flat.specularColor = Color3.Black(); this.flat.backFaceCulling = false; this.flat.zOffset = -5;
    this.solidV = this.solid.clone('mapVillageMat'); this.solidV.forceDepthWrite = true;
    this.flatV = this.flat.clone('mapVillageGroundMat');
    markBuildings(this.solid); markBuildings(this.solidV);
    skipBuildings(this.flat); skipBuildings(this.flatV);
    // Buildings go last among the solid things, so ground nearer the camera is already there and hides their mark too.
    const last = (s: { getMesh(): { name: string } }) => (s.getMesh().name.startsWith('mapTown:') ? 1 : 0);
    ctx.scene.setRenderingOrder(GROUP.ground, (a, b) => last(a) - last(b));
    for (const g of [GROUP.hexFill, GROUP.lines, GROUP.highlight]) ctx.scene.setRenderingAutoClearDepthStencil(g, true, true, false);
    this.setPlaces(places, harbors, mines);
  }

  setPlaces(places: readonly Place[], harbors: readonly HarborPlace[] = [], mines: readonly MinePlace[] = []): void {
    this.drop();
    this.majors = places.filter(p => !p.village); this.all = places; // the founded ones are not in `all`: no mine makes room for them
    const by = new Map<string, Tile>();
    const tile = (x: number, z: number, minor: boolean): Tile => {
      const c = Math.floor(x / TILE_KM), r = Math.floor(z / TILE_KM), k = `${minor}${c},${r}`;
      let t = by.get(k);
      if (!t) { t = { x: (c + 0.5) * TILE_KM, z: (r + 0.5) * TILE_KM, minor, places: [], harbors: [], mines: [], built: [] }; by.set(k, t); this.tiles.push(t); }
      return t;
    };
    for (const p of places) tile(p.x, p.z, !!p.village).places.push(p);
    const towns = this.majors.map(p => [p.x, p.z, RADIUS[p.size]] as const);
    for (const h of harbors) {
      const at = findLanding(h, this.site, towns.filter(t => Math.hypot(t[0] - h.x, t[1] - h.z) < 25));
      if (at) { const port = { h, at }; this.ports.push(port); tile(at.x, at.z, false).harbors.push(port); } else console.warn(`map: no shore found for the harbor ${h.id}`);
    }
    // The most important first, so that a small mine gives way to a great one next to it.
    for (const m of [...mines].sort((a, b) => mineRadius(b) - mineRadius(a))) {
      const at = findMine(m, this.clearOf(m, 0), this.sameHex(m));
      this.mines.push(at); tile(at.x, at.z, false).mines.push(at);
    }
  }

  /** Places, harbors and mines in the style of whoever holds them now, by their ids. What has not changed stays as it is. */
  restyle(styles: ReadonlyMap<string, FactionCode>): void {
    const redo = (x: { id: string; style: FactionCode }): boolean => { const s = styles.get(x.id); if (!s || s === x.style) return false; x.style = s; this.forget(x.id); return true; };
    for (const t of this.tiles) {
      const hits = [...t.places, ...t.harbors.map(q => q.h), ...t.mines].filter(redo);
      if (!hits.length) continue;
      for (const b of t.built) b?.ground?.dispose();
      t.built = []; this.shown = ''; this.building = null;
    }
  }

  private proto(key: string): Mesh {
    const [style, part, minor] = key.split('/') as [FactionCode | 'mine' | 'works', string, string?];
    let m = this.protos.get(key);
    if (!m) {
      const s = style === 'mine' ? MINE_KIT[part as MinePart]() : style === 'works' ? WORK_KIT[part as WorkPart]() : KIT[style][part as Part](), vd = new VertexData();
      vd.positions = s.positions; vd.normals = s.normals; vd.colors = s.colors; vd.indices = s.indices;
      m = new Mesh(`mapTown:${key}`, this.ctx.scene);
      vd.applyToMesh(m);
      m.material = minor ? this.solidV : this.solid; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.alwaysSelectAsActiveMesh = true;
      for (const l of this.lights) l.includedOnlyMeshes.push(m);
      this.protos.set(key, m);
    }
    return m;
  }

  /** Where a settlement's buildings stand in one view. */
  plan(p: Place, view: number): Layout { return (p.works ? worksLayout : layout)(p, this.around(p, view), VIEWS[view]); }

  private *build(t: Tile, view: number): Generator<void, Built> {
    const shares: Share[] = [], g = new GroundPaint(this.ctx.groundY);
    let packs = new Map<string, Item[]>();
    const share = (p: { hex?: string | undefined }): void => { shares.push({ hex: p.hex, packs: new Map([...packs].map(([k, a]) => [k, pack(a, this.ctx.groundY, BRIGHT[view]!)])), ground: g.take() }); packs = new Map(); };
    for (const p of t.places) {
      const l = this.plan(p, view);
      yield;
      this.layouts.set(`${view}|${p.id}`, l);
      if (!l.items.length) continue; // no room at all
      g.earth(p, l, this.site);
      for (const f of l.fields) g.field(f);
      for (const i of l.items) { const tall = TALL[i.part] ?? 0.62, k = i.part in WORK_KIT ? `works/${i.part}` : `${p.style}/${i.part}${t.minor ? '/v' : ''}`; if (tall) g.shadow(i, tall, SHADE[view]!); let a = packs.get(k); if (!a) packs.set(k, a = []); a.push(i); }
      share(p);
      yield;
    }
    for (const q of t.harbors) {
      const d = this.dock(q, view);
      for (const [x, z, r] of d.takes) g.yard(x, z, r, EARTH[q.h.style][0], this.site);
      for (const i of d.items) { if (i.part !== 'jetty') g.shadow(i, TALL[i.part] ?? 0.62, SHADE[view]!); const k = `${q.h.style}/${i.part}`; const a = packs.get(k); if (a) a.push(i); else packs.set(k, [i]); }
      share(q.h);
      yield;
    }
    for (const q of t.mines) {
      if (!this.shows(q, view)) continue;
      const d = this.dig(q, view);
      for (const [x, z, r] of d.takes) g.yard(x, z, r, MINE_EARTH, this.site);
      for (const i of d.items) { const tall = TALL[i.part] ?? 0.62, k = i.part in MINE_KIT ? `mine/${i.part}` : `${q.style}/${i.part}`, a = packs.get(k); if (tall) g.shadow(i, tall, SHADE[view]!); if (a) a.push(i); else packs.set(k, [i]); }
      share(q);
      yield;
    }
    return { shares, ground: g.mesh(this.ctx, t.minor ? this.flatV : this.flat), drawn: '1'.repeat(shares.length) };
  }

  /** Lay out the ground of the places that show, and nothing of the others. False when that is none. */
  private bare(b: Built): boolean {
    const on = b.shares.filter(s => this.seen(s)), key = b.shares.map(s => Number(this.seen(s))).join('');
    if (b.ground && key !== b.drawn) { b.drawn = key; b.ground.setIndices(on.flatMap(s => s.ground)); }
    return on.some(s => s.ground.length);
  }

  /** Show the tiles near the camera. `dist`: from the camera to the middle of the window, km; `px`: CSS px that a km takes there. */
  setView(eye: { x: number; y: number; z: number }, dist: number, px: number, seen: (x: number, z: number, r: number) => boolean): void {
    // A little slack, so a view does not flicker at its limit.
    const at = (p: number) => VIEW_PX.findIndex(v => p > v), now = at(px), slack = at(px * 1.06) === this.view || at(px / 1.06) === this.view;
    if (!slack || this.shown === '') this.view = now;
    const view = this.visible ? this.view : -1, fade = Math.min(1, Math.max(0, (px - VILLAGE_PX[1]) / (VILLAGE_PX[0] - VILLAGE_PX[1])));
    let near = view < 0 ? [] : this.tiles.filter(t => (!t.minor || fade > 0) && Math.hypot(t.x - eye.x, eye.y, t.z - eye.z) - TILE_KM * 0.7 < dist * REACH[t.minor ? 1 : 0] && seen(t.x, t.z, TILE_KM * 0.78));
    if (fade !== this.fade) {
      this.fade = fade;
      this.flatV.alpha = fade;
      for (const [k, m] of this.protos) if (k.endsWith('/v')) m.visibility = fade;
    }
    // Working out a new view takes time, so it is spread over many frames (step), nearest tiles first.
    const far = (t: Tile): number => Math.hypot(t.x - eye.x, t.z - eye.z);
    this.wait = near.filter(t => !t.built[view]).sort((a, b) => far(a) - far(b));
    // Until then a tile shows what it showed at the zoom before, so that no town blinks.
    const as = new Map(near.flatMap(t => { const v = t.built[view] ? view : [view + 1, view - 1].find(n => t.built[n]); return v === undefined ? [] : [[t, v] as const]; }));
    near = near.filter(t => as.has(t));
    near.sort((a, b) => this.tiles.indexOf(a) - this.tiles.indexOf(b));
    const key = `${view}:${near.map(t => `${this.tiles.indexOf(t)}${as.get(t) === view ? '' : `/${as.get(t)}`}`).join()}`;
    if (key === this.shown) return;
    this.shown = key;
    const all = new Map<string, { m: Float32Array; c: Float32Array }[]>();
    for (const t of this.tiles) t.built.forEach((b, v) => b?.ground?.setEnabled(as.get(t) === v && this.bare(b)));
    for (const t of near) for (const s of t.built[as.get(t)!]!.shares) if (this.seen(s)) for (const [k, v] of s.packs) { const a = all.get(k); if (a) a.push(v); else all.set(k, [v]); }
    for (const [k, m] of this.protos) if (!all.has(k)) m.setEnabled(false); // keeps its instances: an empty one would not compile
    for (const [k, parts] of all) {
      const m = this.proto(k), n = parts.reduce((s, q) => s + q.c.length / 4, 0), mats = new Float32Array(n * 16), cols = new Float32Array(n * 4);
      let o = 0;
      for (const q of parts) { mats.set(q.m, o * 16); cols.set(q.c, o * 4); o += q.c.length / 4; }
      m.thinInstanceSetBuffer('matrix', mats, 16, true);
      m.thinInstanceSetBuffer('color', cols, 4, true);
      if (k.endsWith('/v')) m.visibility = this.fade;
      m.setEnabled(true);
    }
  }

  /** Km from a settlement's middle to its edge as drawn now, or 0 when only its flat marker shows. */
  radius(p: Place): number { return this.view < 0 || !this.visible ? 0 : (this.layouts.get(`${this.view}|${p.id}`)?.radius ?? RADIUS[p.size] * VIEWS[this.view]!.room); }

  private readonly feet = new Map<string, [number, number]>();
  /** Dry ground just outside a settlement, on the side toward the camera and off to the right if it can be, where an army's banner hides least. */
  private foot(p: Place): [number, number] {
    const k = `${this.view}|${p.id}`, r = this.radius(p) + (p.founded ? 2 : 0.9) * VIEWS[this.view]!.grow, turns = p.founded ? SIDES : FRONT, at = (deg: number): [number, number] => [p.x + r * Math.cos((deg * Math.PI) / 180), p.z + r * Math.sin((deg * Math.PI) / 180)];
    let f = this.feet.get(k);
    if (!f) { f = at(turns.find(a => this.site.dry(...at(a))) ?? -48); this.feet.set(k, f); }
    return f;
  }
  /** Where to draw an army that is at x, z: beside a capital or town instead of on its roofs. It moves over little by little as the army comes near. */
  beside(x: number, z: number): [number, number] {
    if (this.view < 0 || !this.visible) return [x, z];
    // A small new town lies at its harbor, often far from the middle of the hex, and he would stand right before it.
    for (const { p } of this.fresh) {
      const w = p.post && this.seen(p) ? 1 - ramp((Math.hypot(p.post[0] - x, p.post[1] - z) - POST_KM[0]) / (POST_KM[1] - POST_KM[0])) : 0;
      if (w > 0) { const [fx, fz] = this.foot(p); return [x + w * (fx - x), z + w * (fz - z)]; }
    }
    let near: Place | null = null, d = Infinity;
    for (const p of this.majors) if (this.seen(p) && !p.founded) { const e = Math.hypot(p.x - x, p.z - z); if (e < d) { d = e; near = p; } }
    if (!near) return [x, z];
    const [fx, fz] = this.foot(near), r = Math.hypot(fx - near.x, fz - near.z), t = Math.min(1, Math.max(0, (d / r - 0.3) / 1.3)), w = 1 - t * t * (3 - 2 * t);
    return [x + w * (fx - near.x), z + w * (fz - near.z)];
  }

  /** Buildings drawn now, for the QA scripts. */
  get count(): number { let n = 0; for (const m of this.protos.values()) if (m.isEnabled()) n += m.thinInstanceCount; return n; }
  setVisible(on: boolean): void { this.visible = on; this.shown = ''; }
  private drop(): void { for (const t of this.tiles) for (const b of t.built) b?.ground?.dispose(); this.tiles.length = 0; this.fresh = []; this.wait = []; this.building = null; this.shown = ''; this.layouts.clear(); this.feet.clear(); this.docks.clear(); this.ports.length = 0; this.digs.clear(); this.mines.length = 0; }
  dispose(): void { this.drop(); for (const m of this.protos.values()) m.dispose(); for (const m of [this.solid, this.flat, this.solidV, this.flatV]) m.dispose(); for (const l of this.lights) l.dispose(); }
}

/** Matrices and a small spread of brightness for a list of buildings. */
function pack(items: readonly Item[], groundY: Site['groundY'], bright: number): { m: Float32Array; c: Float32Array } {
  const m = new Float32Array(items.length * 16), c = new Float32Array(items.length * 4);
  items.forEach((i, k) => { matrix(i, groundY, m, k * 16); const t = bright * (i.to ? 1 : 0.92 + 0.13 * i.tone); const [r, g, b] = i.tint ?? [1, 1, 1]; c.set([t * r, t * g, t * b * (0.97 + 0.05 * i.tone), 1], k * 4); });
  return { m, c };
}

/** The flat marks under a settlement, gathered into one see-through mesh that lies on the relief. */
class GroundPaint {
  private readonly pos: number[] = []; private readonly col: number[] = []; private readonly idx: number[] = [];
  constructor(private readonly groundY: Site['groundY']) {}
  private from = 0;
  /** The triangles added since the last call. */
  take(): number[] { const t = this.idx.slice(this.from); this.from = this.idx.length; return t; }
  private at(x: number, z: number, lift: number, c: Rgb, a: number): number { this.pos.push(x, this.groundY(x, z) + lift, z); this.col.push(c[0], c[1], c[2], a); return this.pos.length / 3 - 1; }

  /** Trodden earth: firm in the middle, ragged and fading at the edge, none on water. */
  earth(p: Place, l: Layout, site: Site): void {
    const [mid, edge] = EARTH[p.style], rnd = stream(`${p.id}:earth`), n = p.size < 3 ? 14 : p.size < 5 ? 28 : 40, rows = p.size < 3 ? [0, 0.55, 0.85, 1.15] : [0, 0.3, 0.6, 0.85, 1, 1.16], walled = l.wall.length > 0;
    const wob = Array.from({ length: n }, () => 0.86 + 0.28 * rnd()), first = this.pos.length / 3;
    for (const k of rows) for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n, w = l.wall[Math.round((i * l.wall.length) / n) % (l.wall.length || 1)], [ex, ez] = w ? [(w[0] - p.x) * 1.06, (w[1] - p.z) * 1.06] : [Math.cos(a) * (l.radius + 0.1) * wob[i]!, Math.sin(a) * (l.radius + 0.1) * wob[i]!];
      const x = p.x + ex * k, z = p.z + ez * k, t = Math.min(1, k), c: Rgb = [mid[0] + (edge[0] - mid[0]) * t, mid[1] + (edge[1] - mid[1]) * t, mid[2] + (edge[2] - mid[2]) * t];
      this.at(x, z, 0.1, c, k > 1.1 || !site.dry(x, z) ? 0 : walled ? 0.92 : k > 0.8 ? 0.55 : 0.85);
    }
    const tri = (a: number, b: number, c: number) => {
      const mid = (i: number, j: number) => site.dry((this.pos[3 * i]! + this.pos[3 * j]!) / 2, (this.pos[3 * i + 2]! + this.pos[3 * j + 2]!) / 2);
      if (mid(a, b) && mid(b, c) && mid(c, a)) this.idx.push(a, b, c);
    };
    for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < n; i++) { const a = first + k * n + i, b = first + k * n + ((i + 1) % n); tri(a, b, a + n); tri(b, b + n, a + n); }
  }

  /** A small round of trodden earth, for a quay. */
  yard(x: number, z: number, r: number, c: Rgb, site: Site): void {
    const n = 12, m = this.at(x, z, 0.1, c, site.dry(x, z) ? 0.85 : 0), ids = Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return this.at(x + r * 1.25 * Math.cos(a), z + r * 1.25 * Math.sin(a), 0.1, c, 0); });
    for (let i = 0; i < n; i++) this.idx.push(m, ids[i]!, ids[(i + 1) % n]!);
  }

  /** Ploughed strips in a crop's color. */
  field(f: Layout['fields'][number]): void {
    const c = Math.cos(f.turn), s = Math.sin(f.turn), base = CROPS[f.crop]!, rows = 6;
    for (let r = 0; r < rows; r++) {
      const v0 = -f.d + (2 * f.d * r) / rows, v1 = v0 + (2 * f.d) / rows, k = r % 2 ? 0.8 : 1.06, col: Rgb = [base[0] * k, base[1] * k, base[2] * k], q = ([[-f.w, v0], [0, v0], [f.w, v0], [-f.w, v1], [0, v1], [f.w, v1]] as const).map(([u, v]) => this.at(f.x + u * c - v * s, f.z + u * s + v * c, 0.1, col, 0.9));
      this.idx.push(q[0]!, q[1]!, q[3]!, q[1]!, q[4]!, q[3]!, q[1]!, q[2]!, q[4]!, q[2]!, q[5]!, q[4]!);
    }
  }

  /** A shadow falling east, away from the light on the relief. */
  shadow(i: Item, tall: number, alpha: number): void {
    const h = tall * i.scale * 0.8, sx = h, sz = -0.12 * h, foot: [number, number][] = i.to ? [[i.x, i.z], [i.to[0], i.to[1]]] : floorOf(i);
    const hull = convex([...foot, ...foot.map(([x, z]): [number, number] => [x + sx, z + sz])]), dark: Rgb = [0.1, 0.08, 0.07], ids = hull.map(([x, z]) => this.at(x, z, 0.13, dark, alpha));
    for (let k = 1; k < ids.length - 1; k++) this.idx.push(ids[0]!, ids[k]!, ids[k + 1]!);
  }

  mesh(ctx: MapContext, mat: StandardMaterial): Mesh | null {
    if (!this.idx.length) return null;
    const m = new Mesh('mapTownGround', ctx.scene), vd = new VertexData();
    vd.positions = this.pos; vd.colors = this.col; vd.indices = this.idx;
    vd.applyToMesh(m);
    m.hasVertexAlpha = true; m.material = mat; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.alphaIndex = 3; m.freezeWorldMatrix();
    return m;
  }
}

function convex(p: [number, number][]): [number, number][] {
  const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts: [number, number][]) => { const h: [number, number][] = []; for (const v of pts) { while (h.length > 1 && turn(h[h.length - 2]!, h[h.length - 1]!, v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
  return [...half(q), ...half(q.reverse())];
}
