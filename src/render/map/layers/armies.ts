// The armies on the map (#219): one hero soldier each, a map giant, with a tall banner in his hand.
// Every faction has a man (src/render/style/troops). If the figures fail to load, a banner is planted in
// the ground instead. This module is loaded after the map
// is up, so neither the figures nor the flags hold back the first picture.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { loadTroops, LODS, motionOf, troopMaterial, troopMesh } from '../../style/troops/load';
import { STEPS, type MotionTable } from '../../style/troops/motion';
import { B, rigOf } from '../../style/troops/rig';
import type { FigureId } from '../../style/troops/roster';
import { peopleOf, type SideId } from '../../../shared/campaign';
import type { FactionCode } from '../../../shared/hexmap';
import { dyed, dyeOf } from '../../style/palettes';
import { CLOTH, FLAGS, flagReady, paintFlag } from '../army/flag';
import { GROUP, type MapContext } from './layer';
import type { Fight } from '../../campaign/sea-film';
import type { CaravanLayer } from './caravans';
import type { SeaFight } from './sea-fight';
import { shipModel, type ShipModel } from './ship-model';
import type { TradeRoadLayer } from './trade-roads';
import type { TraderLayer } from './traders';

/** Each faction's hero, the foot soldier Art made its sign: Legionary, Torcbearer, Ward Shield and Sun Axe (Eric, Dec 24: heroes on the map, not only the standards). */
const FIGURE: Readonly<Record<FactionCode, FigureId>> = { valley: 'heavy', cascadia: 'hc_torc', basin: 'cl_ward', southland: 'al_axe' };
/** The banner pole, metres on a man of 1.8 m. */
const POLE = 3.4, POLE_R = 0.03;
const COLS = 14, ROWS = 6;
/** How far over the water the mast of a ship begins. */
const MAST_FOOT = 0.2;
/** Seconds to blend from one pace to the next. */
const BLEND_S = 0.22;

const flat = (scene: MapContext['scene'], name: string): StandardMaterial => {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true; m.backFaceCulling = false;
  m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
  return m;
};

/** A disc or ring of soft color lying on the ground around a point. */
class Patch {
  readonly mesh: Mesh;
  private readonly pos: Float32Array;
  private readonly n = 40;
  /** `rows`: distance from the middle (figure metres), color and alpha. `stretch` pulls it away from the light, like a shadow. */
  constructor(private readonly ctx: MapContext, name: string, private readonly rows: readonly { r: number; c: readonly [number, number, number, number] }[], mat: StandardMaterial, private readonly stretch: number) {
    const cols: number[] = [], idx: number[] = [], m = rows.length;
    for (let i = 0; i <= this.n; i++) for (const row of rows) cols.push(...row.c);
    for (let i = 0; i < this.n; i++) for (let k = 0; k < m - 1; k++) { const a = i * m + k, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c); }
    this.pos = new Float32Array((this.n + 1) * m * 3);
    this.mesh = new Mesh(name, ctx.scene);
    const vd = new VertexData();
    vd.positions = this.pos; vd.colors = cols; vd.indices = idx;
    vd.applyToMesh(this.mesh, true);
    this.mesh.hasVertexAlpha = true; this.mesh.material = mat; this.mesh.isPickable = false; this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.renderingGroupId = GROUP.highlight;
  }
  place(x: number, y: number, z: number, s: number): void {
    let o = 0;
    for (let i = 0; i <= this.n; i++) {
      const a = (2 * Math.PI * i) / this.n, ca = Math.cos(a), sa = Math.sin(a);
      for (const { r } of this.rows) {
        // The light comes from the west and a little north, like the light on the relief, so a shadow reaches east.
        const along = this.stretch * Math.max(0, ca * 0.95 - sa * 0.3) * r, px = x + (ca * r + along * 0.95) * s, pz = z + (sa * r * (this.stretch ? 0.75 : 1) - along * 0.3) * s;
        this.pos[o++] = px;
        // On the ground, but never up over his legs nor far below his feet.
        this.pos[o++] = Math.min(y + 0.1 * s, Math.max(y - 0.5 * s, this.ctx.groundY(px, pz) + 0.02 * s));
        this.pos[o++] = pz;
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.pos);
  }
}

