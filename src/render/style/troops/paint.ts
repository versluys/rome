// Colors for the troop figures (North Star troops, #201). Owned by the Art agent.
// Each material slot has a base color or one of the hero's procedural textures, sampled per vertex at a
// blur that matches the vertex spacing, and a gloss: how much the surface shines, 0 matt to 1 polished
// metal. Faction colors follow option A (#113): blue with red trim, gold with fir green trim, obsidian black
// with turquoise trim, linen white with sun yellow trim.
import { clothTex, hexc, leatherTex, metalTex, shieldHorse, skinTex, woodTex } from '../hero/textures';
import type { C3, Tex } from '../hero/textures';
import type { FigureId } from './roster';
import { troop } from './roster';
import { waisted } from '../hero/textures';

type Rgb = [number, number, number];
interface Slot { readonly tex?: () => Tex; readonly rgb?: Rgb; readonly tile?: number; readonly gloss: number; readonly at?: (u: number, v: number) => Rgb; readonly hem?: number; readonly of?: string }

const S = 256;
const plaid = (key: string, base: string, sett: [string, number][], seed: number) => (): Tex => memo(key, () => clothTex(S, hexc(base), seed, { sett: sett.map(([c, w]) => [hexc(c), w] as [C3, number]), scale: 2 }).albedo);
const cache = new Map<string, Tex>();
function memo(k: string, f: () => Tex): Tex { let t = cache.get(k); if (!t) { t = f(); cache.set(k, t); } return t; }

const COATS = { bay: ['#6b3f24', '#1e1612'], dark: ['#3a281e', '#14100e'], grey: ['#c9c5bd', '#6b6864'], dun: ['#b08a58', '#2c2018'], black: ['#26221f', '#141010'], white: ['#ded9cd', '#8f897d'], sand: ['#c6a474', '#54422e'], sorrel: ['#8c4c28', '#3a2114'] } as const;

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

// ------------------------------------------------------------------ Tallas and Almadena (#284)
const BLACK = hexc('#25252c'), TURQ = hexc('#27aaa0'), BONE = hexc('#d2cec0'), LINEN = hexc('#f1ebd8'), SUN = hexc('#f0b820'), DEEP = hexc('#b57d10');
/** Ward Shield: the hero's own shield, obsidian with the horse. */
const horseTex = (): Tex => memo('horse', () => shieldHorse(512, 61).albedo);
const ward = (u: number, v: number): Rgb => { const r = Math.hypot(u - 0.5, v - 0.5); if (r > 0.435) return TURQ; const c = box(horseTex(), 0.5 + (u - 0.5) * 0.93, 0.5 - (v - 0.5) * 0.93, 3); return r > 0.415 ? BONE : c; };
/** Hinge Guards: turquoise, quartered by a black cross-band, so it is the Ward Shield's colors turned about. */
const midShield = (u: number, v: number): Rgb => { const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y), a = 0.6, p = x * Math.cos(a) + y * Math.sin(a); return r > 0.44 ? BLACK : r > 0.405 ? BONE : Math.abs(p) < 0.105 ? BLACK : TURQ; };
/** Hide Shields: a raw hide, dark hair left on in patches, and a horseshoe arch daubed in turquoise. */
const hideShield = (u: number, v: number): Rgb => {
  const x = (0.5 - u) * 0.82, y = (v - 0.5) * 1.06, r = Math.hypot(x, y + 0.02), n = Math.sin(x * 17 + 1.3) * Math.sin(y * 13 + 0.4) + 0.55 * Math.sin(x * 9 - y * 21);
  if (r > 0.135 && r < 0.215 && (y > -0.13 || Math.abs(x) > 0.16)) return TURQ;
  return n > 0.42 ? hexc('#2c2522') : hexc('#b8976a');
};
/** Small shields of Tallas's skirmishers and Dust Riders: black, turquoise ring. */
const smallBasin = (u: number, v: number): Rgb => { const r = Math.hypot(u - 0.5, v - 0.5); return r > 0.445 ? TURQ : r > 0.415 ? BONE : r > 0.20 && r < 0.29 ? TURQ : BLACK; };
/** A sun of n rays from r0 to r1 round (x, y): 0 outside, 1 on it, 2 on its dark edge. */
const sunAt = (x: number, y: number, r0: number, r1: number, n: number, w: number): 0 | 1 | 2 => {
  const r = Math.hypot(x, y); if (r < r0) return 1;
  const k = TAU / n, a = Math.atan2(y, x) / k, off = Math.abs(a - Math.round(a)) * k * r, half = w * (1 - (r - r0) / (r1 - r0));
  return r < r1 && off < half ? 1 : r < r1 * 1.05 && off < half + 0.007 ? 2 : 0;
};
const TAU = Math.PI * 2;
/** Sun Axes: linen white, a yellow rim, the rayed sun round the boss. */
const sunShield = (u: number, v: number): Rgb => {
  const x = (u - 0.5) * 0.64, y = (v - 0.5) * 1.06, e = Math.hypot(x, y) / (waisted(Math.atan2(y, x)) * 1.02), s = sunAt(x, y, 0.115, 0.265, 12, 0.036);
  return e > 0.88 ? SUN : e > 0.85 ? DEEP : s === 1 ? SUN : s === 2 ? DEEP : LINEN;
};
/** Palm Shields: woven fronds rising from a middle rib, the sun low on the leaf, a yellow border. */
const palmShield = (u: number, v: number): Rgb => {
  const x = (u - 0.5) * 0.70, y = (v - 0.5) * 1.34, top = y > 0 ? Math.pow(Math.pow(Math.abs(x) / 0.35, 2.5) + Math.pow(y / 0.67, 2.5), 0.4) : Math.max(Math.abs(x) / 0.35, -y / 0.67);
  if (top > 0.885) return SUN;
  const s = sunAt(x, y + 0.10, 0.105, 0.265, 12, 0.036); if (s) return s === 1 ? SUN : DEEP;
  const w = (y - Math.abs(x) * 0.9) / 0.15; return w - Math.floor(w) < 0.22 ? hexc('#d2bd84') : LINEN;
};
const smallSouth = (u: number, v: number): Rgb => { const r = Math.hypot(u - 0.5, v - 0.5); return r > 0.415 ? SUN : r > 0.20 && r < 0.29 ? SUN : LINEN; };
const buckler = (u: number, v: number): Rgb => { const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y); return r > 0.42 ? LINEN : Math.abs(Math.sin(Math.atan2(y, x) * 4)) < 0.38 ? LINEN : SUN; };

