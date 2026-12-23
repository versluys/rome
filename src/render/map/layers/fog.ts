// The ground out of the player's sight, a little darker (#280): an empty hex there may not be empty.
// One mesh for all the land in play, made once. A new sight only changes how dark its points are, so it
// costs next to nothing after an order and one draw call in between. It lies over the ground, the roads,
// the trees and the buildings, and under the hex lines, the armies and the names.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { GROUP, type MapContext, type MapLayer } from './layer';

const COLOR = [0.07, 0.06, 0.12] as const, DARK = 0.36, LIFT = 0.15;
/** Points of one hex: its middle, six half way out, twelve round the edge. */
const PTS = 19;

export class FogLayer implements MapLayer {
  private readonly mesh: Mesh;
  private readonly colors: Float32Array;
  /** The six neighbours of each hex as places in `hexes`, or -1, in the order of its edges. */
  private readonly beside: Int32Array;
  private readonly wet: Uint8Array;
  private shown = '';

  constructor(ctx: MapContext, private readonly hexes: readonly string[], radiusM: number) {
    const n = hexes.length, pos = new Float32Array(n * PTS * 3), idx = new Uint32Array(n * 72), place = new Map(hexes.map((h, i) => [h, i]));
    this.colors = new Float32Array(n * PTS * 4); this.beside = new Int32Array(n * 6); this.wet = new Uint8Array(n * PTS);
    let v = 0, k = 0;
    hexes.forEach((id, h) => {
      const [q, r] = id.split(',').map(Number) as [number, number], [xm, ym] = hexCenter(q, r, radiusM), cx = xm / 1000, cz = ym / 1000, b = h * PTS, out = hexCorners(cx, cz, radiusM / 1000);
      const at = (x: number, z: number) => { pos.set([x, ctx.groundY(x, z) + LIFT, z], v * 3); this.colors.set(COLOR, v * 4); this.wet[v++] = ctx.isSea(x, z) ? 1 : 0; };
      at(cx, cz);
      for (const [x, z] of out) at((cx + x) / 2, (cz + z) / 2);
      out.forEach(([x, z], i) => {
        const [nx, nz] = out[(i + 1) % 6]!, an = (Math.PI / 3) * i + Math.PI / 6, d = radiusM * Math.sqrt(3);
        at(x, z); at((x + nx) / 2, (z + nz) / 2);
        this.beside[h * 6 + i] = place.get(hexAt(xm + d * Math.cos(an), ym + d * Math.sin(an), radiusM).join(',')) ?? -1;
        const j = (i + 1) % 6, a = b + 1 + i, c = b + 1 + j, e = b + 7 + 2 * i, f = e + 1, g = b + 7 + 2 * j;
        idx.set([b, a, c, a, e, f, a, f, c, c, f, g], k); k += 12;
      });
    });
    const mesh = this.mesh = new Mesh('mapFog', ctx.scene), vd = new VertexData(), mat = new StandardMaterial('mapFogMat', ctx.scene);
    vd.positions = pos; vd.colors = this.colors; vd.indices = idx;
    vd.applyToMesh(mesh, true);
    mat.disableLighting = true; mat.backFaceCulling = false;
    mat.emissiveColor = Color3.White(); mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black();
    mat.needDepthPrePass = true; // a slope behind a ridge is not shaded twice
    mesh.hasVertexAlpha = true; mesh.material = mat; mesh.isPickable = false;
    mesh.renderingGroupId = GROUP.hexFill;
    mesh.alphaIndex = Infinity; // after the snow and the surveys, which share the group
    mesh.freezeWorldMatrix();
    mesh.setEnabled(false);
  }

  /** Darken every hex that is not in `sight`. The edge of it is soft, half a hex either way. */
  show(sight: ReadonlySet<string>): void {
    const dark = Uint8Array.from(this.hexes, h => (sight.has(h) ? 0 : 1)), key = dark.join('');
    if (key === this.shown) return;
    this.shown = key;
    const put = (v: number, share: number) => { this.colors[v * 4 + 3] = this.wet[v] ? 0 : DARK * share; };
    for (let h = 0; h < dark.length; h++) {
      const own = dark[h]!, by = (i: number) => { const o = this.beside[h * 6 + ((i + 6) % 6)]!; return o < 0 ? own : dark[o]!; };
      for (let v = 0; v < 7; v++) put(h * PTS + v, own);
      // A corner touches three hexes, the middle of an edge two.
      for (let i = 0; i < 6; i++) { put(h * PTS + 7 + 2 * i, (own + by(i) + by(i - 1)) / 3); put(h * PTS + 8 + 2 * i, (own + by(i)) / 2); }
    }
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
    this.mesh.setEnabled(true);
  }

  setVisible(on: boolean): void { this.mesh.setEnabled(on && !!this.shown); }
  dispose(): void { this.mesh.material?.dispose(); this.mesh.dispose(); }
}
