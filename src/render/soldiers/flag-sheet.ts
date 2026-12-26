// The flags and poles of a big battle in two calls to the graphics chip instead of two for every unit (#369). All the
// pictures a flag can show stand on one sheet, each painted once. A flag is then a rectangle that says which picture is his.
// The rectangles turn to the camera like Babylon's billboards and are drawn from the farthest to the nearest.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { setS } from '../scene/matrices';

/** Pictures side by side on the sheet, and room around each so that no edge takes color from its neighbor, pixels. */
const ACROSS = 8, DOWN = 11, GUTTER = 4;

/** Moves the rectangle's corners in the sheet to the picture that is his. */
class CellPlugin extends MaterialPluginBase {
  constructor(m: StandardMaterial) { super(m, 'FlagCell', 195, { FLAGCELL: false }); this._enable(true); }
  override getClassName(): string { return 'CellPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.FLAGCELL = true; }
  override getAttributes(a: string[]): void { a.push('cell'); }
  override getCustomCode(type: string): { [k: string]: string } | null {
    return type === 'vertex' ? { CUSTOM_VERTEX_DEFINITIONS: '\nattribute vec4 cell;\n', CUSTOM_VERTEX_UPDATE_POSITION: '\nuvUpdated = cell.xy + uv * cell.zw;\n' } : null;
  }
}

export class FlagSheet {
  private readonly mesh: Mesh; private readonly tex: DynamicTexture; private readonly mat: StandardMaterial;
  private readonly cells = new Map<string, number>(); private fresh = false; private n = 0;
  private readonly at: { x: number; y: number; z: number; k: number; roll: number; cell: number; d: number }[] = [];
  private readonly m: Float32Array; private readonly c: Float32Array; private readonly p: Float32Array;

  /** Up to `cap` flags of w by h metres, with pictures of pw by ph pixels, on copies of `pole`, whose middle is `poleY` metres up. */
  constructor(private readonly scene: Scene, cap: number, w: number, h: number, private readonly pw: number, private readonly ph: number, private readonly pole: Mesh, private readonly poleY: number) {
    this.tex = new DynamicTexture('flags', { width: ACROSS * (pw + 2 * GUTTER), height: DOWN * (ph + 2 * GUTTER) }, scene, false); this.tex.hasAlpha = true;
    const mat = this.mat = new StandardMaterial('flags', scene); new CellPlugin(mat);
    mat.diffuseTexture = this.tex; mat.emissiveColor = Color3.White(); mat.disableLighting = true; mat.backFaceCulling = false; mat.useAlphaFromDiffuseTexture = true; mat.fogEnabled = false;
    const m = this.mesh = CreatePlane('flags', { width: w, height: h }, scene); m.material = mat;
    m.alphaIndex = Infinity; // over the shadows, the blood and the dust on the ground, as single flags are
    this.m = new Float32Array(cap * 16); this.c = new Float32Array(cap * 4); this.p = new Float32Array(cap * 16);
    m.thinInstanceSetBuffer('matrix', this.m, 16, false); m.thinInstanceSetBuffer('cell', this.c, 4, false); pole.thinInstanceSetBuffer('matrix', this.p, 16, false);
    for (const q of [m, pole]) { q.isPickable = false; q.alwaysSelectAsActiveMesh = true; q.thinInstanceCount = 0; q.isVisible = false; }
  }

  /** The place of a picture on the sheet. `paint` draws it, from the corner (0, 0), the first time it is asked for. */
  cell(key: string, paint: (ctx: CanvasRenderingContext2D) => void): number {
    let i = this.cells.get(key);
    if (i === undefined) {
      if (this.cells.size >= ACROSS * DOWN) this.cells.clear(); // more than there are: start the sheet over
      i = this.cells.size; this.cells.set(key, i);
      const ctx = this.tex.getContext() as unknown as CanvasRenderingContext2D, x = i % ACROSS * (this.pw + 2 * GUTTER), y = Math.floor(i / ACROSS) * (this.ph + 2 * GUTTER);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(x, y, this.pw + 2 * GUTTER, this.ph + 2 * GUTTER); ctx.beginPath(); ctx.rect(x + GUTTER, y + GUTTER, this.pw, this.ph); ctx.clip(); ctx.translate(x + GUTTER, y + GUTTER); paint(ctx); ctx.restore();
      this.fresh = true;
    }
    return i;
  }

  begin(): void { this.n = 0; }
  /** A pole whose foot is at (x, y, z), `k` times its size, with a flag `up` metres above it (before `k`) that leans by `roll` radians. */
  add(x: number, y: number, z: number, k: number, up: number, roll: number, cell: number): void {
    setS(this.p, this.n * 16, x, y + this.poleY * k, z, k, k, k);
    const f = this.at[this.n] ??= { x: 0, y: 0, z: 0, k: 0, roll: 0, cell: 0, d: 0 }; this.n++;
    f.x = x; f.y = y + up * k; f.z = z; f.k = k; f.roll = roll; f.cell = cell;
  }
  end(): void {
    if (this.fresh) { this.fresh = false; this.tex.update(); }
    const cam = this.scene.activeCamera, n = this.n; this.mesh.isVisible = this.pole.isVisible = n > 0; this.mesh.thinInstanceCount = this.pole.thinInstanceCount = n; if (!n || !cam) return;
    const v = cam.getViewMatrix().m, e = cam.globalPosition, list = this.at.slice(0, n), W = ACROSS * (this.pw + 2 * GUTTER), D = DOWN * (this.ph + 2 * GUTTER);
    for (const f of list) f.d = (f.x - e.x) ** 2 + (f.y - e.y) ** 2 + (f.z - e.z) ** 2;
    list.sort((a, b) => b.d - a.d);
    list.forEach((f, i) => {
      const o = i * 16, b = this.m, c = Math.cos(f.roll) * f.k, s = Math.sin(f.roll) * f.k; // the camera's right and up are the first two columns of its view
      for (let j = 0; j < 3; j++) { const r = v[j * 4]!, u = v[j * 4 + 1]!; b[o + j] = c * r + s * u; b[o + 4 + j] = c * u - s * r; b[o + 8 + j] = v[j * 4 + 2]! * f.k; }
      b[o + 3] = b[o + 7] = b[o + 11] = 0; b[o + 12] = f.x; b[o + 13] = f.y; b[o + 14] = f.z; b[o + 15] = 1;
      const px = f.cell % ACROSS * (this.pw + 2 * GUTTER) + GUTTER, py = Math.floor(f.cell / ACROSS) * (this.ph + 2 * GUTTER) + GUTTER;
      this.c[i * 4] = px / W; this.c[i * 4 + 1] = 1 - (py + this.ph) / D; this.c[i * 4 + 2] = this.pw / W; this.c[i * 4 + 3] = this.ph / D;
    });
    this.mesh.thinInstanceBufferUpdated('matrix'); this.mesh.thinInstanceBufferUpdated('cell'); this.pole.thinInstanceBufferUpdated('matrix');
  }
  dispose(): void { this.mesh.dispose(); this.pole.dispose(); this.mat.dispose(); this.tex.dispose(); }
}
