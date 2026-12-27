// Draws the film of a sea battle on the map (#319): the real ships of both sides from Art's shapes, their wakes, the water
// and wood a ram throws up, the men who go over a bridge, and the winner's flag on a ship he has taken. What every ship
// does and when is in src/render/campaign/sea-film.ts. This only puts it on the screen for a moment `t`.
//
// All ships that look alike are one mesh drawn many times, and so are the foam, the drops and the men, so a battle of any
// size is a few dozen draw calls. It is loaded when the first battle is shown, and frees everything when it is over.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { FactionCode } from '../../../shared/hexmap';
import { onMap, type Fight, type Ground, type Now } from '../../campaign/sea-film';
import { flagPose, marineMesh, prizeFlag, SHIP_PARTS, shipMeshes, shipPose, SHIPS, waterline, wearOf, type Sailing, type ShipId } from '../../style/ships/load';
import { GROUP, type MapContext } from './layer';
import { LONG, LOOKS } from './ship-size';

/** Marks behind a ship, and seconds between two of them. */
const WAKE = 12, WAKE_S = 0.15;
/** Drops and pieces of wood of one splash. */
const DROPS = 34, WOOD = 9;
/** How many go over a bridge, and how big they are drawn, beside the marines on Art's deck. */
const CREW = 8, MAN = 1.35;

/** Many copies of one small mesh, each with its own place and color, filled anew each frame. */
class Many {
  private readonly mats: Float32Array; private readonly cols: Float32Array; n = 0;
  constructor(readonly mesh: Mesh, private readonly max: number) {
    this.mats = new Float32Array(16 * max); this.cols = new Float32Array(4 * max);
    mesh.thinInstanceSetBuffer('matrix', this.mats, 16, false); mesh.thinInstanceSetBuffer('color', this.cols, 4, false);
    mesh.thinInstanceCount = 1; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; mesh.renderingGroupId = GROUP.highlight;
  }
  /** The three axes of the copy, its place and its color. */
  add(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, x: number, y: number, z: number, r: number, g: number, b: number, a: number): void {
    if (this.n >= this.max) return;
    const o = this.n * 16, m = this.mats, q = this.n++ * 4;
    m[o] = ax; m[o + 1] = ay; m[o + 2] = az; m[o + 4] = bx; m[o + 5] = by; m[o + 6] = bz; m[o + 8] = cx; m[o + 9] = cy; m[o + 10] = cz; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    this.cols[q] = r; this.cols[q + 1] = g; this.cols[q + 2] = b; this.cols[q + 3] = a;
  }
  /** Never none at all: Babylon makes the shader of a mesh without copies for a single one, without their colors. One of no size is not seen. */
  show(): void {
    if (!this.n) this.mats.fill(0, 0, 16);
    this.mesh.thinInstanceCount = Math.max(1, this.n); this.n = 0;
    this.mesh.thinInstanceBufferUpdated('matrix'); this.mesh.thinInstanceBufferUpdated('color');
  }
}
/** A soft round spot, flat, whole in the middle and nothing at the rim. `ring`: whole near the rim instead. */
function spot(ctx: MapContext, name: string, ring: boolean): Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], rows = ring ? [[0.55, 0], [0.8, 1], [1, 0]] : [[0, 1], [0.45, 0.8], [1, 0]], n = 14;
  for (let i = 0; i <= n; i++) for (const [r, a] of rows) { const w = (i / n) * 2 * Math.PI; pos.push(Math.cos(w) * r!, 0, Math.sin(w) * r!); col.push(1, 1, 1, a!); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  return shape(ctx, name, pos, col, idx);
}
function shape(ctx: MapContext, name: string, pos: number[], col: number[], idx: number[]): Mesh { const m = new Mesh(name, ctx.scene), vd = new VertexData(); vd.positions = pos; vd.colors = col; vd.indices = idx; vd.applyToMesh(m); return m; }

/** Besides what the fight does: the ships of a side come out of a fleet of the map, or go into it. */
export interface Fold { /** 0 the fight, 1 all of them in that one place. */ readonly share: number; /** Its place on the map, km, or none: then each is gone where it is. */ readonly at: readonly [number, number] | null }
const NO_FOLD: Fold = { share: 0, at: null };
/** Seconds in which they fall into their stroke at the start. */
const START_S = 0.5;

/** All ships that look alike: one mesh for each piece. */
interface Squad { parts: { mesh: Mesh; at: number; mats: Float32Array }[]; n: number }

