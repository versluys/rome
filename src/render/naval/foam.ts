// White water (#379): what the ships stir up. It is drawn from above into a small picture of the sea round the camera, and the water
// (sea.ts) reads it there: red is foam, green is how dark the hull makes the water beside it.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { CRAFT, type Navy, type Vessel } from '../../naval';
import { LINES } from '../style/ships/hulls';
import { Many } from './many';
import { MODEL } from './models';
import type { Seen } from './ships';

/** Only the camera over the picture sees these. */
const LAYER = 0x10000000;
/** Points of a wake, metres between two of them, and seconds until it has gone. */
const TRAIL = 30, EVERY = 3.2, LASTS = 16;
/** Across a wake: how far out as a share of its width, and how white: the two crests that run off from the hull, and broken water between them. */
const ACROSS = [[-1, 0], [-0.72, 0.62], [-0.36, 0.30], [0, 0.55], [0.36, 0.30], [0.72, 0.62], [1, 0]] as const;
interface Track { readonly p: { x: number; z: number; nx: number; nz: number; t: number; k: number }[] }

export class Foam {
  readonly picture: RenderTargetTexture; readonly frame = { x: 0, z: 0, half: 100 };
  private readonly cam: FreeCamera; private readonly skirts = new Map<Navy, Many>(); private readonly waves = new Map<Navy, Many>(); private readonly tracks: Track[]; private readonly trail: Mesh; private readonly pos: Float32Array; private readonly col: Float32Array; private readonly one = new Float32Array(16);
  constructor(scene: Scene, ships: readonly Vessel[], size: number) {
    const rtt = this.picture = new RenderTargetTexture('foam', size, scene, { generateMipMaps: true, type: Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: Constants.TEXTURE_TRILINEAR_SAMPLINGMODE, generateDepthBuffer: false });
    rtt.wrapU = rtt.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE; rtt.clearColor = new Color4(0, 0, 0, 1); rtt.gammaSpace = false;
    const cam = this.cam = new FreeCamera('foam', new Vector3(0, 200, 0), scene, false); cam.mode = Camera.ORTHOGRAPHIC_CAMERA; cam.minZ = 1; cam.maxZ = 400; cam.upVector = new Vector3(0, 0, 1); cam.setTarget(new Vector3(0, 0, 0)); cam.rotation.set(Math.PI / 2, 0, 0); cam.layerMask = LAYER;
    rtt.activeCamera = cam; rtt.renderList = []; scene.customRenderTargets.push(rtt);
    const mat = new StandardMaterial('foam', scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.backFaceCulling = false; mat.alphaMode = Constants.ALPHA_ADD; mat.fogEnabled = false; mat.imageProcessingConfiguration = new ImageProcessingConfiguration();
    const take = (m: Mesh): Mesh => { m.material = mat; m.layerMask = LAYER; m.hasVertexAlpha = true; m.isPickable = false; m.applyFog = false; m.alwaysSelectAsActiveMesh = true; rtt.renderList!.push(m); return m; };
    for (const n of new Set(ships.map(s => s.navy))) { const most = ships.filter(s => s.navy === n).length; this.skirts.set(n, new Many(take(skirt(scene, n)), most, true)); this.waves.set(n, new Many(take(bowWave(scene, n)), most, true)); }
    this.tracks = ships.map(() => ({ p: [] }));
    const N = ships.length * TRAIL * ACROSS.length, idx: number[] = [], w = ACROSS.length; this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 4);
    for (let s = 0; s < ships.length; s++) for (let i = 0; i + 1 < TRAIL; i++) for (let j = 0; j + 1 < w; j++) { const a = (s * TRAIL + i) * w + j, b = a + w; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const m = this.trail = new Mesh('trails', scene), v = new VertexData(); v.positions = this.pos; v.colors = this.col; v.indices = idx; v.applyToMesh(m, true); take(m);
  }
  draw(ships: readonly Vessel[], seen: readonly Seen[], time: number, x: number, z: number, radius: number): void {
    const f = this.frame, c = this.cam; f.half = Math.max(70, Math.min(1100, radius * 1.15)); f.x = x; f.z = z; c.position.set(x, 200, z); c.orthoLeft = c.orthoBottom = -f.half; c.orthoRight = c.orthoTop = f.half;
    for (const m of [...this.skirts.values(), ...this.waves.values()]) m.begin();
    const w = ACROSS.length; this.col.fill(0);
    ships.forEach((s, i) => {
      const at = seen[i]!, craft = CRAFT[s.navy], fast = Math.min(1.3, Math.abs(s.speed) / craft.speed), ahead = s.speed >= 0, cs = Math.cos(at.heading), sn = Math.sin(at.heading), on = !s.gone && s.sink < 1, tr = this.tracks[i]!.p;
      if (on) {
        this.one.set([cs, 0, -sn, 0, 0, 1, 0, 0, sn, 0, cs, 0, at.x, 0, at.z, 1]); const churn = s.sink > 0 ? 1 : 0; this.skirts.get(s.navy)!.add(this.one, 0, [0.35 + 0.65 * Math.min(1, fast + churn), 1 - 0.8 * s.sink, 0, 1]);
        if (ahead && fast > 0.12 && s.sink === 0) this.waves.get(s.navy)!.add(this.one, 0, [Math.min(1, 1.15 * fast), 0, 0, 1]);
      }
      // The wake lies where the ship has been, so it bends with her course.
      const back = craft.length * 0.40 * (ahead ? -1 : 1), px = at.x + sn * back, pz = at.z + cs * back, last = tr[0], k = on && s.sink === 0 ? Math.max(0, fast - 0.08) : 0;
      if (!last || Math.hypot(px - last.x, pz - last.z) > EVERY || time < last.t) { if (last && (time < last.t || Math.hypot(px - last.x, pz - last.z) > 60)) tr.length = 0; tr.unshift({ x: px, z: pz, nx: cs, nz: -sn, t: time, k }); if (tr.length > TRAIL - 1) tr.pop(); }
      for (let j = 0; j < TRAIL; j++) {
        const p = j ? tr[Math.min(j - 1, tr.length - 1)]! : { x: px, z: pz, nx: cs, nz: -sn, t: time, k }, age = time - p.t, wide = craft.beam * (0.75 + 0.17 * age), fade = j > tr.length ? 0 : p.k * Math.max(0, 1 - age / LASTS) ** 1.5;
        for (let q = 0; q < w; q++) { const o = ((i * TRAIL + j) * w + q), [out, white] = ACROSS[q]!; this.pos[o * 3] = p.x + p.nx * out * wide; this.pos[o * 3 + 1] = 0; this.pos[o * 3 + 2] = p.z + p.nz * out * wide; this.col[o * 4] = white; this.col[o * 4 + 3] = fade * 0.9; }
      }
    });
    this.trail.updateVerticesData('position', this.pos); this.trail.updateVerticesData('color', this.col);
    for (const m of [...this.skirts.values(), ...this.waves.values()]) m.end();
  }
}
const mesh = (scene: Scene, name: string, pos: number[], col: number[], idx: number[]): Mesh => { const m = new Mesh(name, scene), v = new VertexData(); v.positions = pos; v.colors = col; v.indices = idx; v.applyToMesh(m); return m; };
/** The hull's own outline on the water: a line of foam that licks at the planks, and the dark water under her sides. */
function skirt(scene: Scene, navy: Navy): Mesh {
  const o = LINES[MODEL[navy]], N = 22, pos: number[] = [], col: number[] = [], idx: number[] = [], rings: readonly (readonly [number, number, number])[] = [[-0.5, 0.75, 1], [0.0, 0.75, 1], [0.35, 0.42, 0.85], [1.0, 0, 0.55], [3.2, 0, 0]], line: [number, number, number, number][] = [];
  for (const e of [1, -1]) for (let i = 0; i <= N; i++) { const t = e > 0 ? i / N : 1 - i / N, a = Math.PI * t; line.push([e * o.beam(t) * 0.72, o.z[0] + 0.6 + (o.z[1] - o.z[0] - 0.8) * t, e * Math.sin(a), -Math.cos(a)]); }
  for (const [out, r, g] of rings) for (const [x, z, nx, nz] of line) { pos.push(x + nx * out, 0, z + nz * out); col.push(r, g, 0, 1); }
  const n = line.length; for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; idx.push(a, b, a + n, a + n, b, b + n); }
  return mesh(scene, `skirt-${navy}`, pos, col, idx);
}
/** The two waves that a bow pushes up and that run off along her sides. */
function bowWave(scene: Scene, navy: Navy): Mesh {
  const o = LINES[MODEL[navy]], long = (o.z[1] - o.z[0]) * 1.05, bow = o.z[1] + (navy === 'fin' ? 0.2 : 1.6), N = 12, pos: number[] = [], col: number[] = [], idx: number[] = [], S = [[-0.5, 0], [-0.1, 0.9], [0.25, 1], [1.0, 0.35], [2.0, 0]] as const;
  for (const e of [1, -1]) for (let i = 0; i <= N; i++) { const t = i / N, x = 0.15 + o.beam(0.5) * 0.62 * Math.min(1, t * 3.2) + long * 0.17 * t, z = bow - long * t, w = 0.35 + 1.5 * t, k = Math.min(1, t * 14 + 0.5) * Math.pow(1 - t, 1.2); for (const [q, r] of S) { pos.push(e * (x + q * w), 0, z); col.push(r, 0, 0, k); } }
  for (const e of [0, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = (e * (N + 1) + i) * 5 + j, b = a + 5; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  return mesh(scene, `bow-wave-${navy}`, pos, col, idx);
}