/** Boxes to one mesh with vertex colors: pole, finial and boat. */
function solid(ctx: MapContext, name: string, rings: { y: number; r: number; c: readonly [number, number, number] }[], sides: number): Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], nrm: number[] = [];
  rings.forEach((k, j) => {
    for (let i = 0; i <= sides; i++) { const a = (2 * Math.PI * i) / sides; pos.push(Math.cos(a) * k.r, k.y, Math.sin(a) * k.r); col.push(...k.c, 1); }
    if (j) for (let i = 0; i < sides; i++) { const a = (j - 1) * (sides + 1) + i, c = a + sides + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  });
  VertexData.ComputeNormals(pos, idx, nrm);
  const m = new Mesh(name, ctx.scene), vd = new VertexData();
  vd.positions = pos; vd.colors = col; vd.indices = idx; vd.normals = nrm;
  vd.applyToMesh(m);
  return m;
}

/** A plain wooden boat, 3.4 m long, pointed at both ends, bow toward +z. */
function boat(ctx: MapContext): Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], nrm: number[] = [], n = 10;
  const beam = (t: number) => 0.72 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)), wood = [0.46, 0.31, 0.18], pale = [0.66, 0.5, 0.32];
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = -1.7 + 3.4 * t, w = beam(t), up = 0.38 + 0.4 * (2 * t - 1) ** 4;
    // keel, side, rim, inside, deck
    for (const [x, y, c] of [[0, -0.1, wood], [w * 0.75, 0, wood], [w + 0.03, up, pale], [w - 0.06, up - 0.02, pale], [Math.max(0, w - 0.1), 0.2, wood], [0, 0.2, wood]] as const) for (const s of [1, -1]) { pos.push(x * s, y, z); col.push(...c, 1); }
    if (i) for (let k = 0; k < 5; k++) for (const s of [0, 1]) { const a = (i - 1) * 12 + k * 2 + s, b = a + 12; idx.push(a, a + 2, b, a + 2, b + 2, b); }
  }
  VertexData.ComputeNormals(pos, idx, nrm);
  const m = new Mesh('mapBoat', ctx.scene), vd = new VertexData();
  vd.positions = pos; vd.colors = col; vd.indices = idx; vd.normals = nrm;
  vd.applyToMesh(m);
  return m;
}

