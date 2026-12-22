// Colors for the troop figures (North Star troops, #201). Owned by the Art agent.
// Each material slot has a base color or one of the hero's procedural textures, sampled per vertex at a
// blur that matches the vertex spacing, and a gloss: how much the surface shines, 0 matt to 1 polished
// metal. Faction colors follow option A (#113): blue with red trim, gold with fir green trim.
import { clothTex, hexc, leatherTex, metalTex, skinTex, woodTex } from '../hero/textures';
import type { C3, Tex } from '../hero/textures';
import type { FigureId } from './roster';
import { troop } from './roster';

type Rgb = [number, number, number];
interface Slot { readonly tex?: () => Tex; readonly rgb?: Rgb; readonly tile?: number; readonly gloss: number; readonly at?: (u: number, v: number) => Rgb; readonly hem?: number; readonly of?: string }

const S = 256;
const plaid = (key: string, base: string, sett: [string, number][], seed: number) => (): Tex => memo(key, () => clothTex(S, hexc(base), seed, { sett: sett.map(([c, w]) => [hexc(c), w] as [C3, number]), scale: 2 }).albedo);
const cache = new Map<string, Tex>();
function memo(k: string, f: () => Tex): Tex { let t = cache.get(k); if (!t) { t = f(); cache.set(k, t); } return t; }

const COATS = { bay: ['#6b3f24', '#1e1612'], dark: ['#3a281e', '#14100e'], grey: ['#c9c5bd', '#6b6864'], dun: ['#b08a58', '#2c2018'] } as const;

type P2 = readonly [number, number];
/** Is (x, y) inside a closed outline? */
function inside(o: readonly P2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const a = o[i]!, b = o[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}

// The faction devices match Art's hero shields (Dec 21): an imperial eagle over the river for the
// Valley, a breaching orca for Cascadia. Outlines are in shield units, x to the viewer's right, y up.
const FEATHERS: readonly (readonly P2[])[] = [[0.10, 0.36, 0.41], [0.075, 0.25, 0.43], [0.05, 0.14, 0.41], [0.02, 0.05, 0.35]].map(([y0, y1, x1]) => { // one wing, inner to outer edge
  const a: P2 = [0.045, y0! + 0.03], b: P2 = [x1!, y1!]; const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny), w = 0.036;
  const at = (t: number, k: number): P2 => [a[0] + (b[0] - a[0]) * t + (nx / l) * w * k, a[1] + (b[1] - a[1]) * t + (ny / l) * w * k + 0.05 * t * t];
  return [at(0, -1), at(0.6, -1.25), at(0.95, -0.8), at(1, 0), at(0.92, 0.9), at(0.5, 1.2), at(0, 1)];
});
const EAGLE_BODY: readonly P2[] = [[-0.055, 0.17], [-0.06, 0.02], [-0.045, -0.10], [-0.095, -0.21], [-0.04, -0.235], [0, -0.215], [0.04, -0.235], [0.095, -0.21], [0.045, -0.10], [0.06, 0.02], [0.055, 0.17], [0.04, 0.28], [0, 0.32], [-0.035, 0.30], [-0.055, 0.25]];
const EAGLE_BEAK: readonly P2[] = [[-0.045, 0.295], [-0.095, 0.27], [-0.105, 0.225], [-0.075, 0.245], [-0.045, 0.245]];
/** 0 outside, 1 the bird, 2 the beak. */
const eagle = (x: number, y: number): 0 | 1 | 2 => (inside(EAGLE_BEAK, x, y) ? 2 : inside(EAGLE_BODY, x, y) || FEATHERS.some(f => inside(f, Math.abs(x), y)) ? 1 : 0);

const SPINE: readonly P2[] = [[0.088, 0.432], [0.066, 0.375], [0.032, 0.28], [0.006, 0.17], [-0.008, 0.05], [-0.008, -0.08], [0.006, -0.2], [0.026, -0.3], [0.034, -0.345]], HALF = [0.012, 0.047, 0.08, 0.1, 0.106, 0.092, 0.062, 0.031, 0.021];
const flank = (i: number, k: number): P2 => { const a = SPINE[Math.max(0, i - 1)]!, c = SPINE[Math.min(SPINE.length - 1, i + 1)]!, dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy); return [SPINE[i]![0] - (dy / l) * HALF[i]! * k, SPINE[i]![1] + (dx / l) * HALF[i]! * k]; };
const ORCA: readonly (readonly P2[])[] = [
  [...SPINE.map((_, i) => flank(i, 1)), ...SPINE.map((_, i) => flank(SPINE.length - 1 - i, -1))],
  [[-0.095, 0.11], [-0.215, 0.02], [-0.225, -0.045], [-0.10, -0.03]], // back fin
  [[0.075, 0.20], [0.185, 0.115], [0.195, 0.055], [0.085, 0.09]],     // flipper
  [[0.02, -0.33], [-0.10, -0.385], [-0.125, -0.435], [0.03, -0.395], [0.165, -0.43], [0.15, -0.37], [0.05, -0.33]], // flukes
];
const ORCA_BELLY: readonly P2[] = [[0.098, 0.41], [0.115, 0.35], [0.105, 0.24], [0.085, 0.10], [0.062, -0.02], [0.05, 0.10], [0.062, 0.24], [0.088, 0.34]];
/** 0 outside, 1 the whale, 2 its pale belly and eye patch. */
const orca = (x: number, y: number): 0 | 1 | 2 => (inside(ORCA_BELLY, x, y) || Math.hypot((x - 0.015) * 0.8 - (y - 0.325) * 0.4, (y - 0.325) * 1.0 + (x - 0.015) * 0.5) < 0.019 ? 2 : ORCA.some(o => inside(o, x, y)) ? 1 : 0);

