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
import { craftShape, isCraft } from '../settlements/crafts';
import { altered, cityLayout, citySteps, clearing, keyOf } from '../settlements/grown';
import { KIT, type AnyPart, type CampPart, type MinePart, type Part, type WorkPart } from '../settlements/kit';
import { findMine, MINE_KIT, mineLayout, mineRadius, type MineLayout, type MinePlace } from '../settlements/mines';
import { floorOf, layout, matrix, RADIUS, stream, VIEWS, type Item, type Layout, type Place, type Site } from '../settlements/layout';
import { findLanding, harborLayout, slipLayout, type HarborLayout, type HarborPlace, type HarborSite, type Landing } from '../settlements/harbor';
import type { Rgb } from '../settlements/solid';
import { isStone, stoneShape } from '../settlements/stone';
import { CAMP_KIT, campLayout } from '../settlements/camp';
import { WORK_KIT, worksLayout } from '../settlements/works';
import { ALL, type Known } from '../holdings';
import { momentOf, type Moment } from './moment';
import { Hearths } from './hearths';
import { rise, type Riser } from './rise';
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
const TALL: Partial<Record<AnyPart, number>> = { cut: 0.7, seam: 0, adit: 0.8, vein: 0, frame: 1.7, windlass: 0.6, heap: 0.35, sluice: 0.4, kiln: 0.9, bloom: 0.75, landmark: 1.9, second: 0.9, market: 0.45, hall: 0.8, tower: 1.2, gate: 1.1, rampart: 1.1, bastion: 1.7, ram: 1.3, roof: 1.3, engine0: 1.2, stakes: 0.5, fire: 0.5, portal: 1.9, plant: 0.6, beacon: 1.7, wall: 0.7, ship: 0.7, skiff: 0.1, hut: 0.45, plot: 0.12, bones: 0.5, shell: 0.6, cover: 0, tent: 0.45, band: 0, lumber: 0.35, hoist: 0.9, pole: 1.3, flag: 0, char: 0.25, smoke: 0, scaffold: 0.9, course: 0.35, limekiln: 0.55, dust: 0, barracks: 0.6, barracks2: 0.5, range: 0.4, stables: 0.5, stables2: 0.45, stalls: 0.45, stalls2: 0.6, granary: 0.95, granary2: 0.95, slip: 0.6, foundry: 1.4, foundry2: 1.7, forge: 1.1, forge2: 1.3 };

/** Where an army stands beside a place, degrees from east toward north, the best first. Beside a small new town he stands to one side, for he is taller than all of it. */
const FRONT = [-48, -70, -25, -95, -120, -140, 0, -165, 25, 180, 60, 120], SIDES = [-14, -166, 4, 176, -30, -150, 20, 160, -60, -120, -90];
/** He stands there while he is within the first of the middle of its hex, and on his own way past the second, km. */
const POST_KM = [4.5, 8] as const;
const ramp = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
interface Port { h: HarborPlace; at: Landing }
/** What one place adds to its tile: its buildings by kind, and its pieces of the ground mesh. */
interface Share { hex?: string | undefined; /** The place it is of, when that is in no tile of its own. */ id?: string; packs: Map<string, { m: Float32Array; c: Float32Array }>; ground: number[] }
interface Built { shares: Share[]; ground: Mesh | null; /** Which shares the ground mesh shows now. */ drawn: string }
interface Tile { x: number; z: number; minor: boolean; places: Place[]; harbors: Port[]; mines: MinePlace[]; /** One for each view, worked out when first needed. */ built: (Built | undefined)[]; /** Laid out before it takes the place of another: the layouts by view, which count from then on. */ ahead?: Layout[] }
/** A place in a tile of its own, because it was founded, has grown or has built something in this campaign. */
interface Own { p: Place; tile: Tile; /** What it is to become. Until that is laid out and he can see it, it stays as it is. */ next?: { p: Place; tile: Tile }; /** It has never been on the map: all of it comes up. */ bare?: true; /** How it was before it changed last, to show that once more. Null: it was not there. */ was?: Place | null }
/** The buildings of one place on their way up, and those that go. */
interface Show { own: Own; view: number; /** What stays as it was, by kind. */ kept: Share['packs']; risers: Riser[]; t: number; end: number; /** The ground from before, under the new one until that has come up. */ old: Mesh | null; from: number; foot: [number, number] | null }