/** Cloth, leather and metal of the two eastern factions, in their own colors. */
function eastSlots(id: FigureId): Record<string, Slot> {
  const t = troop(id), ba = t.faction === 'basin', coat = COATS[t.horse?.coat ?? 'bay'], k = ba ? 'b' : 's';
  const cl = (key: string, hex: string, seed: number): Slot => ({ tex: () => memo(k + key + hex, () => clothTex(S, hexc(hex), seed).albedo), tile: 0.25, gloss: 0.03 });
  const metal = (key: string, a: string, b: string, gloss: number, seed: number): Slot => ({ tex: () => memo(key, () => metalTex(S, hexc(a), hexc(b), [0.2, 0.4], 1, seed, 0.5).albedo), tile: 0.3, gloss });
  const general = id === 'ta_manes' || id === 'al_noon', black = '#2b2b33', turq = '#27aaa0', white = '#f1ebd8', sun = '#f2bd2a';
  const tunic = !ba ? white : id === 'ta_levy' ? '#3d3a3c' : id === 'ta_dust' ? '#34343b' : id === 'cl_ward' ? turq : black;
  return {
    skin: { tex: () => memo('skin' + k, () => skinTex(S, hexc(ba ? '#c08a63' : '#a8744c'), 11).albedo), tile: 0.2, gloss: 0.10 },
    eye: { rgb: hexc('#16120f'), gloss: 0.5 }, hair: { rgb: hexc(ba ? '#3b2a20' : '#33261e'), gloss: 0.14 }, fur: { rgb: hexc('#6f655a'), gloss: 0.03 },
    coat: { rgb: hexc(coat[0]), gloss: 0.20 }, points: { rgb: hexc(coat[1]), gloss: 0.12 }, mane: { rgb: hexc(t.horse && 'mane' in t.horse && t.horse.mane ? t.horse.mane : coat[1]), gloss: 0.16 },
    tunic: cl('t', tunic, 43), skirt: { hem: ba ? 0.055 : 0.070, of: 'tunic', gloss: 0.03 }, trim: cl('x', ba ? turq : sun, 46), trimAlt: cl('xa', ba ? '#d2cec0' : white, 46),
    lino: { ...cl('l', black, 53), gloss: 0.07 }, hat: cl('h', id === 'ta_levy' ? '#c3a566' : id === 'ta_dust' ? '#3a3437' : turq, 54),
    cloak: id === 'al_axe' ? { at: (u, v) => (v > 0.93 || u < 0.07 || u > 1.33 ? SUN : LINEN), gloss: 0.03 } : cl('k', ba ? (id === 'ta_manes' ? turq : black) : white, 47), cloth: cl('s', ba ? (general ? turq : black) : id === 'al_noon' ? sun : white, 49),
    trousers: cl('p', ba ? '#5a5048' : '#d9cba6', 51), linen: cl('n', ba ? '#c9c6bb' : '#f4eede', 52),
    leather: { tex: () => memo('le', () => leatherTex(S, hexc('#6a4528'), 33).albedo), tile: 0.2, gloss: 0.14 }, leatherDark: { tex: () => memo('ld', () => leatherTex(S, hexc('#3a281a'), 35).albedo), tile: 0.2, gloss: 0.12 },
    shaft: { tex: () => memo('wo', () => woodTex(S, hexc('#94704a'), 39).albedo), tile: 0.3, gloss: 0.06 }, bone: { rgb: hexc('#d8cdb0'), gloss: 0.1 }, fletch: { rgb: ba ? TURQ : SUN, gloss: 0 },
    bronze: metal('br', '#c48f42', '#5e3f1c', 0.9, 25), gold: metal('go', '#eeb038', '#96661c', 0.9, 27), silver: metal('si', '#d3d5d8', '#80848c', 0.95, 28),
    iron: metal('ir', '#8d9097', '#4a4640', 0.7, 21), steel: metal('st', '#c3c7cf', '#7c8088', 1, 23), mail: metal('ma', '#7d8087', '#3c3d44', 0.42, 31), bard: metal('bd', '#e2e3e4', '#a3a6ab', 0.62, 24),
    // Whistling Bows: black from cap to saddle cloth, horn and sinew in the bow, a black tail on the cap
    ...(id === 'ta_whistle' && { tunic: cl('t', '#24242b', 43), trousers: cl('p', '#33323a', 51), fur: { rgb: hexc('#57493d'), gloss: 0.04 }, tail: { rgb: hexc('#1b181a'), gloss: 0.22 }, horn: { rgb: hexc('#7a4a26'), gloss: 0.45 }, sinew: { rgb: hexc('#e0d3b2'), gloss: 0.10 }, grip: { rgb: hexc('#27aaa0'), gloss: 0.05 }, leather: { rgb: hexc('#1e1c20'), gloss: 0.16 } }),
    // Sealed Men: the brightest iron on the field, and no skin: what shows of the hands is a gauntlet
    ...(id === 'al_sealed' && { skin: metal('gau', '#aeb4c0', '#6c727e', 0.9, 33), plate: metal('pl', '#dfe7f3', '#97a3b7', 1, 34), strap: metal('sp', '#8a909c', '#4e535d', 0.8, 35), rivet: metal('rv', '#c9ced8', '#7c828e', 1, 36), hole: { rgb: hexc('#08090b'), gloss: 0 } }),
    crest: { rgb: hexc(ba ? (general ? '#f0ece2' : '#1c1a1e') : sun), gloss: 0.1 },
    shieldWard: { at: ward, gloss: 0.16 }, shieldMid: { at: midShield, gloss: 0.12 }, shieldHide: { at: hideShield, gloss: 0.05 }, shieldSun: { at: sunShield, gloss: 0.12 }, shieldPalm: { at: palmShield, gloss: 0.06 }, shieldBuckler: { at: buckler, gloss: 0.12 },
    shieldRound: { at: ba ? smallBasin : smallSouth, gloss: 0.14 }, shieldBack: { rgb: hexc(id === 'ta_levy' ? '#6b5540' : ba ? '#2c2c34' : '#e6dcc0'), gloss: 0.04 },
  };
}