const WHITE = hexc('#f1ebdc'), RED = hexc('#c22430'), BLUE = hexc('#2349b8'), GOLD = hexc('#f0b226'), FIR = hexc('#1c5230'), INK = hexc('#12331f'), PALE = hexc('#f4ead0');
/** Legion shield, tall: river blue, a red border, the eagle over the river. */
const tallRiver = (u: number, v: number): Rgb => {
  const x = 0.5 - u, y = (v - 0.5) * 1.667, edge = Math.min(0.5 - Math.abs(x), 0.833 - Math.abs(y));
  if (edge < 0.065) return RED;
  if (edge < 0.085) return WHITE;
  const e = eagle(x / 1.02, (y - 0.24) / 1.02);
  if (e) return e === 2 ? hexc('#dca53f') : WHITE;
  return [0, 0.115].some(d => Math.abs(y + 0.47 + d - 0.035 * Math.sin(x * 17)) < 0.026) ? WHITE : BLUE;
};
/** Round river shield for marines, horsemen and skirmishers: a red field, the white river and a blue rim. */
const roundRiver = (u: number, v: number): Rgb => {
  const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y);
  if (r > 0.445) return BLUE;
  if (r > 0.415) return WHITE;
  return [0.09, -0.09].some(d => Math.abs(y + d - 0.05 * Math.sin(x * 15)) < 0.042) ? WHITE : RED;
};
const orcaOn = (x: number, y: number): Rgb => { const o = orca(x, y); return o === 1 ? INK : o === 2 ? PALE : GOLD; };
/** Torcbearer shield, oval: gold, a fir green rim, the orca breaching up its length. */
const ovalClan = (u: number, v: number): Rgb => {
  const x = (0.5 - u) * 0.60, y = (v - 0.5) * 1.14, e = Math.hypot(x / 0.30, y / 0.57);
  return e > 0.885 ? FIR : orcaOn(x, y - 0.01);
};
/** Round clan shield: gold, a fir green rim, a smaller orca leaning across it. */
const roundClan = (u: number, v: number): Rgb => {
  const x = 0.5 - u, y = v - 0.5, r = Math.hypot(x, y), a = 0.5, c = Math.cos(a), s = Math.sin(a);
  return r > 0.435 ? FIR : orcaOn((x * c + y * s) / 0.86, (-x * s + y * c) / 0.86);
};