/** Turn an angle toward another by at most `step`, the short way round. */
const turnTo = (a: number, to: number, step: number) => { let d = (to - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + Math.max(-step, Math.min(step, d)); };

export interface Pose { x: number; y: number; z: number; /** km drawn per metre of the figure. */ scale: number; /** Radians from north toward east. */ facing: number; /** Ground speed, km a second. */ speed: number; ferry: boolean; /** His height on the screen, in the device's own pixels. */ px: number; /** A ship in a storm, 0 to 1. */ rough?: number; /** A ship that goes down, 0 to 1. */ sunk?: number; /** How far the banner is up, when it is not a figure of the map but one of a film: 0 to 1. */ rise?: number }

/** One army: its man, his banner, and the marks under him. */
export class ArmyFigure {
  private readonly root: TransformNode;
  private readonly body: TransformNode; // turns with him; the banner does not, so the wind can keep it open to the camera
  private readonly lods: Mesh[] = [];
  private readonly anim = new Float32Array(4);
  private motion: MotionTable | null = null;
  private readonly hand: readonly [number, number, number];
  private readonly pole: Mesh; private readonly cloth: Mesh; private readonly boat: Mesh;
  private readonly clothPos: Float32Array; private readonly clothNrm: Float32Array; private readonly clothIdx: number[];
  private readonly shadow: Patch; private readonly ring: Patch;
  private phase = 0; private level = 0; private last = 0; private fade = 0; private facing: number | null = null; private wind = 0; private stream = 0; private lift = 0; private lastPlace = '';
  selected = false;

  /** `hull`: a ship instead of a man. The banner is then on its mast. */
  constructor(private readonly ctx: MapContext, private readonly kit: Kit, readonly code: SideId, figures: boolean, private readonly hull?: ShipModel) {
    const { scene } = ctx, id = figures && !hull ? FIGURE[peopleOf(code)] : undefined;
    this.root = new TransformNode(`army-${code}`, scene);
    this.body = new TransformNode(`army-${code}-body`, scene); this.body.parent = this.root;
    this.hand = id ? rigOf(id).handR.c as [number, number, number] : [0, 1, 0];
    if (id) {
      this.motion = motionOf(id);
      const mat = troopMaterial(scene, id);
      for (let k = 0; k < LODS; k++) {
        const m = troopMesh(scene, id, k), bone = m.getVerticesData('bone')!, wgt = Float32Array.from(m.getVerticesData('wgt')!);
        // He carries the banner, so the weapon that hand would hold is folded away.
        for (let i = 0; i < bone.length; i += 4) if (bone[i] === B.prop1) wgt[i] = wgt[i + 1] = wgt[i + 2] = 0;
        m.setVerticesData('wgt', wgt, false, 4);
        m.thinInstanceSetBuffer('matrix', Float32Array.from(Matrix.Identity().m), 16, true);
        m.thinInstanceSetBuffer('anim', this.anim, 4, false);
        m.thinInstanceSetBuffer('dirt', new Float32Array([0.04, 0, 1, 0]), 4, true);
        const dye = dyeOf(code); if (dye) m.setVerticesData('color', dyed(m.getVerticesData('color')!, dye), false, 4);
        m.material = mat; m.parent = this.body; kit.lit(m); m.setEnabled(false);
        this.lods.push(m);
      }
    }
    if (hull) hull.node.parent = this.body;
    const wood = [0.42, 0.29, 0.17] as const, gold = [0.95, 0.74, 0.3] as const, r = POLE_R;
    this.pole = solid(ctx, `army-${code}-pole`, [
      { y: 0, r: 0.012, c: gold }, { y: 0.14, r, c: gold }, { y: 0.15, r, c: wood }, { y: POLE - 0.16, r: r * 0.9, c: wood }, { y: POLE - 0.15, r: r * 1.5, c: gold }, { y: POLE - 0.08, r: r * 1.5, c: gold },
      { y: POLE - 0.06, r: r * 0.8, c: gold }, { y: POLE + 0.02, r: r * 0.8, c: gold }, { y: POLE + 0.12, r: 0.075, c: gold }, { y: POLE + 0.42, r: 0.001, c: gold }], 8);
    this.pole.material = kit.solid; this.pole.parent = this.root; kit.lit(this.pole);
    const { w, h } = CLOTH[peopleOf(code)], uv: number[] = [], idx: number[] = [], n = (COLS + 1) * (ROWS + 1);
    this.clothPos = new Float32Array(n * 3); this.clothNrm = new Float32Array(n * 3); this.clothIdx = idx;
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      uv.push(this.reach(i, j) , 1 - j / ROWS);
      if (i < COLS && j < ROWS) { const a = j * (COLS + 1) + i, b = a + 1, c = a + COLS + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    }
    this.cloth = new Mesh(`army-${code}-cloth`, scene);
    const vd = new VertexData();
    this.wave(w, h);
    vd.positions = this.clothPos; vd.normals = this.clothNrm; vd.uvs = uv; vd.indices = idx;
    vd.applyToMesh(this.cloth, true);
    this.cloth.material = kit.flag(code); this.cloth.parent = this.root; kit.lit(this.cloth);
    this.boat = boat(ctx); this.boat.material = kit.solid; this.boat.parent = this.body; kit.lit(this.boat); this.boat.setEnabled(false); this.boat.position.y = -0.2;
    this.shadow = new Patch(ctx, `army-${code}-shadow`, [{ r: 0, c: [0.03, 0.02, 0.01, 0.66] }, { r: 0.42, c: [0.03, 0.02, 0.01, 0.56] }, { r: 0.72, c: [0.03, 0.02, 0.01, 0.2] }, { r: 1, c: [0.03, 0.02, 0.01, 0] }], kit.flat, 1.5);
    this.ring = new Patch(ctx, `army-${code}-ring`, [{ r: 0.72, c: [1, 0.85, 0.4, 0] }, { r: 0.86, c: [1, 0.88, 0.5, 0.95] }, { r: 0.95, c: [1, 0.88, 0.5, 0.95] }, { r: 1.12, c: [1, 0.8, 0.3, 0] }], kit.flat, 0);
    this.shadow.mesh.alphaIndex = 1; this.ring.mesh.alphaIndex = 2;
  }

  /** How whole the ship is, in a hundred. */
  get wear(): number { return this.hull?.hull ?? 100; }
  set wear(hull: number) { if (this.hull) this.hull.hull = hull; }

  /** What its oars and its rocking go by, seconds, so that it can take the place of a ship of the film in the middle of a stroke. */
  get clock(): number { return this.hull?.clock ?? 0; }
  set clock(t: number) { if (this.hull) this.hull.clock = t; }

  /** A ship's shapes for a size on the screen and a hull, made before they are wanted. */
  warm(px: number, hull: number): void { this.hull?.warm(px, hull); }
  trim(): void { this.hull?.trim(); }

  get hasMan(): boolean { return this.lods.length > 0; }

  /** Share of the cloth's length that column i covers in row j: a swallowtail is cut short in the middle. */
  private reach(i: number, j: number): number { const { tail } = CLOTH[peopleOf(this.code)]; return (i / COLS) * (1 - tail * (1 - Math.abs((2 * j) / ROWS - 1))); }

  /** The cloth in the wind. It streams east, so it lies open to the camera, which looks north; waves run from the pole to the free edge. */
  private wave(w: number, h: number): void {
    const p = this.clothPos, t = this.wind, blow = 1 - 0.12 * (1 - this.stream);
    for (let j = 0, o = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      const u = this.reach(i, j), v = j / ROWS, k = u * (0.35 + 0.65 * u);
      const roll = 0.17 * Math.sin(u * 6.4 - t * 4.6 + v * 1.1) + 0.07 * Math.sin(u * 12.5 - t * 7.3 - v * 2.3);
      p[o++] = POLE_R + u * w * blow;
      p[o++] = -v * h - (0.1 + 0.05 * Math.sin(t * 1.7)) * u * u * w * (1.4 - this.stream) + 0.05 * k * Math.sin(u * 5 - t * 4.6);
      p[o++] = roll * k * w * 0.8;
    }
    VertexData.ComputeNormals(p, this.clothIdx, this.clothNrm);
  }

  /** Put him where the pose says. `dt` in seconds drives his stride and the wind. */
  update(q: Pose, dt: number): void {
    const s = q.scale, M = this.motion;
    this.facing = this.facing === null ? q.facing : turnTo(this.facing, q.facing, dt * 5);
    this.lift += ((q.ferry ? 0.2 : 0) - this.lift) * Math.min(1, dt * 8);
    this.root.position.set(q.x, q.y + this.lift * s, q.z); this.root.scaling.setAll(s);
    this.body.rotation.y = this.facing;
    this.wind += dt * (1 + 0.35 * this.stream);
    this.stream += ((q.speed > 0 ? 1 : 0) - this.stream) * Math.min(1, dt * 2);

    // The banner: in his fist, or planted when there is no man.
    let hx = 0, hz = 0, bob = 0;
    if (M) {
      const v = q.ferry ? 0 : q.speed / s;
      let near = 0;
      M.speeds.forEach((x, k) => { if (Math.abs(x - v) < Math.abs(M.speeds[near]! - v)) near = k; });
      if (near !== this.level) { this.last = this.level; this.level = near; this.fade = 1; }
      this.fade = Math.max(0, this.fade - dt / BLEND_S);
      // The stride moves on with the ground he covers, so a planted foot stays where it is.
      this.phase += this.level === 0 ? dt * 0.24 : (v * dt) / M.strides[this.level]!;
      this.phase -= Math.floor(this.phase);
      const at = this.phase * STEPS, step = Math.floor(at) % STEPS, row = this.level * STEPS + step;
      this.anim[0] = row;
      // Ease between two paces, or between two frames of one.
      if (this.fade > 0) { this.anim[1] = this.last * STEPS + step; this.anim[2] = this.anim[3] = this.fade; }
      else { this.anim[1] = this.level * STEPS + ((step + 1) % STEPS); this.anim[2] = this.anim[3] = at - Math.floor(at); }
      const lod = q.px > 130 ? 0 : q.px > 55 ? 1 : 2;
      this.lods.forEach((m, k) => { m.setEnabled(k === lod); if (k === lod) m.thinInstanceBufferUpdated('anim'); });
      // Follow the fist through the same rows of the motion table.
      const grip = (r: number, k: number) => { const o = (r * M.bones + B.handR) * 12 + k * 4, [a, b, c] = this.hand; return M.data[o]! * a + M.data[o + 1]! * b + M.data[o + 2]! * c + M.data[o + 3]!; };
      const f = this.anim[2]!, g = [0, 1, 2].map(k => grip(this.anim[0]!, k) * (1 - f) + grip(this.anim[1]!, k) * f) as [number, number, number];
      const c = Math.cos(this.facing), n = Math.sin(this.facing);
      hx = g[0] * c + g[2] * n; hz = -g[0] * n + g[2] * c;
      bob = Math.max(0.02, (g[1] - 1.05) * 0.6);
    }
    if (this.hull) {
      // The model rows and rocks by itself. In a storm it is thrown about, and one that is lost goes down, its banner last.
      const r = q.rough ?? 0, d = q.sunk ?? 0;
      this.hull.update(dt, this.stream, q.px, d);
      this.hull.node.rotation.set(r * 0.2 * Math.sin(this.wind * 5.3), 0, r * 0.3 * Math.sin(this.wind * 4.1));
      bob = MAST_FOOT - (POLE + 0.6) * d ** 1.6; hx = Math.sin(this.facing) * this.hull.mast; hz = Math.cos(this.facing) * this.hull.mast;
    }
    const up = q.rise ?? 1;
    this.pole.position.set(hx, bob, hz); this.pole.scaling.setAll(Math.max(0.001, up)); /* the same all ways: else Babylon makes another shader for it, in the first frame of the film */ this.pole.setEnabled(up > 0.01);
    this.cloth.position.set(hx, bob + (POLE - 0.17) * up, hz); this.cloth.scaling.setAll(Math.max(0.001, up)); this.cloth.setEnabled(up > 0.01);
    // He leans the pole forward a little as he marches.
    const lean = M ? 0.07 * this.stream : 0;
    this.pole.rotation.set(lean * Math.cos(this.facing), 0, -lean * Math.sin(this.facing));
    this.cloth.position.x += Math.sin(this.facing) * lean * POLE; this.cloth.position.z += Math.cos(this.facing) * lean * POLE;
    const { w, h } = CLOTH[peopleOf(this.code)];
    this.wave(w, h);
    this.cloth.updateVerticesData(VertexBuffer.PositionKind, this.clothPos); this.cloth.updateVerticesData(VertexBuffer.NormalKind, this.clothNrm);
    this.boat.setEnabled(q.ferry);

    const place = `${q.x.toFixed(3)},${q.z.toFixed(3)},${s.toFixed(3)},${this.selected}`;
    if (place !== this.lastPlace) {
      this.lastPlace = place;
      this.shadow.place(q.x, q.y, q.z, s * (this.hull ? 1.1 : M ? 1 : 0.7));
      if (this.selected) this.ring.place(q.x, q.y, q.z, s * (this.hull ? 1.35 : 1));
    }
    this.shadow.mesh.setEnabled(this.shown && !q.ferry && !q.sunk); this.ring.mesh.setEnabled(this.shown && this.selected && !q.ferry && !q.sunk && q.rise === undefined);
  }

  /** This army is no more. */
  dispose(): void {
    for (const m of this.lods) m.material?.dispose();
    for (const p of [this.shadow, this.ring]) p.mesh.dispose();
    this.root.dispose();
  }

  private shown = true;
  setVisible(on: boolean): void { if (!on) this.facing = null; this.shown = on; this.root.setEnabled(on); if (!on) { this.shadow.mesh.setEnabled(false); this.ring.mesh.setEnabled(false); } }
}

/** What all the figures share: the light, and plain materials. The rest of the map is unlit, so the light touches only them. */
export class Kit {
  readonly solid: StandardMaterial; readonly flat: StandardMaterial;
  private readonly lights: (HemisphericLight | DirectionalLight)[];
  constructor(private readonly ctx: MapContext) {
    const hemi = new HemisphericLight('mapArmyHemi', new Vector3(0.1, 1, -0.45), ctx.scene), sun = new DirectionalLight('mapArmySun', new Vector3(0.72, -0.62, 0.34), ctx.scene);
    hemi.intensity = 0.72; hemi.groundColor = new Color3(0.42, 0.36, 0.3); sun.intensity = 0.85;
    this.lights = [hemi, sun];
    this.solid = new StandardMaterial('mapArmySolid', ctx.scene); this.solid.specularColor = Color3.Black(); this.solid.backFaceCulling = false; this.solid.twoSidedLighting = true;
    this.flat = flat(ctx.scene, 'mapArmyFlat');
  }
  private readonly flags = new Map<SideId, StandardMaterial>();
  /** The cloth of a faction's banner: one for all its figures, and kept, so that a new figure never waits for its flag to be painted. */
  flag(code: SideId): StandardMaterial {
    let mat = this.flags.get(code);
    if (mat) return mat;
    const { scene } = this.ctx, px = this.ctx.small ? 256 : 512, { width, height } = paintFlag(code, px), tex = new DynamicTexture(`army-${code}-flag`, { width, height }, scene, true);
    const paint = (): void => { (tex.getContext() as unknown as CanvasRenderingContext2D).drawImage(paintFlag(code, px), 0, 0); tex.update(); };
    paint();
    void flagReady(peopleOf(code)).then(() => { if (!scene.isDisposed) paint(); });
    tex.anisotropicFilteringLevel = 8;
    mat = new StandardMaterial(`army-${code}-clothMat`, scene);
    mat.diffuseTexture = tex; mat.specularColor = Color3.Black(); mat.emissiveColor = new Color3(0.42, 0.42, 0.42); mat.backFaceCulling = false; mat.twoSidedLighting = true;
    this.flags.set(code, mat);
    return mat;
  }
  /** Light a mesh, and draw it over the land, so a ridge never hides an army. */
  lit(m: Mesh): void { for (const l of this.lights) l.includedOnlyMeshes.push(m); m.renderingGroupId = GROUP.highlight; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; }
}

/** Makes the army of a faction, or its fleet: a ship by the type of its squadrons, under the faction's banner. */
export interface FigureMaker {
  (c: SideId, ship?: { readonly type: string | undefined }): ArmyFigure;
  /** The ships of a battle at sea, for its film (#319). Loaded when the first battle is shown. */
  readonly fight?: (fight: Fight, sides: readonly [FactionCode, FactionCode], shipPx: number) => Promise<SeaFight>;
  /** The caravans of the tin road and its roads (#257). Each is loaded when there is one to show. */
  readonly caravans?: () => Promise<CaravanLayer>;
  readonly roads?: () => Promise<TradeRoadLayer>;
  /** The ships that caravans go to sea in (#316). */
  readonly traders?: () => Promise<TraderLayer>;
}
/** Load the figures, and make armies of any faction with them. */
export async function armyMaker(ctx: MapContext): Promise<FigureMaker> {
  const figures = await loadTroops(Object.values(FIGURE));
  let kit: Kit | null = null;
  setTimeout(() => { for (const c of FLAGS) void flagReady(c); }, 1500); // those of factions he has not met yet, ahead of time
  const make = (c: SideId, ship?: { readonly type: string | undefined }): ArmyFigure => {
    kit ??= new Kit(ctx);
    if (ship) return new ArmyFigure(ctx, kit, c, false, shipModel(ctx.scene, peopleOf(c), ship.type, m => kit!.lit(m)));
    try { return new ArmyFigure(ctx, kit, c, figures); } catch (e) { console.warn(`map: the ${c} figure failed, its banner stands alone`, e); return new ArmyFigure(ctx, kit, c, false); }
  };
  return Object.assign(make, { fight: async (...a: Parameters<NonNullable<FigureMaker['fight']>>) => { const m = await import('./sea-fight'); kit ??= new Kit(ctx); return new m.SeaFight(ctx, x => kit!.lit(x), ...a); },
    caravans: async () => { const m = await import('./caravans'); kit ??= new Kit(ctx); return m.caravanLayer(ctx, x => kit!.lit(x), kit.flat); },
    roads: async () => new (await import('./trade-roads')).TradeRoadLayer(ctx),
    traders: async () => { const m = await import('./traders'); kit ??= new Kit(ctx); return new m.TraderLayer(ctx, x => kit!.lit(x)); } });
}

/** Load the figures and make one army for each faction. A faction whose man is missing gets his banner alone. */
export async function loadArmies(ctx: MapContext, codes: readonly FactionCode[]): Promise<Map<FactionCode, ArmyFigure>> {
  const make = await armyMaker(ctx), out = new Map<FactionCode, ArmyFigure>();
  for (const c of codes) {
    out.set(c, make(c));
    await new Promise(r => setTimeout(r)); // let the map move between them
  }
  return out;
}
