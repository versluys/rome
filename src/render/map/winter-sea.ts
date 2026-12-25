// Where the winter sea looks dangerous (#319): on the open and coastal water where a storm can strike a fleet, and not
// in harbors, bays and on rivers. The rule is the campaign's (`exposed` in src/campaign/weather.ts). The map has to know
// it for every hex and not for one fleet, so it is read here from the same file, and a test holds the two together.
// No Babylon here: layers/sea.ts draws it.
import type { MovementFile, RegionsFile } from '../../shared/hexmap';

/** Every hex of water where a winter storm can strike. */
export function stormHexes(m: Pick<MovementFile, 'hexes' | 'harbors'>, regions: RegionsFile): Set<string> {
  const land = new Set(regions.regions.flatMap(r => r.hexes)), ports = new Set(m.harbors.filter(h => land.has(h.hex)).map(h => h.hex));
  return new Set(m.hexes.filter(h => (h.water === 'open' || h.water === 'coastal') && !ports.has(h.id)).map(h => h.id));
}

export interface SeaMask {
  readonly w: number; readonly h: number;
  /** Km: the west and south edge of the first cell, and how wide a cell is. Rows run north. */
  readonly x: number; readonly z: number; readonly cell: number;
  /** Four numbers a cell, 0 to 255: how wild the water is, how near the land, how much mist lies over it, and nothing. */
  readonly data: Uint8Array;
}

/** How soon the calm of a harbor goes over into the sea, km: a little outside its hex. */
const CALM_KM = 7;
/** The shallows along the land keep their color. Beyond them it is as wild as anywhere. Km. */
const SHORE_KM = 9;
const smooth = (t: number): number => { const u = t < 0 ? 0 : t > 1 ? 1 : t; return u * u * (3 - 2 * u); };

/**
 * The mask of the sea. `wild`: the hexes of `stormHexes`. `inPlay`: every hex of the grid. Water outside of it is open sea too.
 * `isLand` and `mist` take world km.
 */
export function seaMask(wild: ReadonlySet<string>, inPlay: ReadonlySet<string>, radiusM: number, isLand: (x: number, z: number) => boolean, mist: (x: number, z: number) => number, cell: number): SeaMask {
  const R = radiusM / 1000, b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const id of wild) { const [q, r] = id.split(',').map(Number) as [number, number], x = 1.5 * R * q, z = -Math.sqrt(3) * R * (r + q / 2); b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); }
  const x0 = b.x0 - 150, z0 = b.z0 - 150, w = Math.ceil((b.x1 + 30 - x0) / cell), h = Math.ceil((b.z1 + 150 - z0) / cell), data = new Uint8Array(w * h * 4);
  // How far it is to the nearest land and to the nearest safe water, in cells.
  const shore = new Float32Array(w * h).fill(1e6), calm = new Float32Array(w * h).fill(1e6);
  // Safe water is drawn hex by hex, over the cells each of them covers. Hexes with no water in them cost no more than a look.
  for (let o = 0, j = 0; j < h; j++) for (let i = 0; i < w; i++, o++) if (isLand(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)) shore[o] = 0;
  const H = (Math.sqrt(3) / 2) * R;
  for (const id of inPlay) {
    if (wild.has(id)) continue;
    const at = id.indexOf(','), q = Number(id.slice(0, at)), r = Number(id.slice(at + 1)), x = 1.5 * R * q, z = -Math.sqrt(3) * R * (r + q / 2);
    if (x + R < x0 || x - R > x0 + w * cell) continue;
    for (let j = Math.max(0, Math.ceil((z - H - z0) / cell - 0.5)); j < h && z0 + (j + 0.5) * cell <= z + H; j++) {
      const half = R - Math.abs(z0 + (j + 0.5) * cell - z) / Math.sqrt(3);
      for (let i = Math.max(0, Math.ceil((x - half - x0) / cell - 0.5)); i < w && x0 + (i + 0.5) * cell <= x + half; i++) if (shore[j * w + i]) calm[j * w + i] = 0;
    }
  }
  spread(shore, w, h); spread(calm, w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, s = shore[o]! * cell;
    if (!s) { data[4 * o + 1] = 255; continue; } // the nearness of the shore is whole on land, so that what is read between two cells does not turn back at the beach
    data[4 * o] = 255 * smooth((calm[o]! * cell) / CALM_KM);
    data[4 * o + 1] = 255 * (1 - Math.min(1, s / SHORE_KM));
    data[4 * o + 2] = 255 * Math.min(1, mist(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell));
  }
  return { w, h, x: x0, z: z0, cell, data };
}