function slots(id: FigureId): Record<string, Slot> {
  const t = troop(id), rr = t.side === 0, coat = COATS[t.horse?.coat ?? 'bay'];
  const cl = (key: string, hex: string, seed: number): Slot => ({ tex: () => memo(key, () => clothTex(S, hexc(hex), seed).albedo), tile: 0.25, gloss: 0.03 });
  const metal = (key: string, a: string, b: string, gloss: number, seed: number): Slot => ({ tex: () => memo(key, () => metalTex(S, hexc(a), hexc(b), [0.2, 0.4], 1, seed, 0.5).albedo), tile: 0.3, gloss });
  const pg: [string, number][] = [['#f0b43a', 10], ['#1e5a34', 4], ['#f0b43a', 2], ['#8a5a1c', 1.5], ['#f0b43a', 6]];
  const pt: [string, number][] = [['#2a6440', 8], ['#1c2a1e', 3], ['#2a6440', 3], ['#e2a83a', 1.5], ['#2a6440', 3], ['#6b3a22', 3]];
  const dark = t.man.helmet === 'plume' || t.man.helmet === 'knob';
  return {
    skin: { tex: () => memo(rr ? 'skinr' : 'skinh', () => skinTex(S, hexc(rr ? '#b98260' : '#cf9a78'), 11).albedo), tile: 0.2, gloss: 0.10 },
    eye: { rgb: hexc('#16120f'), gloss: 0.5 },
    hair: { rgb: hexc(rr ? '#33241a' : id === 'warband' ? '#94512a' : id === 'hc_torc' ? '#a4451f' : id === 'hc_skirm' ? '#6b4426' : '#a8672f'), gloss: 0.14 },
    fur: { rgb: hexc('#6f655a'), gloss: 0.03 },
    coat: { rgb: hexc(coat[0]), gloss: 0.20 }, points: { rgb: hexc(coat[1]), gloss: 0.12 }, mane: { rgb: hexc(id === 'rr_legate' ? '#e4e0d6' : coat[1]), gloss: 0.16 },
    tunic: rr ? cl('tr' + (dark ? 'd' : ''), dark ? '#2850b8' : '#3060dc', 43) : id === 'hc_archer' ? cl('tha', '#d99b2c', 44) : cl('th', '#f2b63a', 45),
    // the skirt of a tunic: its texture coordinate runs up from the hem, so the lowest hand's breadth is trim
    skirt: { hem: 0.032, of: 'tunic', gloss: 0.03 },
    trim: cl(rr ? 'xr' : 'xh', rr ? '#c62530' : '#1f5d37', 46),
    cloak: rr ? cl('kr' + id, id === 'rr_legate' ? '#b81f2b' : '#2244a8', 47) : { tex: plaid('kh', '#f0b43a', pg, 48), tile: 0.42, gloss: 0.03 },
    cloth: rr ? cl('sr', '#2650c8', 49) : cl('sh', '#f0b43a', 50),
    trousers: { tex: plaid('ph', '#2a6440', pt, 51), tile: 0.34, gloss: 0.02 },
    linen: cl(rr ? 'lr' : 'lh', rr ? '#e8e1cf' : '#d9b56a', 52),
    leather: { tex: () => memo('le', () => leatherTex(S, hexc('#6a4528'), 33).albedo), tile: 0.2, gloss: 0.14 },
    leatherDark: { tex: () => memo('ld', () => leatherTex(S, hexc('#3a281a'), 35).albedo), tile: 0.2, gloss: 0.12 },
    shaft: { tex: () => memo('wo', () => woodTex(S, hexc('#94704a'), 39).albedo), tile: 0.3, gloss: 0.06 },
    bone: { rgb: hexc('#d8cdb0'), gloss: 0.1 }, fletch: { rgb: hexc(rr ? '#e9e4d8' : '#c9b48a'), gloss: 0 },
    bronze: metal('br', '#c48f42', '#5e3f1c', 0.9, 25), gold: metal('go', '#eeb038', '#96661c', 0.9, 27), silver: metal('si', '#d3d5d8', '#80848c', 0.95, 28),
    iron: metal('ir', '#8d9097', '#4a4640', 0.7, 21), steel: metal('st', '#c3c7cf', '#7c8088', 1, 23),
    scale: metal('sc', id === 'rr_legate' ? '#cfccc2' : '#c8924a', id === 'rr_legate' ? '#77756f' : '#5f3c1a', 0.8, 29),
    mail: metal('ma', '#70737a', '#33343a', 0.42, 31),
    crest: { rgb: hexc('#c8202a'), gloss: 0.1 },
    shieldRiver: { at: tallRiver, gloss: 0.16 },
    shieldClans: { at: ovalClan, gloss: 0.12 },
    shieldRound: { at: rr ? roundRiver : roundClan, gloss: 0.14 },
    // backs are covered in dyed cloth: from behind his own army the player sees mostly shield backs
    shieldBack: { rgb: hexc(rr ? '#2c52bd' : '#d9a035'), gloss: 0.04 },
  };
}

/** Average of a texture over a square of `foot` texels round (u, v), wrapping. */
function box(t: Tex, u: number, v: number, foot: number): Rgb {
  const n = Math.max(1, Math.min(9, Math.round(foot))), st = foot / n, o: Rgb = [0, 0, 0], sz = t.size;
  const w = (x: number) => ((Math.floor(x) % sz) + sz) % sz;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (w(v * sz + (j - (n - 1) / 2) * st) * sz + w(u * sz + (i - (n - 1) / 2) * st)) * 4; for (let c = 0; c < 3; c++) o[c]! += t.data[k + c]! / 255; }
  return [o[0] / (n * n), o[1] / (n * n), o[2] / (n * n)];
}

/** Color painter for one figure: slot, uv and the blur in metres give a color; gloss(slot) its shine. */
export function painter(id: FigureId): { color(slot: string, u: number, v: number, blur: number): Rgb; gloss(slot: string): number } {
  const sl = slots(id), get = (s: string): Slot => { const x = sl[s]; if (!x) throw new Error(`no color for slot ${s}`); return x; };
  const color = (slot: string, u: number, v: number, blur: number): Rgb => {
      const s = get(slot);
      if (s.of) return color(v < s.hem! ? 'trim' : s.of, u, v, blur);
      if (s.at) return s.at(u, v);
      if (s.rgb) return [...s.rgb];
      const tex = s.tex!(), tile = s.tile ?? 1;
      return box(tex, u / tile, v / tile, Math.max(1, (blur / tile) * tex.size));
  };
  return {
    color,
    gloss: s => get(s).gloss,
  };
}
