// Draws the real ground of a battle (#229): the land, its water, what grows on it and the sky over it, and frees all of
// it again. What it looks like is worked out in shape.ts, paint.ts and plants.ts, and colored in shader.ts.
import type { Scene } from '@babylonjs/core/scene';
import { PickingInfo } from '@babylonjs/core/Collisions/pickingInfo';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import type { Ray } from '@babylonjs/core/Culling/ray';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { SIM } from '../../sim';
import type { UnitView } from '../sim-view';
import { fieldPictures, grainPicture, greenAt } from './paint';
import { FEW, PLENTY, plantsOf, shadePicture, zonesOf, type Kind, type Plant } from './plants';
import { GroundPlugin, landPictures, LeafPlugin, skyMaterial, WaterPlugin, type LandPictures, type Shut } from './shader';
import { plantShape } from './shapes';
import { around, LEVELS, LEVELS_SMALL, shapeLand, strike, toField, triangles, type HeightFn, type Land } from './shape';
import type { LandGround } from './site';
import { waterSheet } from './water';

/** Metres between the points at which the sim knows what is too steep. */
const STEP = 5;
/** Haze over the real land: thinner than on the open field, so that the hills behind it show. */
const HAZE = 0.00125;

export interface LandScene {
  readonly H: HeightFn;
  /** Mark the ground no formation can enter: 0 off, 1 on. Fades by itself. */ mark(on: boolean): void;
  frame(dt: number): void;
  dispose(): void;
}

/** Points of the square where no formation can stand, for the shader and the minimap: red too steep, green too deep. */
export function shutPicture(steep: (x: number, z: number) => boolean, deep: (x: number, z: number) => boolean, half: number): Shut {
  const n = Math.round((2 * half) / STEP) + 1, px = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * STEP - half, z = j * STEP - half, k = (j * n + i) * 4, d = deep(x, z); if (d) px[k + 1] = 255; else if (steep(x, z)) px[k] = 255; px[k + 3] = 255; }
  return { n, half, px };
}
/** Water too deep to wade, by the ground the sim fights on. */
export function deepIn(g: LandGround): (x: number, z: number) => boolean {
  const { n, cell, water } = g.ground, w = (n - 1) / 2;
  return !water ? () => false : (x, z) => water[Math.max(0, Math.min(n - 1, Math.round(w - z / cell))) * n + Math.max(0, Math.min(n - 1, Math.round(w + x / cell)))] === 2;
}

