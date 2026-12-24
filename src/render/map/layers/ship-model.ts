// The ship of a fleet on the campaign map (#316). THIS FILE IS A STAND-IN: the Art agent makes the three real models
// (src/render/style/ships/), and they go in here, behind `shipModel`. Nothing else on the map knows how a ship is made.
//
// What `shipModel` gives back: one mesh, its bow toward +z, its water line at y 0 and its mast at the middle, about
// 3 long, so that it stands beside a man of 1.8 and is read from the same distance. The figure (armies.ts) puts the
// banner on it as its mast, and lights it. Each navy has a silhouette of its own:
//   sunbeak  long, low and narrow, with a bronze beak at the water, a high curled stern and one slanted sail
//   fin      small and light, sharp at both ends, with a tall fin at bow and stern
//   span     broad and heavy, with a castle at the stern and a boarding bridge that stands up at the bow
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';
import type { FactionCode } from '../../../shared/hexmap';
import { FACTION_COLORS } from '../../style/palettes';

type P = readonly [number, number, number];
type C = readonly [number, number, number];

/** The shapes below are drawn 4.6 long and made this much smaller. */
const SIZE = 0.66;
/** What a faction sails when its ships cannot be made out. Talassa builds none, so it is shown in the plainest. */
const USUAL: Readonly<Record<FactionCode, string>> = { valley: 'span', cascadia: 'fin', southland: 'sunbeak', basin: 'span' };

const rgb = (hex: string): C => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as C;
const dim = (c: C, k: number): C => [c[0] * k, c[1] * k, c[2] * k];
const WOOD: C = [0.45, 0.29, 0.16], DARK: C = [0.27, 0.17, 0.1], PALE: C = [0.72, 0.56, 0.36], BRONZE: C = [0.86, 0.62, 0.26], LINEN: C = [0.93, 0.88, 0.76];

/** Flat faces with a color each. */
class Shape {
  readonly pos: number[] = []; readonly col: number[] = []; readonly idx: number[] = [];
  face(c: C, ...ps: P[]): void {
    const o = this.pos.length / 3;
    for (const p of ps) { this.pos.push(...p); this.col.push(...c, 1); }
    for (let i = 2; i < ps.length; i++) this.idx.push(o, o + i - 1, o + i);
  }
  /** The same on both sides of the ship. */
  both(c: C, ...ps: P[]): void { this.face(c, ...ps); this.face(c, ...ps.map(([x, y, z]): P => [-x, y, z]).reverse()); }
  box(c: C, [x, y, z]: P, [w, h, d]: P): void {
    const v = (a: number, b: number, e: number): P => [x + (a * w) / 2, y + (b * h) / 2, z + (e * d) / 2];
    this.face(c, v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1));
    this.face(dim(c, 0.86), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), v(1, -1, -1)); this.face(dim(c, 0.86), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), v(-1, -1, 1));
    this.face(dim(c, 0.75), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)); this.face(dim(c, 0.75), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1));
  }
  /** A plank of the thickness `t`, standing along the ship: a fin, a stem, a curl. */
  blade(c: C, t: number, ps: readonly (readonly [z: number, y: number])[]): void {
    const side = (x: number): P[] => ps.map(([z, y]): P => [x, y, z]);
    this.face(c, ...side(t / 2)); this.face(c, ...side(-t / 2).reverse());
    ps.forEach(([z, y], i) => { const [z2, y2] = ps[(i + 1) % ps.length]!; this.face(dim(c, 0.8), [-t / 2, y, z], [t / 2, y, z], [t / 2, y2, z2], [-t / 2, y2, z2]); });
  }
}