/** How an army stands beside a place. `half`: from its middle to its edge, km. `side`: 1 east, -1 west. `rank`: how many stand between it and the place, each taking `room` km. */
export interface Berth { readonly half: number; readonly room: number; readonly side: 1 | -1; readonly rank: number }
/** Such a place as found: the side, the rank, how far toward the camera in shares of the radius, and how much of his breadth is clear of the houses. */
type Post = readonly [side: number, rank: number, deep: number, clear: number];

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
    const turn = b ? undefined : this.due();
    if (turn) b = this.building = { t: turn.next!.tile, view: this.view, steps: this.build(turn.next!.tile, this.view) };
    if (!b) { const t = this.wait.find(x => !x.built[this.view]); if (!t || this.view < 0) { this.wait = []; return false; } b = this.building = { t, view: this.view, steps: this.build(t, this.view) }; }
    const s = b.steps.next();
    if (!s.done) return false;
    if (this.building === b) { b.t.built[b.view] = s.value; this.building = null; const o = b.t.ahead && this.owns.get(b.t.places[0]!.id); if (o && o.next?.tile === b.t) this.change(o, b.view); else if (this.mine(b.t)) this.onChange(); }
    this.wait = this.wait.filter(x => x !== b.t);
    return true;
  }
  get busy(): boolean { return this.wait.length > 0 || !!this.due() || !!this.building?.t.ahead; }
  private majors: Place[] = []; private all: readonly Place[] = [];
  /**
   * The places that are not as their files have them, each in a tile of its own, so that no other place is laid out again when
   * one changes: towns founded in this campaign (#316), and cities that have grown or built something, or are at it (#352).
   */
  private readonly owns = new Map<string, Own>();
  /**
   * Draw these beside what the files have, or in its place. `live`: he sees it happen. Each then stays as it was until it is on
   * the screen, and changes before his eyes. Otherwise it is there at once.
   */
  setOwn(list: readonly Place[], live: boolean): void {
    const now = new Set(list.map(p => p.id));
    for (const [id, o] of this.owns) if (!now.has(id)) this.release(id, o);
    for (const p of list) {
      const o = this.owns.get(p.id), tile = (): Tile => ({ x: p.x, z: p.z, minor: false, places: [p], harbors: [], mines: [], built: [] });
      if (o && (o.next?.p ?? o.p) === p) continue;
      if (o?.p === p) { this.cancel(o); continue; }
      if (o) {
        this.cancel(o);
        o.next = { p, tile: { ...tile(), ahead: [] } };
        if (!live) this.change(o, -1);
      } else {
        const file = this.byId(p.id), made: Own = { p: file ? { ...file } : p, tile: tile() }; // a copy, because `restyle` changes the file's own
        this.owns.set(p.id, made);
        if (!file && !p.slip && !p.camp) this.majors.push(p);
        if (live) { // what the files have is in the tile of its neighbors, and stays there for now
          made.tile.places = []; made.next = { p, tile: { ...tile(), ahead: [] } };
          if (!file) made.bare = true;
          continue;
        }
        made.p = p; this.tiles.push(made.tile);
        if (file) { this.gone.add(p.id); this.forget(p.id); }
      }
    }
    this.shown = '';
  }
  /** Places of the files that are drawn from a tile of their own now. */
  private readonly gone = new Set<string>();
  private byId(id: string): Place | undefined { return this.majors.find(p => p.id === id && !p.founded); }
  private cancel(o: Own): void { if (!o.next) return; for (const b of o.next.tile.built) b?.ground?.dispose(); if (this.building?.t === o.next.tile) this.building = null; delete o.next; }
  private release(id: string, o: Own): void {
    this.cancel(o); this.finish(o);
    for (const b of o.tile.built) b?.ground?.dispose();
    this.drop1(o.tile); this.owns.delete(id); this.forget(id);
    const i = this.majors.findIndex(p => p.id === id && p.founded);
    if (i >= 0) this.majors.splice(i, 1);
    if (this.gone.delete(id)) for (const t of this.tiles) if (t.places.some(p => p.id === id)) { for (const b of t.built) b?.ground?.dispose(); t.built = []; if (this.building?.t === t) this.building = null; }
  }
  private drop1(tile: Tile): void { const i = this.tiles.indexOf(tile); if (i >= 0) this.tiles.splice(i, 1); if (this.building?.t === tile) this.building = null; this.wait = this.wait.filter(t => t !== tile); }
  /** Whether a point is well inside the window. The map tells. */
  inSight: (x: number, z: number) => boolean = () => true;
  /** Changes wait: `all` while a card lies over the map, or one place while the camera is on its way there. */
  private held: 'all' | string | null = null;
  hold(what: 'all' | string | null): void { this.held = what; }
  /** Called when a place changes before his eyes. `km`: from its middle to its edge. */
  onMoment: (p: Place, what: Moment, km: number) => void = () => {};
  /** Let a place that has changed do it once more, when it is let go of (`hold`). False when there is nothing to see again; what burns is burning still. */
  again(id: string): boolean {
    const o = this.owns.get(id);
    if (!o) return false;
    this.hold(id);
    if (o.next) return true;
    if (o.was === undefined || o.p.city?.burnt || o.p.works?.burnt || this.calm) return false;
    const now = o.p, tile = (p: Place | null): Tile => ({ x: now.x, z: now.z, minor: false, places: p ? [p] : [], harbors: [], mines: [], built: [] });
    if (o.was) { 
      const back = tile(o.was), steps = (o.next = { p: o.was, tile: back }, this.change(o, -1), this.build(back, 1));
      // At once in the middle view, which stands in for the other two until they are worked out, so that the city is never gone.
      for (let s = steps.next(); ; s = steps.next()) if (s.done) { back.built[1] = s.value; break; }
    } else { this.finish(o); for (const b of o.tile.built) b?.ground?.dispose(); this.drop1(o.tile); this.forget(id); o.tile = tile(null); this.tiles.push(o.tile); o.bare = true; }
    o.next = { p: now, tile: { ...tile(now), ahead: [] } };
    delete o.was; this.shown = '';
    return true;
  }
  /** The places whose change he has not seen yet. */
  unseen(): string[] { return [...this.owns].flatMap(([id, o]) => (o.next ? [id] : [])); }
  /** Where a place is drawn, as he knows it. */
  drawnAt(id: string): { readonly x: number; readonly z: number; readonly style: FactionCode; readonly km: number } | null { const p = this.owns.get(id)?.p ?? this.majors.find(x => x.id === id); return p ? { x: p.x, z: p.z, style: p.style, km: this.radius(p) || RADIUS[p.size] } : null; }
  /** The next place that is to change before his eyes, once it shows there as it was. One at a time is laid out. */
  private due(): Own | undefined {
    if (this.view < 0 || !this.visible || this.held === 'all') return undefined;
    for (const o of this.owns.values()) if (o.next && this.held !== o.p.id && !this.shows_.some(x => x.own === o) && this.seen(o.next.p) && (o.bare || this.layouts.has(`${this.view}|${o.p.id}`)) && this.inSight(o.next.p.x, o.next.p.z)) return o;
    return undefined;
  }
  private shows_: Show[] = [];
  /** Called when a place has changed on the map, for the trees and the names. */
  onChange: () => void = () => {};
  /** What a place is to become takes the place of what it was. `view`: the one it was laid out for, with everything rising; -1 for no show. */
  private change(o: Own, view: number): void {
    const { p, tile } = o.next!, prior = o.bare ? undefined : o.p, other = o.p.style !== p.style, before = view < 0 ? undefined : this.layouts.get(`${view}|${p.id}`), after = tile.ahead?.[view], had = o.tile, first = !this.tiles.includes(had);
    this.finish(o);
    const from = view < 0 || !before ? 0 : before.radius, foot = view < 0 || !before || p.slip || p.camp ? null : this.foot(o.p);
    let old: Mesh | null = null;
    if (after && before && !p.slip && !p.camp && !other) { const g = new GroundPaint(this.ctx.groundY); this.paint(g, o.p, before, view); g.take(); old = g.mesh(this.ctx, this.flat); }
    for (const b of had.built) b?.ground?.dispose();
    if (!first) this.drop1(had);
    if (this.byId(p.id)) this.gone.add(p.id);
    const i = this.majors.findIndex(x => x.id === p.id && x.founded);
    if (i >= 0 && p.founded) this.majors[i] = p;
    this.forget(p.id);
    o.was = prior ?? null; o.p = p; o.tile = tile; delete o.next;
    tile.ahead?.forEach((l, v) => this.layouts.set(`${v}|${p.id}`, l)); delete tile.ahead;
    this.tiles.push(tile);
    const known = !!before || o.bare; delete o.bare;
    if (after && known && !this.calm) {
      // A new holder's people do not build the city anew before his eyes: it is theirs at once, and only the fires come up.
      const s = rise(other ? after.items.filter(i => i.part !== 'char' && i.part !== 'smoke') : before?.items ?? [], after.items, p, p.style);
      if (s.risers.length) this.shows_.push({ own: o, view, kept: this.packed(s.kept, p, view, false), risers: s.risers, t: 0, end: s.end, old, from, foot }); else old?.dispose();
    } else old?.dispose();
    this.shown = ''; this.stoke = true;
    this.onChange();
    const what = view < 0 || !known ? null : prior ? momentOf(prior, p) : p.works?.burnt ? 'lost' : p.works || p.city?.work || p.camp ? null : p.slip ? 'shipyard' : p.founded ? 'founded' : null;
    if (what) this.onMoment(p, what, this.radius(p) || RADIUS[p.size]);
  }
  /** Someone who wants no movement on the screen gets the new picture at once. */
  private readonly calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private finish(o?: Own): void {
    const over = this.shows_.filter(s => !o || s.own === o);
    if (!over.length) return;
    for (const s of over) { s.old?.dispose(); const g = s.own.tile.built[s.view]?.ground; if (g) g.visibility = 1; }
    this.shows_ = this.shows_.filter(s => !over.includes(s));
    if (!this.shows_.length) for (const [k, m] of this.protos) if (k.startsWith('~')) m.setEnabled(false);
    this.shown = ''; this.onChange();
  }
  /** One more frame of what rises. True while the map has to be drawn again. */
  animate(dt: number): boolean {
    if (!this.shows_.length) return false;
    for (const s of this.shows_) s.t += dt;
    for (const s of [...this.shows_]) if (s.t >= s.end || s.view !== this.view || !this.visible) this.finish(s.own);
    const by = new Map<string, { r: Riser; t: number }[]>();
    for (const s of this.shows_) {
      const g = s.own.tile.built[s.view]?.ground;
      if (g) g.visibility = ramp(s.t / Math.min(2.2, s.end * 0.6));
      for (const r of s.risers) { const k = this.keyFor(r.item.part, r.style, false); const l = by.get(k); if (l) l.push({ r, t: s.t }); else by.set(k, [{ r, t: s.t }]); }
    }
    for (const [k, m] of this.protos) if (k.startsWith('~') && !by.has(k.slice(1))) m.setEnabled(false);
    for (const [k, list] of by) {
      const m = this.proto(`~${k}`), n = list.length, has = this.stage.get(k), at = has && has.m.length === n * 16 ? has : { m: new Float32Array(n * 16), c: new Float32Array(n * 4) };
      list.forEach(({ r, t }, i) => {
        r.at ??= pack([r.item], this.ctx.groundY, BRIGHT[this.view]!);
        const h = r.height(t), o = i * 16, w = h > 0.003 ? r.width(t) : 0;
        for (let q = 0; q < 16; q++) at.m[o + q] = r.at.m[q]! * (q < 4 || (q > 7 && q < 12) ? w : q < 8 ? w && h : 1);
        at.c.set(r.at.c, i * 4);
      });
      if (at !== has || m.thinInstanceCount !== n) { this.stage.set(k, at); m.thinInstanceSetBuffer('matrix', at.m, 16, false); m.thinInstanceSetBuffer('color', at.c, 4, false); } else { m.thinInstanceBufferUpdated('matrix'); m.thinInstanceBufferUpdated('color'); }
      m.setEnabled(true);
    }
    return true;
  }
  /** The foundries and forges at work, by place (#359). They glow and smoke; all others are dark. */
  setLit(lit: ReadonlyMap<string, readonly ('foundry' | 'forge')[]>): void { this.lit = lit; this.stoke = true; }
  private lit: ReadonlyMap<string, readonly ('foundry' | 'forge')[]> = new Map();
  private readonly hearths: Hearths;
  /** What is lit has to be looked up anew. */ private stoke = false;
  private since = 0; private rests = 0;
  /** Some time passes over the fires, before a frame is drawn. `rested`: nothing but them and the banners has moved. */
  burn(dt: number, rested: boolean): void {
    this.since = 0; if (!rested) this.rests = 0;
    if (this.stoke) {
      this.stoke = false;
      const at = new Map<string, Item>();
      if (this.visible && this.view >= 0) for (const [id, works] of this.lit) {
        const o = this.owns.get(id); if (!o || !this.seen(o.p) || o.p.city?.burnt) continue;
        const new_ = new Set(this.shows_.find(s => s.own === o)?.risers.map(r => keyOf(r.item)));
        for (const i of this.layouts.get(`${this.view}|${id}`)?.items ?? []) if (works.some(w => i.part === w || i.part === `${w}2`) && !new_.has(keyOf(i))) at.set(`${this.view}|${id}|${i.part}`, i);
      }
      this.hearths.set(at, this.calm);
    }
    if (this.hearths.any || this.burning) this.hearths.tick(this.calm ? 0 : dt, BRIGHT[Math.max(0, this.view)]!);
    this.burning = this.hearths.any;
  }
  private burning = false;
  /** Whether the smoke asks for a frame of its own: a few times a second, where it can be seen, and on a phone not for ever. */
  stirs(dt: number, small: boolean): boolean {
    this.since += dt; this.rests += dt;
    if (!this.burning || this.calm || document.hidden || this.since < 1 / (small ? 9 : 15) || (small && this.rests > 25)) return false;
    for (const [x, z] of this.hearths.spots()) if (this.inSight(x, z)) return true;
    return false;
  }
  /** The numbers of what rises, by kind. */
  private readonly stage = new Map<string, { m: Float32Array; c: Float32Array }>();
  /** How far a place on the move has come, 0 to 1, or null. */
  private moving(id: string): { s: Show; k: number } | null { const s = this.shows_.find(x => x.own.p.id === id); return s ? { s, k: ramp(s.t / (s.end * 0.7)) } : null; }
  /** Ground without trees round what has changed. */
  cuts(): [number, number, number][] { return [...this.owns.values()].flatMap(o => [0, 1, 2].flatMap(v => { const l = this.layouts.get(`${v}|${o.p.id}`); return l ? clearing(o.p, l) : []; })); }
  private forget(id: string): void { this.asides.delete(id); for (const m of [this.layouts, this.feet, this.docks, this.digs]) for (const v of [0, 1, 2]) m.delete(`${v}|${id}`); }
  private known: Known = ALL;
  private seen(p: { hex?: string | undefined }): boolean { return !p.hex || this.known(p.hex); }
  private drawn(s: Share): boolean { return this.seen(s) && !(s.id && this.gone.has(s.id)); }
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
  /** The land as a town sees it: a harbor's quay and sheds and a mine were there first, and so was a shipyard when the town grew. */
  private around(p: Place, view: number, slips = true): Site {
    const near = this.ports.filter(q => Math.hypot(q.at.x - p.x, q.at.z - p.z) < 30).flatMap(q => this.dock(q, view).takes);
    if (p.founded || p.camp || altered(p)) for (const o of this.all) if (o.id !== p.id && Math.hypot(o.x - p.x, o.z - p.z) < 30) near.push([o.x, o.z, RADIUS[o.size] * (o.village ? 0.7 : 1.1)]); // they were there before it
    if (slips) for (const o of this.owns.values()) if (o.p.slip && Math.hypot(o.p.x - p.x, o.p.z - p.z) < 30) for (const i of this.slipAt(o.next?.p ?? o.p, view)) if (i.part !== 'smoke') near.push([i.x, i.z, i.scale]);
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
    this.hearths = new Hearths(ctx, this.solid, this.lights);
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
    const redo = (x: { id: string; style: FactionCode }): boolean => { const s = styles.get(x.id); if (!s || s === x.style) return false; x.style = s; if (!this.owns.has(x.id)) this.forget(x.id); return true; };
    for (const t of this.tiles) {
      if (this.mine(t)) continue; // the map says anew what stands there
      const hits = [...t.places, ...t.harbors.map(q => q.h), ...t.mines].filter(redo);
      if (!hits.length) continue;
      for (const b of t.built) b?.ground?.dispose();
      t.built = []; this.shown = ''; this.building = null;
    }
  }

  private mine(t: Tile): boolean { for (const o of this.owns.values()) if (o.tile === t) return true; return false; }
  private keyFor(part: AnyPart, style: FactionCode, minor: boolean): string { return part in WORK_KIT || part in CAMP_KIT ? `works/${part}` : `${style}/${part}${minor ? '/v' : ''}`; }
  /** One mesh for each kind of building. A `~` before its key: another of the same kind, for the ones that are on their way up. */
  private proto(key: string): Mesh {
    const [style, part, minor] = key.replace('~', '').split('/') as [FactionCode | 'mine' | 'works', string, string?];
    let m = this.protos.get(key);
    if (!m) {
      const s = style === 'mine' ? MINE_KIT[part as MinePart]() : style === 'works' ? (WORK_KIT[part as WorkPart] ?? CAMP_KIT[part as CampPart])() : isCraft(part) ? craftShape(style, part) : isStone(part) ? stoneShape(style, part) : KIT[style][part as Part](), vd = new VertexData();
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
  plan(p: Place, view: number): Layout { return p.slip ? { items: this.slipAt(p, view), fields: [], radius: 0, wall: [] } : (p.camp ? campLayout : p.works ? worksLayout : altered(p) ? cityLayout : layout)(p, this.around(p, view), VIEWS[view]); }
  /** A shipyard's slip at its harbor, clear of the quay and of the town as it was when the campaign began. */
  private slipAt(p: Place, view: number): Item[] {
    let have = this.slips.get(p); if (!have) this.slips.set(p, have = []);
    return have[view] ??= ((): Item[] => {
      const q = this.ports.find(x => x.h.id === p.slip), work = p.city?.work;
      if (!q) return [];
      const homes = this.majors.filter(t => Math.hypot(t.x - q.at.x, t.z - q.at.z) < 16).flatMap(t => { const was: Place = { id: t.id, x: t.x, z: t.z, style: t.style, size: t.born ?? t.size }; return layout(was, this.around(was, view, false), VIEWS[view]).items; });
      return slipLayout(q.at, this.site, VIEWS[view]!, [...this.dock(q, view).items, ...homes], { ...(work && { turns: work.turns }), burnt: !!p.city?.burnt }) ?? [];
    })();
  }
  private readonly slips = new WeakMap<Place, Item[][]>();

  private *build(t: Tile, view: number): Generator<void, Built> {
    const shares: Share[] = [], g = new GroundPaint(this.ctx.groundY);
    let packs = new Map<string, Item[]>();
    const share = (p: { hex?: string | undefined }, id?: string): void => { shares.push({ hex: p.hex, ...(id && { id }), packs: new Map([...packs].map(([k, a]) => [k, pack(a, this.ctx.groundY, BRIGHT[view]!)])), ground: g.take() }); packs = new Map(); };
    const own = !!t.ahead || this.mine(t);
    for (const p of t.places) {
      if (!own && this.gone.has(p.id)) continue;
      const l = altered(p) && !p.works && !p.slip ? yield* citySteps(p, this.around(p, view), VIEWS[view]!) : this.plan(p, view);
      yield;
      if (t.ahead) t.ahead[view] = l; else this.layouts.set(`${view}|${p.id}`, l);
      if (!l.items.length) continue; // no room at all
      this.paint(g, p, l, view);
      for (const i of l.items) { const k = this.keyFor(i.part, p.style, t.minor); let a = packs.get(k); if (!a) packs.set(k, a = []); a.push(i); }
      share(p, own || p.village ? undefined : p.id);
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

  /** The trodden ground of a place, its fields, and the shadows of its buildings. */
  private paint(g: GroundPaint, p: Place, l: Layout, view: number): void {
    if (!p.slip && !p.camp) g.earth(p, l, this.site); else if (p.slip) for (const i of l.items) if (i.part !== 'smoke') g.yard(i.x, i.z, i.scale * 1.1, EARTH[p.style][0], this.site);
    for (const [x, z, r] of l.yards ?? []) g.yard(x, z, r, EARTH[p.style][0], this.site);
    for (const f of l.fields) g.field(f);
    for (const i of l.items) { const tall = TALL[i.part] ?? 0.62; if (tall) g.shadow(i, tall, SHADE[view]!); }
  }
  private packed(items: readonly Item[], p: Place, view: number, minor: boolean): Share['packs'] {
    const by = new Map<string, Item[]>();
    for (const i of items) { const k = this.keyFor(i.part, p.style, minor), a = by.get(k); if (a) a.push(i); else by.set(k, [i]); }
    return new Map([...by].map(([k, a]) => [k, pack(a, this.ctx.groundY, BRIGHT[view]!)]));
  }

  /** Lay out the ground of the places that show, and nothing of the others. False when that is none. */
  private bare(b: Built): boolean {
    const on = b.shares.filter(s => this.drawn(s)), key = b.shares.map(s => Number(this.drawn(s))).join('');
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
    this.shown = key; this.stoke = true;
    const all = new Map<string, { m: Float32Array; c: Float32Array }[]>();
    for (const t of this.tiles) t.built.forEach((b, v) => b?.ground?.setEnabled(as.get(t) === v && this.bare(b)));
    for (const t of near) for (const s of t.built[as.get(t)!]!.shares) if (this.drawn(s)) for (const [k, v] of this.shows_.find(x => x.own.tile === t && x.view === as.get(t))?.kept ?? s.packs) { const a = all.get(k); if (a) a.push(v); else all.set(k, [v]); }
    for (const [k, m] of this.protos) if (!all.has(k) && !k.startsWith('~')) m.setEnabled(false); // keeps its instances: an empty one would not compile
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
  radius(p: Place): number {
    if (this.view < 0 || !this.visible) return 0;
    const now = this.layouts.get(`${this.view}|${p.id}`)?.radius ?? RADIUS[(this.owns.get(p.id)?.p ?? p).size] * VIEWS[this.view]!.room, on = this.moving(p.id);
    return on && on.s.from ? on.s.from + (now - on.s.from) * on.k : now;
  }

  private readonly feet = new Map<string, [number, number]>();
  /** Dry ground just outside a settlement, on the side toward the camera and off to the right if it can be, where an army's banner hides least. */
  private foot(p: Place): [number, number] {
    const on = this.moving(p.id);
    if (on?.s.foot) { const [x0, z0] = on.s.foot, [x1, z1] = this.stand(p); return [x0 + (x1 - x0) * on.k, z0 + (z1 - z0) * on.k]; }
    return this.stand(p);
  }
  private stand(p: Place): [number, number] {
    const k = `${this.view}|${p.id}`, r = (this.layouts.get(k)?.radius ?? this.radius(p)) + (p.founded ? 2 : 0.9) * VIEWS[this.view]!.grow, turns = p.founded ? SIDES : FRONT, at = (deg: number): [number, number] => [p.x + r * Math.cos((deg * Math.PI) / 180), p.z + r * Math.sin((deg * Math.PI) / 180)];
    let f = this.feet.get(k);
    if (!f) { f = at(turns.find(a => this.site.dry(...at(a))) ?? -48); this.feet.set(k, f); }
    return f;
  }
  /**
   * Where a man stands who must hide nothing of the place: to one side of it, a little toward the camera, because he is far taller
   * than its houses and covers whatever lies behind him. On dry ground, on the other side where this one is water.
   */
  private aside(p: Place, m: Berth): [number, number] {
    const r = this.radius(p), first = p.camp ? (p.camp.face[0] > 0 ? -1 : 1) : m.side, at = (side: number, rank: number, deep: number, clear: number): [number, number] => [p.x + side * (r * (p.founded ? 1.3 : p.camp ? 0.86 : 1.02) + m.half * clear + rank * m.room), p.z - deep * r];
    const key = `${this.view}|${first}|${m.rank}|${Math.round(m.half)}`;
    let had = this.asides.get(p.id); if (!had) this.asides.set(p.id, had = new Map());
    let c = had.get(key);
    if (c === undefined) {
      const dry = (q: Post): boolean => { const [x, z] = at(...q); return [-0.8, 0, 0.8].every(d => this.site.dry(x + d, z)); }, far = m.rank ? m.rank + 1 : 0;
      const clear = [0.5, 0.2, 0.8, -0.1, 1.2, 1.6], tight = [0.5, 0.9, 1.4]; // on a narrow shore he may stand closer and hide a little of it
      c = [...clear.map((d): Post => [first, m.rank, d, 1]), ...clear.map((d): Post => [-first, far, d, 1]), ...tight.flatMap((d): Post[] => [[first, 0, d, 0.3], [-first, 0, d, 0.3]])].find(dry) ?? null;
      had.set(key, c);
    }
    return c ? at(...c) : this.foot(p);
  }
  private readonly asides = new Map<string, Map<string, Post | null>>();
  /** Where to draw an army that is at x, z: beside a capital or town instead of on its roofs. It moves over little by little as the army comes near. `man`: how much room he takes, and on which side of the place he stands. */
  beside(x: number, z: number, man?: Berth): [number, number] {
    if (this.view < 0 || !this.visible) return [x, z];
    // A small new town lies at its harbor, often far from the middle of the hex, and he would stand right before it.
    for (const { p } of this.owns.values()) {
      if (p.slip) continue;
      const w = (p.founded || p.camp) && p.post && this.seen(p) ? 1 - ramp((Math.hypot(p.post[0] - x, p.post[1] - z) - POST_KM[0]) / (POST_KM[1] - POST_KM[0])) : 0;
      if (w > 0) { const [fx, fz] = man ? this.aside(p, man) : this.foot(p); return [x + w * (fx - x), z + w * (fz - z)]; }
    }
    let near: Place | null = null, d = Infinity;
    for (const p of this.majors) if (this.seen(p) && !p.founded) { const e = Math.hypot(p.x - x, p.z - z); if (e < d) { d = e; near = p; } }
    if (!near) return [x, z];
    const [fx, fz] = this.foot(near), r = Math.hypot(fx - near.x, fz - near.z), t = Math.min(1, Math.max(0, (d / r - 0.3) / 1.3)), w = 1 - t * t * (3 - 2 * t);
    const [sx, sz] = man && w > 0 ? this.aside(near, man) : [fx, fz];
    return [x + w * (sx - near.x), z + w * (sz - near.z)];
  }

  /** Buildings drawn now, for the QA scripts. */
  get count(): number { let n = 0; for (const m of this.protos.values()) if (m.isEnabled()) n += m.thinInstanceCount; return n; }
  setVisible(on: boolean): void { this.visible = on; this.shown = ''; this.stoke = true; }
  private drop(): void { for (const t of this.tiles) for (const b of t.built) b?.ground?.dispose(); for (const o of this.owns.values()) this.cancel(o); this.finish(); this.tiles.length = 0; this.owns.clear(); this.gone.clear(); this.wait = []; this.building = null; this.shown = ''; this.layouts.clear(); this.feet.clear(); this.asides.clear(); this.docks.clear(); this.ports.length = 0; this.digs.clear(); this.mines.length = 0; }
  dispose(): void { this.drop(); this.hearths.dispose(); for (const m of this.protos.values()) m.dispose(); for (const m of [this.solid, this.flat, this.solidV, this.flatV]) m.dispose(); for (const l of this.lights) l.dispose(); }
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