export class SeaFight {
  private readonly squads = new Map<string, Squad>();
  private readonly plain: StandardMaterial; private readonly soft: StandardMaterial;
  private foam!: Many; private rings!: Many; private drops!: Many; private wood!: Many; private readonly men: (Many | null)[] = [null, null];
  private readonly flags: (Many | null)[] = [null, null];
  private line!: Mesh;
  /** What the oars and the rocking of each ship go by at the start, seconds. */
  private readonly clocks: number[];
  /** Those that are not drawn, because a figure of the map stands for them. */
  readonly hidden = new Set<number>();
  private readonly mats = new Float32Array(16 * SHIP_PARTS.length); private readonly one = new Float32Array(16);
  private readonly now: Now[]; private readonly past: Now;
  private ground: Ground = { x: 0, z: 0, turn: 0, scale: 1 };
  /** The shapes that will be wanted, still to be made. */
  private readonly todo: (() => void)[] = [];
  private readonly level: 0 | 1 | 2;
  /** The water, km: a hair over the map, which is under all of this anyway. */
  private readonly y = 0.02;

  /** `shipPx`: how long a ship is on the screen, in the device's own pixels. */
  constructor(private readonly ctx: MapContext, private readonly lit: (m: Mesh) => void, private readonly fight: Fight, private readonly sides: readonly [FactionCode, FactionCode], shipPx: number) {
    const { scene } = ctx, n = fight.ships.length, blank = (): Now => ({ x: 0, z: 0, heading: 0, speed: 0, hull: 100, sink: 0, strike: 0, bridge: 0, away: false, jolt: 0, lean: 1 });
    this.level = shipPx < 90 || (ctx.small && n > 10) ? 2 : 1;
    this.now = fight.ships.map(blank); this.past = blank();
    const flat = (name: string): StandardMaterial => { const m = new StandardMaterial(name, scene); m.disableLighting = true; m.backFaceCulling = false; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); return m; };
    this.plain = flat('sea-fight-plain'); this.plain.transparencyMode = 0; this.soft = flat('sea-fight-soft'); this.soft.disableDepthWrite = true;
    const soft = (m: Mesh, order: number): Mesh => { m.material = this.soft; m.hasVertexAlpha = true; m.alphaIndex = order; return m; }, hard = (m: Mesh): Mesh => { m.material = this.plain; m.hasVertexAlpha = true; return m; };
    this.clocks = fight.ships.map((_, i) => i * 3.7);
    // A piece at a time (`prepare`), because each new kind takes the graphics card a while.
    this.todo.push(
      () => { this.foam = new Many(soft(spot(ctx, 'sea-fight-foam', false), 1), n * (WAKE + 10) + 8); },
      () => { this.rings = new Many(soft(spot(ctx, 'sea-fight-rings', true), 2), 24); this.drops = new Many(soft(spot(ctx, 'sea-fight-drops', false), 3), 8 * DROPS); },
      () => { this.wood = new Many(hard(spot(ctx, 'sea-fight-wood', false)), 8 * WOOD); },
      () => { for (const s of [0, 1] as const) { const crew = marineMesh(scene, 2, sides[s]); lit(crew); this.men[s] = new Many(crew, Math.max(1, fight.boardings.length * CREW)); } },
      () => { this.line = waterline(scene); this.line.renderingGroupId = GROUP.highlight; this.line.alwaysSelectAsActiveMesh = true; this.line.scaling.setAll(1e-6); });
    for (const s of [0, 1] as const) if (fight.ships.some(x => x.side !== s && x.strikes !== undefined)) this.todo.push(() => { const m = prizeFlag(scene, sides[s]); lit(m); this.flags[s] = new Many(m, n); });
    // Of each side, because a ship wears the colors of whoever leads her.
    const kinds = ([0, 1] as const).flatMap(s => [...new Set(fight.ships.filter(x => x.side === s).map(x => LOOKS[x.kind]!))].map(id => [s, id] as const));
    for (const [s, id] of kinds) this.todo.push(() => this.squad(s, id, 100, false, false));
    for (const [s, id] of kinds) for (const hull of [70, 30]) this.todo.push(() => this.squad(s, id, hull, false, false));
    for (const x of fight.ships) if (x.strikes !== undefined) this.todo.push(() => this.squad(x.side, LOOKS[x.kind]!, 30, true, false));
    for (const s of new Set(fight.boardings.map(b => fight.ships[b.from]!.side))) for (const hull of [100, 70, 30]) this.todo.push(() => this.squad(s, 'span_galley', hull, false, true));
  }

  private squad(side: 0 | 1, id: ShipId, hull: number, struck: boolean, away: boolean): Squad {
    const wear = wearOf(hull), key = `${side}${id}${wear}${struck ? 'S' : ''}${away ? 'A' : ''}`;
    let q = this.squads.get(key);
    if (!q) {
      const most = this.fight.ships.filter(x => x.side === side && LOOKS[x.kind] === id).length, made = shipMeshes(this.ctx.scene, id, this.level, { wear, struck, faction: this.sides[side], ...(away && { marines: false }) });
      q = { n: 0, parts: SHIP_PARTS.flatMap((p, at) => { const mesh = made[p]; if (!mesh) return []; this.lit(mesh); const mats = new Float32Array(16 * most); mesh.thinInstanceSetBuffer('matrix', mats, 16, false); mesh.thinInstanceCount = 1; return [{ mesh, at: at * 16, mats }]; }) };
      this.squads.set(key, q);
    }
    return q;
  }

  private put(x: number, z: number): [number, number] { return onMap(this.ground, x, z); }

  /**
   * Makes the next of the shapes it will need, drawn once at no size, so that the graphics card has it before it is wanted.
   * False when all are there. Called every few frames while the fleets still sail, so that the film does not begin with a stutter.
   */
  prepare(): boolean { this.todo.shift()?.(); return this.todo.length > 0; }
  /** Where one ship is on the map now, which way it lies, its hull and its clock: for the figure that takes its place. */
  stand(n: number, t: number): { x: number; z: number; facing: number; hull: number; clock: number } { const q = this.fight.at(n, t, this.past), [x, z] = this.put(q.x, q.z); return { x, z, facing: q.heading - this.ground.turn, hull: q.hull, clock: t * 1.5 + this.clocks[n]! }; }
  /** A ship goes on as the figure did whose place it takes. */
  wind(n: number, clock: number): void { this.clocks[n] = clock; }
  /** Where it is. Only when `prepare` is done. */
  settle(ground: Ground): void { this.ground = ground; this.line.scaling.setAll(Math.max(...this.fight.half) * ground.scale * 1.6); this.line.position.set(ground.x, this.y, ground.z); }

  /** One moment. `tilt`: the camera's angle from straight down, radians, so that the drops face it. */
  draw(t: number, tilt: number, folds: readonly [Fold, Fold] = [NO_FOLD, NO_FOLD]): void {
    const back = folds.map(({ at }) => { if (!at) return null; const { x, z, turn, scale } = this.ground, c = Math.cos(turn) / scale, s = Math.sin(turn) / scale, a = at[0] - x, b = at[1] - z; return [a * c + b * s, -a * s + b * c] as const; });
    const { fight, ground } = this, k = ground.scale, y0 = this.y, { ships } = fight;
    const flatSpot = (many: Many, x: number, z: number, r: number, a: number, long = 1, h = 0, c: readonly [number, number, number] = [0.93, 0.97, 1]): void => {
      const [px, pz] = this.put(x, z), w = h - ground.turn, s = Math.sin(w), o = Math.cos(w), wide = r * k;
      many.add(o * wide, 0, -s * wide, 0, wide, 0, s * wide * long, 0, o * wide * long, px, y0 + 0.03 * k * (0.2 + 0.05 * (many.n % 7)), pz, c[0], c[1], c[2], a);
    };
    ships.forEach((x, n) => {
      const q = fight.at(n, t, this.now[n]!), id = LOOKS[x.kind]!, own = LONG[id], metre = own / SHIPS[id].length;
      const fold = folds[x.strikes === undefined || t < x.strikes ? x.side : x.side ? 0 : 1]!, in_ = back[folds.indexOf(fold)], big = 1 - fold.share, long = own * big; // a ship that is taken goes with those who took it
      if (in_ && fold.share) { q.x += (in_[0] - q.x) * fold.share; q.z += (in_[1] - q.z) * fold.share; }
      if (big < 0.02) return;
      // The dark under a hull, and the foam along it.
      const up = 1 - q.sink;
      if (up > 0) flatSpot(this.foam, q.x, q.z, long * 0.2 * (0.5 + 0.5 * up), 0.42 * up, 2.9, q.heading, [0.02, 0.06, 0.1]);
      if (q.speed > 0.15 && up === 1) for (const e of [-1, 1]) flatSpot(this.foam, q.x + Math.sin(q.heading) * long * 0.36 + Math.cos(q.heading) * e * long * 0.075, q.z + Math.cos(q.heading) * long * 0.36 - Math.sin(q.heading) * e * long * 0.075, long * 0.06, 0.8 * q.speed, 2.3, q.heading + e * 0.42);
      if (q.sink > 0.05 && q.sink < 1) for (let j = 0; j < 7; j++) { const a = j * 0.9 + t * 0.5, r = long * (0.12 + 0.05 * (j % 3) + 0.1 * q.sink); flatSpot(this.foam, q.x + Math.cos(a) * r, q.z + Math.sin(a) * r, long * (0.12 + 0.05 * Math.sin(t * 7 + j * 2)), 0.9 * Math.sin(Math.PI * Math.min(1, q.sink * 1.1))); }
      // One mark reaches to the next, so that the wake is a band and not a row of spots.
      let wx = q.x - Math.sin(q.heading) * long * 0.4, wz = q.z - Math.cos(q.heading) * long * 0.4;
      for (let j = 1; j <= WAKE; j++) {
        const at = t - j * WAKE_S; if (at < 0 || fold.share) break;
        const p = fight.at(n, at, this.past), age = j / WAKE, ox = p.x - Math.sin(p.heading) * long * 0.4, oz = p.z - Math.cos(p.heading) * long * 0.4, gap = Math.hypot(wx - ox, wz - oz), r = long * (0.05 + 0.12 * age);
        if (p.speed > 0.12 && !p.sink) flatSpot(this.foam, (wx + ox) / 2, (wz + oz) / 2, r, 0.4 * p.speed * (1 - age) ** 1.2, Math.max(1.3, (0.95 * gap) / r), gap > 0.02 ? Math.atan2(wx - ox, wz - oz) : p.heading);
        wx = ox; wz = oz;
      }
      if (q.sink >= 1 || this.hidden.has(n)) return;
      const [px, pz] = this.put(q.x, q.z), shake = q.jolt * Math.sin(t * 19 + n);
      const sail: Sailing = { x: px, y: y0, z: pz, heading: q.heading - ground.turn + shake * 0.05, scale: metre * k * big, time: t * 1.5 + this.clocks[n]!, speed: q.strike > 0 || q.sink > 0 ? 0 : (0.2 + 0.8 * Math.abs(q.speed)) * Math.min(1, t / START_S) * Math.min(1, Math.max(0, (fight.length - t) / START_S + (Math.abs(q.speed) > 0.2 ? 1 : 0))), ...(q.speed < 0 && { oars: [q.speed, q.speed] as const }), heel: q.jolt * 0.3 * Math.cos(t * 6 + n) * q.lean, bridge: q.bridge, hull: q.hull - q.jolt * 6, lean: q.lean, sink: q.sink, strike: q.strike };
      shipPose(id, sail, this.mats);
      const g = this.squad(x.side, id, q.hull, q.strike > 0.02, q.away);
      for (const p of g.parts) p.mats.set(this.mats.subarray(p.at, p.at + 16), g.n * 16);
      g.n++;
      const flag = this.flags[x.side ? 0 : 1];
      if (flag && x.strikes !== undefined && t > x.strikes + 0.5) { flagPose(id, sail, Math.min(1, (t - x.strikes - 0.5) / 0.9), this.one); const m = this.one; flag.add(m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!, m[12]!, m[13]!, m[14]!, 1, 1, 1, 1); }
    });
    // What a blow throws up: drops that fly and fall, planks, and a ring that runs out over the water.
    const rx = k, ux = Math.cos(tilt) * k, uy = Math.sin(tilt) * k;
    fight.splashes.forEach((x, i) => {
      const age = t - x.t; if (age < 0 || age > 1.7) return;
      flatSpot(this.rings, x.x, x.z, x.size * (0.35 + 1.2 * age), 0.6 * Math.max(0, 1 - age / 1.2) ** 1.3); flatSpot(this.foam, x.x, x.z, x.size * (0.4 + 0.4 * age), 0.95 * Math.max(0, 1 - age / 1.5));
      for (let j = 0; j < DROPS; j++) {
        const a = j * 2.4 + i, out = (0.35 + 0.65 * ((j * 7) % DROPS) / DROPS) * x.size, up = (1.5 + 1.9 * ((j * 5) % DROPS) / DROPS) * Math.sqrt(x.size), h = up * age - 2.6 * age * age; if (h < 0) continue;
        const [px, pz] = this.put(x.x + Math.cos(a) * out * (0.25 + age), x.z + Math.sin(a) * out * (0.25 + age)), r = x.size * (0.022 + 0.034 * ((j * 3) % 5) / 5) * (1 + 1.6 * age);
        // It faces the camera, which looks north.
        this.drops.add(rx * r, 0, 0, 0, 0, 0.001, 0, uy * r, ux * r, px, y0 + h * k, pz, 0.95, 0.98, 1, Math.min(1, 1.25 * Math.max(0, 1 - age / 1.25)));
      }
      if (x.wood) for (let j = 0; j < WOOD; j++) {
        const a = x.heading + (j / WOOD - 0.5) * 3.6, v = 0.8 + 0.9 * ((j * 4) % WOOD) / WOOD, h = (1.3 + 1.1 * ((j * 7) % WOOD) / WOOD) * age - 2.4 * age * age, [px, pz] = this.put(x.x + Math.sin(a) * v * age, x.z + Math.cos(a) * v * age), w = age * 9 + j, r = 0.035 * x.size * k * (1 - age / 1.9), l = r * (2.5 + (j % 3));
        this.wood.add(Math.cos(w) * l, Math.sin(w) * l, 0, 0, 0, r * 0.2, -Math.sin(w) * r, Math.cos(w) * r * uy / k, r * ux / k, px, y0 + Math.max(0.02, h) * k, pz, 0.45, 0.29, 0.15, 1);
      }
    });
    for (const b of fight.boardings) {
      if (t < b.t || t > b.end + 0.35 || folds[0].share || folds[1].share) continue;
      const from = this.now[b.from]!, to = this.now[b.to]!; if (to.sink > 0.15) continue;
      const me = LOOKS[ships[b.from]!.kind]!, he = LOOKS[ships[b.to]!.kind]!, a = LONG[me] / SHIPS[me].length, e = LONG[he] / SHIPS[he].length;
      const spotOn = (p: Now, m: number, x: number, z: number): [number, number] => [p.x + (Math.cos(p.heading) * x + Math.sin(p.heading) * z) * m, p.z + (-Math.sin(p.heading) * x + Math.cos(p.heading) * z) * m];
      for (let j = 0; j < CREW; j++) {
        // Over the bridge one behind the other, then along her deck, where they fight. At the end back again.
        const lag = j * 0.075, go = Math.min(1, Math.max(0, (t - b.t - lag) / 0.6)) * Math.min(1, Math.max(0, (b.end + 0.35 - t) / 0.3)), side = j % 2 ? 0.45 : -0.45, over = Math.min(1, go / 0.6), on = Math.max(0, (go - 0.6) / 0.4);
        const [ax, az] = spotOn(from, a, side, 5.5 + 8.2 * over), [bx, bz] = spotOn(to, e, (j % 3 - 1) * 0.8, (j - (CREW - 1) / 2) * 1.5), fight_ = on > 0.9 ? 0.12 * Math.sin(t * 13 + j * 2) : 0;
        const [px, pz] = this.put(ax + (bx - ax) * on, az + (bz - az) * on), h = (3 + 1.1 * Math.sin(Math.PI * Math.min(1, over)) * (1 - on)) * a * (1 - on) + 3 * e * on + Math.abs(Math.sin(t * 12 + j)) * 0.12 * a, w = from.heading - ground.turn + fight_ * 3, r = MAN * a * k;
        this.men[ships[b.from]!.side]!.add(Math.cos(w) * r, 0, -Math.sin(w) * r, 0, r, 0, Math.sin(w) * r, 0, Math.cos(w) * r, px, y0 + h * k, pz, 1, 1, 1, 1);
      }
    }
    for (const g of this.squads.values()) { for (const p of g.parts) { p.mesh.setEnabled(g.n > 0); p.mesh.thinInstanceCount = g.n; if (g.n) p.mesh.thinInstanceBufferUpdated('matrix'); } g.n = 0; }
    for (const m of [this.foam, this.rings, this.drops, this.wood, ...this.men, ...this.flags]) m?.show();
  }

  /** Out of sight at once, and what is left to throw away, a small piece at a time: all of it in one frame would be seen. */
  leave(): (() => void)[] {
    const all = [...[...this.squads.values()].flatMap(g => g.parts.map(p => p.mesh)), ...[this.foam, this.rings, this.drops, this.wood, ...this.men, ...this.flags].flatMap(m => m?.mesh ?? []), ...(this.line ? [this.line] : [])];
    this.todo.length = 0;
    for (const m of all) m.setEnabled(false);
    return [...all.map(m => () => m.dispose()), () => { this.plain.dispose(); this.soft.dispose(); }];
  }
}