interface Rib { /** Along the ship. */ readonly z: number; /** Half its width. */ readonly w: number; /** Height of the rail. */ readonly up: number }
/** The hull from bow to stern, with a stripe under the rail and a deck inside it. */
function hull(s: Shape, ribs: readonly Rib[], stripe: C, deck: number): void {
  const low = -0.35;
  for (let i = 1; i < ribs.length; i++) {
    const a = ribs[i - 1]!, b = ribs[i]!, band = 0.62;
    const at = (r: Rib, k: number): P => [r.w * (0.6 + 0.4 * k), low + (r.up - low) * k, r.z];
    s.both(DARK, at(a, 0), at(b, 0), at(b, 0.45), at(a, 0.45));
    s.both(WOOD, at(a, 0.45), at(b, 0.45), at(b, band), at(a, band));
    s.both(stripe, at(a, band), at(b, band), at(b, 0.92), at(a, 0.92));
    s.both(PALE, at(a, 0.92), at(b, 0.92), at(b, 1), at(a, 1));
    const inn = (r: Rib): number => Math.max(0, r.w - 0.07), floor = (r: Rib): number => Math.min(r.up - 0.02, deck + Math.max(0, r.up - 0.62));
    s.both(PALE, at(a, 1), at(b, 1), [inn(b), b.up, b.z], [inn(a), a.up, a.z]);
    s.both(DARK, [inn(a), a.up, a.z], [inn(b), b.up, b.z], [inn(b), floor(b), b.z], [inn(a), floor(a), a.z]);
    s.face(dim(PALE, 0.86), [-inn(a), floor(a), a.z], [-inn(b), floor(b), b.z], [inn(b), floor(b), b.z], [inn(a), floor(a), a.z]);
  }
}
/** Oars down to the water on both sides. */
function oars(s: Shape, n: number, from: number, to: number, w: number, out: number, y: number): void {
  for (let i = 0; i < n; i++) {
    const z = from + ((to - from) * i) / (n - 1), t = 0.045;
    s.both(PALE, [w, y, z - t], [w, y, z + t], [out, -0.05, z - 0.18 + t], [out, -0.05, z - 0.18 - t]);
    s.both(LINEN, [out - 0.28, 0.07, z - 0.24], [out - 0.28, 0.07, z - 0.04], [out, -0.04, z - 0.08], [out, -0.04, z - 0.3]);
  }
}
/** Round shields along the rail, as squares on their point: at this size nobody sees the difference. */
function shields(s: Shape, n: number, from: number, to: number, w: number, y: number, a: C, b: C): void {
  for (let i = 0; i < n; i++) { const z = from + ((to - from) * i) / (n - 1), r = 0.17; s.both(i % 2 ? a : b, [w, y + r, z], [w, y, z + r], [w, y - r, z], [w, y, z - r]); }
}