/** Distances from the cells that hold 0, once down the picture and once up it. */
function spread(far: Float32Array, w: number, h: number): void {
  const D = Math.SQRT2;
  for (const s of [1, -1] as const) for (let jj = 0; jj < h; jj++) {
    const j = s > 0 ? jj : h - 1 - jj, prev = j - s >= 0 && j - s < h;
    for (let ii = 0; ii < w; ii++) {
      const i = s > 0 ? ii : w - 1 - ii, o = j * w + i, up = o - s * w, back = i - s >= 0 && i - s < w, on = i + s >= 0 && i + s < w;
      let d = far[o]!;
      if (!d) continue;
      if (back) d = Math.min(d, far[o - s]! + 1);
      if (prev) { d = Math.min(d, far[up]! + 1); if (back) d = Math.min(d, far[up - s]! + D); if (on) d = Math.min(d, far[up + s]! + D); }
      far[o] = d;
    }
  }
}

/**
 * One tile of swell, which repeats: its height, how it catches the light, and where the wind tears its crests white, each
 * 0 to 255, and nothing. A few dozen long waves that run nearly the same way, so that crests form, break off and meet.
 */
export function swell(n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4), waves: [number, number, number, number][] = [];
  let seed = 7;
  const die = (): number => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296; };
  // Whole waves across the tile, so that it repeats. They come from the north-west.
  for (const [a, b, amp] of [[2, -3, 1], [3, -3, 0.9], [2, -4, 0.8], [3, -5, 0.62], [4, -4, 0.6], [1, -4, 0.5], [5, -6, 0.36], [3, -8, 0.3], [7, -7, 0.26], [6, -10, 0.2], [11, -9, 0.16], [8, -14, 0.13], [15, -12, 0.1], [12, -19, 0.08]] as const) waves.push([a, b, amp, die() * 2 * Math.PI]);
  // Angles are counted in steps of a table, `T` to the whole turn, which is far quicker than the sine itself.
  const T = 4096, sin = Float32Array.from({ length: T }, (_, i) => Math.sin((i * 2 * Math.PI) / T)), step = T / n, height = new Float32Array(n * n);
  const amps = waves.map(x => x[2]), turns = waves.map(([a, b, , p]) => [a * step, b * step, (p * T) / (2 * Math.PI)] as const);
  let top = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const bent = (0.55 * sin[((i + 2 * j) * step + 650) & (T - 1)]! + 0.4 * sin[((3 * i - j) * step) & (T - 1)]!) * (T / (2 * Math.PI));
    let v = 0;
    for (let k = 0; k < turns.length; k++) { const w = turns[k]!, s = sin[(w[0] * i + w[1] * j + w[2] + bent) & (T - 1)]!; v += amps[k]! * (s > 0 ? s * (0.6 + 0.4 * s) : s * 0.75); } // sharper above than below
    height[j * n + i] = v; top = Math.max(top, Math.abs(v));
  }
  // The foam lies in short streaks along the crests: small waves that run the same way and break each other up.
  const streaks = Array.from({ length: 11 }, () => { const k = 15 + 23 * die(), turn = -0.98 + (die() - 0.5) * 1.15; return [Math.round(k * Math.cos(turn)) * step, Math.round(k * Math.sin(turn)) * step, die() * T] as const; });
  const at = (i: number, j: number): number => height[((j + n) % n) * n + ((i + n) % n)]! / top;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = at(i, j), slope = (at(i - 1, j + 1) - at(i + 1, j - 1)) * n * 0.035, o = 4 * (j * n + i);
    let rag = 0;
    for (let k = 0; k < streaks.length; k++) { const w = streaks[k]!; rag += sin[(w[0] * i + w[1] * j + w[2]) & (T - 1)]!; }
    out[o] = 127.5 + 127.5 * v; out[o + 1] = Math.max(0, Math.min(255, 127.5 + 127.5 * slope)); out[o + 2] = Math.max(0, Math.min(255, 127.5 + 22 * rag));
  }
  return out;
}