/** `ground`: the battle's ground material. `units`: where they stand at the start. */
export function drawLand(scene: Scene, gm: StandardMaterial, g: LandGround, units: readonly UnitView[], small: boolean): LandScene {
  const half = SIM.HALF, out = around(g.field, g.covers, g.site.box, half), made: { dispose(): void }[] = [];
  const deep = deepIn(g), shut = shutPicture(SIM.tooSteep, deep, half);
  const land: Land = shapeLand(SIM.H, (x, z) => SIM.tooSteep(x, z) && !deep(x, z), out, small ? LEVELS_SMALL : LEVELS), H = land.at;
  const steep = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < half ? SIM.tooSteep(x, z) : Math.hypot(out.H(x + 4, z) - out.H(x - 4, z), out.H(x, z + 4) - out.H(x, z - 4)) / 8 > 0.364;
  const field = fieldPictures(g.field, g.covers, g.fords), cellAt = (x: number, z: number): number => { const [e, o] = toField(out.place, x, z), c = (v: number): number => Math.max(0, Math.min(field.n - 1, Math.floor(v / g.field.cell))); return (c(g.field.half - o) * field.n + c(e + g.field.half)) * 4; };
  const green = (x: number, z: number): number => { const k = cellAt(x, z); return greenAt(x, z, Math.hypot(H(x + 3, z) - H(x - 3, z), H(x, z + 3) - H(x, z - 3)) / 6, field.slope[k + 2]! / 127.5 - 1, field.wet[k + 3]! / 255); };
  const plants = plantsOf({ half, H, cover: out.cover, steep, green }, zonesOf(units), small ? FEW : PLENTY);
  const pics: LandPictures = landPictures(scene, field, out.place, g.field.half, half, shut, shadePicture(plants), grainPicture());
  made.push(pics);

  const own = (m: Mesh): Mesh => { m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; made.push(m); return m; };
  const ground = own(new Mesh('g', scene)), vd = new VertexData(), t = triangles(land);
  vd.positions = t.positions; vd.indices = t.indices;
  vd.applyToMesh(ground);
  ground.material = gm; ground.isPickable = true;
  // A click finds the ground by its heights: exact, and quicker than trying every triangle.
  const [far] = land.levels.at(-1) ? [land.levels.at(-1)!.half] : [half];
  ground.setBoundingInfo(new BoundingInfo(new Vector3(-far, -400, -far), new Vector3(far, 900, far)));
  ground.intersects = (ray: Ray): PickingInfo => {
    const o = ray.origin, d = ray.direction, info = new PickingInfo(), at = strike(H, o.x, o.y, o.z, d.x, d.y, d.z);
    if (at >= 0) { info.hit = true; info.distance = at; info.pickedMesh = ground; info.pickedPoint = new Vector3(o.x + d.x * at, o.y + d.y * at, o.z + d.z * at); }
    return info;
  };
  let paint = gm.pluginManager?.getPlugin<GroundPlugin>('LandGround') ?? null;
  paint ??= new GroundPlugin(gm);
  paint.set(pics);

  let river: WaterPlugin | null = null;
  const sheet = waterSheet(land, g, out);
  if (sheet) {
    const m = own(new Mesh('water', scene)), mat = new StandardMaterial('landWater', scene);
    sheet.applyToMesh(m);
    mat.specularColor = Color3.Black(); mat.alpha = 0.999; mat.backFaceCulling = false; mat.zOffset = -1;
    river = new WaterPlugin(mat); river.set(pics); m.material = mat; made.push(mat);
  }

  // ---- what grows ----
  const leaf = new StandardMaterial('landLeaf', scene); leaf.specularColor = Color3.Black(); made.push(leaf);
  leaf.backFaceCulling = false; new LeafPlugin(leaf, pics.grain, false);
  const stone = new StandardMaterial('landStone', scene); stone.specularColor = Color3.Black(); new LeafPlugin(stone, pics.grain, true); made.push(stone);
  const blade = new StandardMaterial('landBlade', scene); blade.specularColor = Color3.Black(); blade.backFaceCulling = false; made.push(blade);
  const plant = (kind: Kind, list: readonly Plant[], distant: boolean): void => {
    if (!list.length) return;
    const m = own(new Mesh(`land-${kind}${distant ? '-far' : ''}`, scene)), mats = new Float32Array(list.length * 16), cols = new Float32Array(list.length * 4);
    plantShape(kind, distant).applyToMesh(m);
    m.material = kind === 'tuft' || kind === 'reed' ? blade : kind === 'rock' ? stone : leaf;
    list.forEach((o, i) => {
      const c = Math.cos(o.turn), s = Math.sin(o.turn), w = o.size * (kind === 'rock' ? 0.8 + 0.5 * ((o.turn * 7) % 1) : 1), h = o.size, k = i * 16;
      // set on the lower side of a slope, so that no root hangs in the air
      const r = Math.min(1.2, o.size * 0.12), y = Math.min(H(o.x, o.z), H(o.x + r, o.z), H(o.x - r, o.z), H(o.x, o.z + r), H(o.x, o.z - r));
      mats[k] = c * w; mats[k + 2] = -s * w; mats[k + 5] = h; mats[k + 8] = s * w; mats[k + 10] = c * w; mats[k + 12] = o.x; mats[k + 13] = y - (kind === 'rock' ? 0.12 * h : 0); mats[k + 14] = o.z; mats[k + 15] = 1;
      cols.set(o.color, i * 4); cols[i * 4 + 3] = 1;
    });
    m.thinInstanceSetBuffer('matrix', mats, 16, true); m.thinInstanceSetBuffer('color', cols, 4, true);
  };
  const near = small ? 380 : 480, reach = (o: Plant): number => Math.max(Math.abs(o.x), Math.abs(o.z));
  for (const kind of ['pine', 'oak', 'bush', 'rock'] as const) { const all = plants.filter(o => o.kind === kind); plant(kind, all.filter(o => reach(o) < near), false); plant(kind, all.filter(o => reach(o) >= near), true); }
  plant('reed', plants.filter(o => o.kind === 'reed' && reach(o) < near + 120), false);
  plant('tuft', plants.filter(o => o.kind === 'tuft'), false);

  // ---- the sky ----
  const dome = own(CreateSphere('landSky', { diameter: 5600, segments: 12 }, scene)), fog = scene.fogDensity, haze = scene.fogColor;
  const air = skyMaterial(scene, [haze.r, haze.g, haze.b], pics.grain);
  dome.material = air; dome.infiniteDistance = true; dome.applyFog = false; dome.unfreezeWorldMatrix(); made.push(air);
  scene.fogDensity = HAZE;

  let want = 0, now = 0, clock = 0;
  return {
    H,
    mark(on) { want = on ? 1 : 0; },
    frame(dt) {
      now += Math.max(-dt * 3, Math.min(dt * 6, want - now)); clock += dt;
      paint!.mark = now; if (river) { river.mark = now; river.time = clock; }
    },
    dispose() {
      paint!.set(null); river?.set(null); scene.fogDensity = fog;
      for (const d of made) d.dispose();
    },
  };
}