const BUILD: Readonly<Record<string, (s: Shape, lead: C, trim: C) => void>> = {
  sunbeak(s, lead, trim) {
    hull(s, [{ z: 2.15, w: 0.02, up: 0.62 }, { z: 1.6, w: 0.24, up: 0.52 }, { z: 0.7, w: 0.43, up: 0.46 }, { z: -0.7, w: 0.45, up: 0.46 }, { z: -1.7, w: 0.32, up: 0.6 }, { z: -2.2, w: 0.1, up: 0.95 }], trim, 0.26);
    s.blade(BRONZE, 0.2, [[1.7, 0.16], [2.35, 0.1], [2.95, 0.02], [2.35, -0.14], [1.7, -0.2]]); // the beak
    s.blade(lead, 0.1, [[2.05, 0.5], [2.35, 0.85], [2.3, 1.15], [2.05, 0.95], [1.9, 0.6]]);
    s.blade(BRONZE, 0.12, [[-2.05, 0.8], [-2.45, 1.3], [-2.4, 1.85], [-1.95, 2.05], [-2.1, 1.75], [-2.15, 1.35], [-1.85, 0.75]]); // the curl
    oars(s, 9, 1.25, -1.45, 0.42, 1.3, 0.34);
    // One long slanted sail.
    s.face(lead, [0.08, 0.95, 1.55], [0.1, 1.05, -1.15], [0.06, 2.75, -0.95]); s.face(trim, [0.085, 0.95, 1.55], [0.1, 1.0, -1.15], [0.1, 1.26, -1.13]);
    s.blade(DARK, 0.06, [[1.66, 0.86], [-1.02, 2.88], [-1.02, 2.8], [1.66, 0.78]]);
  },
  fin(s, lead, trim) {
    hull(s, [{ z: 1.75, w: 0.02, up: 0.85 }, { z: 1.2, w: 0.27, up: 0.55 }, { z: 0.45, w: 0.44, up: 0.42 }, { z: -0.45, w: 0.44, up: 0.42 }, { z: -1.2, w: 0.27, up: 0.55 }, { z: -1.75, w: 0.02, up: 0.85 }], trim, 0.2);
    s.blade(DARK, 0.12, [[1.55, 0.5], [1.85, 0.9], [1.75, 2.1], [1.42, 1.15], [1.3, 0.62]]); // the fins
    s.blade(lead, 0.14, [[1.62, 0.95], [1.8, 1.0], [1.73, 1.8], [1.5, 1.2]]);
    s.blade(DARK, 0.12, [[-1.3, 0.62], [-1.42, 1.2], [-1.9, 2.5], [-1.95, 0.95], [-1.55, 0.5]]);
    s.blade(lead, 0.14, [[-1.55, 0.95], [-1.62, 1.35], [-1.86, 2.1], [-1.87, 1.0]]);
    oars(s, 5, 0.8, -0.75, 0.4, 1.15, 0.32);
    shields(s, 5, 0.75, -0.75, 0.47, 0.38, lead, trim);
  },
  span(s, lead, trim) {
    hull(s, [{ z: 2.05, w: 0.2, up: 0.85 }, { z: 1.6, w: 0.5, up: 0.72 }, { z: 0.8, w: 0.66, up: 0.62 }, { z: -0.9, w: 0.66, up: 0.62 }, { z: -1.75, w: 0.52, up: 0.75 }, { z: -2.1, w: 0.36, up: 0.95 }], lead, 0.38);
    s.face(WOOD, [-0.2, 0.85, 2.05], [0.2, 0.85, 2.05], [0.12, -0.35, 2.05], [-0.12, -0.35, 2.05]); s.face(WOOD, [0.36, 0.95, -2.1], [-0.36, 0.95, -2.1], [-0.2, -0.35, -2.1], [0.2, -0.35, -2.1]);
    s.box(WOOD, [0, 0.95, -1.55], [0.92, 0.55, 0.9]); s.box(trim, [0, 1.25, -1.55], [1.04, 0.12, 1.02]); // the castle
    for (const z of [-1.95, -1.55, -1.15]) for (const x of [-0.45, 0.45]) s.box(PALE, [x, 1.38, z], [0.14, 0.16, 0.2]);
    // The bridge, up at the bow and leaning back, with its hook.
    s.face(PALE, [-0.27, 0.72, 1.2], [0.27, 0.72, 1.2], [0.27, 2.5, 1.75], [-0.27, 2.5, 1.75]); s.face(dim(PALE, 0.8), [0.27, 0.72, 1.14], [-0.27, 0.72, 1.14], [-0.27, 2.5, 1.69], [0.27, 2.5, 1.69]);
    for (const k of [0.25, 0.5, 0.75]) s.box(DARK, [0, 0.72 + 1.78 * k, 1.18 + 0.55 * k], [0.6, 0.06, 0.12]);
    s.blade([0.5, 0.51, 0.54], 0.1, [[1.7, 2.45], [2.1, 2.42], [1.76, 2.62]]);
    s.box(DARK, [0, 1.15, 1.08], [0.1, 1.3, 0.1]);
    oars(s, 6, 0.85, -1.0, 0.62, 1.45, 0.4);
    shields(s, 6, 0.85, -1.0, 0.69, 0.55, trim, LINEN);
  },
};

const made = new WeakMap<Scene, Map<string, Mesh>>();

/** The ship of a fleet: the kind of its squadrons, or of the faction when they cannot be made out, in the faction's colors. */
export function shipModel(scene: Scene, mat: Material, faction: FactionCode, type: string | undefined): Mesh {
  const t = type && Object.hasOwn(BUILD, type) ? type : USUAL[faction], key = `${faction}-${t}`;
  let all = made.get(scene);
  if (!all) made.set(scene, all = new Map());
  let first = all.get(key);
  if (!first) {
    const s = new Shape(), { lead, trim } = FACTION_COLORS[faction], normals: number[] = [], vd = new VertexData();
    BUILD[t]!(s, rgb(lead), rgb(trim));
    VertexData.ComputeNormals(s.pos, s.idx, normals);
    first = new Mesh(`ship-${key}`, scene);
    vd.positions = s.pos.map(x => x * SIZE); vd.colors = s.col; vd.normals = normals; vd.indices = s.idx;
    vd.applyToMesh(first);
    first.material = mat; first.setEnabled(false);
    all.set(key, first);
  }
  // Every fleet of a kind shares the one shape on the graphics card.
  const m = first.clone(`ship-${key}`, null)!;
  m.setEnabled(true);
  return m;
}