function slots(id: FigureId): Record<string, Slot> {
  if (troop(id).faction === 'basin' || troop(id).faction === 'southland') return eastSlots(id);
  const t = troop(id), rr = t.faction === 'valley', coat = COATS[t.horse?.coat ?? 'bay'];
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
    // Long Bolts: bog oak, bronze, pale cord, red vanes
    ...(id === 'rr_bolts' && { oak: { tex: () => memo('oak', () => woodTex(S, hexc('#33241a'), 43).albedo), tile: 0.3, gloss: 0.14 }, rope: { rgb: hexc('#d6c49a'), gloss: 0.05 }, vane: { rgb: hexc('#c62530'), gloss: 0.08 } }),
    // the Mourned: chalk for skin (elite.ts paints the black), limed hair, yew, whalebone, black cord
    ...(id === 'hc_mourned' && { skin: { rgb: hexc('#f0ece2'), gloss: 0.05 }, hair: { rgb: hexc('#f1ecdf'), gloss: 0.06 }, yew: { tex: () => memo('yew', () => woodTex(S, hexc('#7d3d20'), 41).albedo), tile: 0.3, gloss: 0.16 }, bone: { rgb: hexc('#efe8d4'), gloss: 0.16 }, cord: { rgb: hexc('#1b1a1c'), gloss: 0.05 }, leather: { rgb: hexc('#232024'), gloss: 0.1 }, iron: metal('bk', '#5b616b', '#2e323a', 0.7, 42), linen: cl('gl', '#ddd5c2', 52) }),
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
