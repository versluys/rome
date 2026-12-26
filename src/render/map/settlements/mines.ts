// Mines on the ground (issue #238): what one is built of, and where each piece stands. Every ore has
// its own color of spoil and its own works, so the five can be told apart without a label. Original
// designs, map symbols far larger than life. No Babylon here, so tests and scripts can run it.
import type { FactionCode, Ore, OreSite, RegionsFile, SettlementsFile } from '../../../shared/hexmap';
import { ORE_COLOR } from '../surveys';
import { capitalNear, holderOf } from '../holdings';
import { ROOM, type AnyPart, type MinePart } from './kit';
import { clash, floorOf, RADIUS, stream, veiled, VIEWS, type Item, type Place, type Site, type View } from './layout';
import { FOOT_KM, rgb, Solid, type P3, type Rgb, type Shape } from './solid';

const ROCK = rgb('#8d8475'), ROCK_LIT = rgb('#a89d8a'), ROCK_DARK = rgb('#6d6558'), TIMBER = rgb('#8a6137'), BEAM = rgb('#a87c48'), DARK = rgb('#211a14'), STONE = rgb('#b3a994'), WATER = rgb('#5f9db8');
const CLAY = rgb('#9a5f3d'), CLAY_LIT = rgb('#b97a50'), SOOT = rgb('#2b2320'), IRON = rgb('#3d424f'), IRON_LIT = rgb('#626a7d');
/** Parts painted white here and dyed in the ore's color when they are placed. */
const DYED = rgb('#ffffff'), DYED_DARK = rgb('#c9c9c9');

/** A squared timber from one point to another. */
export function beam(s: Solid, a: P3, b: P3, w: number, c: Rgb): void {
  const m: P3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  for (const k of [-w, w]) {
    s.face([[a[0] - w, a[1], a[2] + k], [a[0] + w, a[1], a[2] + k], [b[0] + w, b[1], b[2] + k], [b[0] - w, b[1], b[2] + k]], c, m);
    s.face([[a[0] + k, a[1], a[2] - w], [a[0] + k, a[1], a[2] + w], [b[0] + k, b[1], b[2] + w], [b[0] + k, b[1], b[2] - w]], c, m);
  }
}
/** How far the tunnel's spur reaches below its floor, km. */
const SPUR_KM = 1.9;
const STEPS = 3, SEG = 9;
/** A point on the open pit's half rings, which open to the south. */
const ring = (i: number, r: number, y: number): P3 => { const a = -0.4 + ((Math.PI + 0.8) * i) / SEG; return [r * Math.cos(a) * 1.08, y, r * Math.sin(a) * 0.95 - 0.12]; };
const radius = (k: number) => 0.42 + k * 0.2, height = (k: number) => 0.05 + k * 0.25;

export const MINE_KIT: Record<MinePart, () => Shape> = {
  // An open pit cut back into the hill in steps: the ledges and the bank behind.
  cut: () => {
    const s = new Solid();
    for (let i = 0; i < SEG; i++) {
      for (let k = 1; k <= STEPS; k++) s.face([ring(i, radius(k - 1), height(k)), ring(i + 1, radius(k - 1), height(k)), ring(i + 1, radius(k), height(k)), ring(i, radius(k), height(k))], k % 2 ? ROCK_LIT : ROCK, [0, -9, 0]);
      const top = radius(STEPS), y = height(STEPS);
      s.face([ring(i, top, y), ring(i + 1, top, y), ring(i + 1, top + 0.28, -FOOT_KM), ring(i, top + 0.28, -FOOT_KM)], i % 2 ? ROCK : ROCK_DARK, [0, 0, 0]);
    }
    for (const i of [0, SEG]) s.face([ring(i, 0.42, -FOOT_KM), ring(i, radius(STEPS) + 0.28, -FOOT_KM), ring(i, radius(STEPS), height(STEPS)), ring(i, 0.42, 0.05)], ROCK_DARK, [0, 0, 3]);
    return s.face([[-0.7, 0.03, -0.3], [0.7, 0.03, -0.3], [1.0, -FOOT_KM, -1.05], [-1.0, -FOOT_KM, -1.05]], ROCK_LIT, [0, -1, 0]).out;
  },
  // The ore showing in the pit's faces and on its floor.
  seam: () => {
    const s = new Solid();
    for (let i = 0; i < SEG; i++) for (let k = 1; k <= STEPS; k++) s.face([ring(i, radius(k - 1), height(k - 1)), ring(i + 1, radius(k - 1), height(k - 1)), ring(i + 1, radius(k - 1), height(k)), ring(i, radius(k - 1), height(k))], (i + k) % 2 ? DYED : DYED_DARK, ring(i + 0.5, 9, 0));
    return s.face([...Array.from({ length: SEG + 1 }, (_, i) => ring(i, 0.42, 0.05)), [-0.7, 0.05, -0.3] as P3, [0.7, 0.05, -0.3] as P3], DYED_DARK, [0, -9, 0]).out;
  },
  // A tunnel mouth, framed in timber, in a spur of rock that runs far down a steep slope.
  adit: () => {
    const s = new Solid().drum(0, 0.14, 1.3, 0.8, -SPUR_KM, 0.02, 8, ROCK_DARK, ROCK).drum(0.02, 0.16, 0.76, 0.6, 0, 0.5, 8, ROCK, null).drum(0.05, 0.18, 0.6, 0.24, 0.5, 1.02, 8, ROCK_LIT, ROCK_LIT);
    s.box(-0.36, -0.26, 0, 0.56, -0.86, -0.4, TIMBER).box(0.26, 0.36, 0, 0.56, -0.86, -0.4, TIMBER).box(-0.44, 0.44, 0.52, 0.66, -0.9, -0.36, BEAM).door(0, -0.68, 0.52, 0, 0.52, DARK);
    return s.box(-0.13, -0.09, 0.02, 0.06, -1.1, -0.7, TIMBER).box(0.09, 0.13, 0.02, 0.06, -1.1, -0.7, TIMBER).out;
  },
  // The vein that crosses that rock.
  vein: () => new Solid().drum(0.02, 0.16, 0.74, 0.63, 0.12, 0.47, 8, DYED, null).drum(0.05, 0.18, 0.5, 0.4, 0.68, 0.86, 8, DYED_DARK, null).out,
  // A headframe: four leaning legs over the shaft and a great wheel on top.
  frame: () => {
    const s = new Solid().footing(-0.42, 0.42, -0.36, 0.42, STONE, 0.07).box(-0.18, 0.18, 0.07, 0.12, -0.16, 0.2, DARK);
    for (const x of [-1, 1]) for (const z of [-1, 1]) beam(s, [x * 0.34, 0.05, z * 0.3], [x * 0.13, 1.42, z * 0.12], 0.045, TIMBER);
    for (const y of [0.45, 0.9]) { const w = 0.34 - y * 0.15; beam(s, [-w, y, -w * 0.9], [w, y + 0.02, -w * 0.9], 0.035, BEAM); }
    beam(s, [0, 1.4, 0.1], [0, 0.05, 0.85], 0.05, TIMBER);
    s.box(-0.24, 0.24, 1.38, 1.46, -0.2, 0.2, BEAM);
    const w = (i: number, r: number): P3 => [r * Math.cos((Math.PI * i) / 5), 1.74 + r * Math.sin((Math.PI * i) / 5), -0.06];
    for (let i = 0; i < 10; i++) s.face([w(i, 0.3), w(i + 1, 0.3), w(i + 1, 0.22), w(i, 0.22)], DARK, [0, 1.7, 5]);
    for (let i = 0; i < 5; i += 2) beam(s, w(i, 0.25), w(i + 5, 0.25), 0.02, TIMBER);
    return s.out;
  },
  // A windlass: two forked posts, a roller and a rope over a small shaft.
  windlass: () => {
    const s = new Solid().footing(-0.42, 0.42, -0.3, 0.3, STONE, 0.08).box(-0.17, 0.17, 0.08, 0.13, -0.17, 0.17, DARK);
    for (const x of [-0.32, 0.32]) for (const z of [-0.2, 0.2]) beam(s, [x, 0.06, z], [x, 0.72, 0], 0.035, TIMBER);
    beam(s, [-0.46, 0.7, 0], [0.46, 0.72, 0], 0.06, BEAM);
    return s.box(-0.03, 0.03, 0.12, 0.7, -0.03, 0.03, STONE).box(-0.1, 0.1, 0.2, 0.36, -0.1, 0.1, TIMBER).out;
  },
  // Spoil tipped in two overlapping heaps; its foot runs on down a slope.
  heap: () => {
    const s = new Solid(), lump = (x: number, z: number, r: number, h: number, n: number) => {
      const p = (i: number, q: number, y: number): P3 => { const a = (2 * Math.PI * i) / n, k = r * q * (1 + 0.12 * Math.sin(i * 2.4)); return [x + k * Math.cos(a), y, z + k * Math.sin(a)]; };
      for (let i = 0; i < n; i++) {
        const c = i % 2 ? DYED : DYED_DARK, j = (i + 1) % n;
        s.face([p(i, 1, 0), p(j, 1, 0), p(j, 0.3, h * 0.82), p(i, 0.3, h * 0.82)], c, [x, -0.4, z]).face([p(i, 0.3, h * 0.82), p(j, 0.3, h * 0.82), [x, h, z]], DYED, [x, -0.4, z]);
        s.face([p(i, 1, 0), p(j, 1, 0), p(j, 1.55, -FOOT_KM), p(i, 1.55, -FOOT_KM)], c, [x, -0.6, z]);
      }
    };
    lump(-0.12, 0.04, 0.46, 0.56, 8); lump(0.26, -0.1, 0.32, 0.34, 7);
    return s.out;
  },
  // Gold: a long trough on trestles that washes the gravel.
  sluice: () => {
    const s = new Solid();
    for (const x of [-0.75, -0.25, 0.25, 0.75]) for (const z of [-0.1, 0.1]) beam(s, [x, -FOOT_KM, z * 1.6], [x, 0.4 - x * 0.18, z], 0.03, TIMBER);
    for (const k of [-0.14, 0.14]) s.face([[-0.85, 0.55, k], [0.85, 0.25, k], [0.85, 0.4, k], [-0.85, 0.7, k]], BEAM, [0, 0.4, 0]);
    return s.face([[-0.85, 0.58, -0.14], [0.85, 0.28, -0.14], [0.85, 0.28, 0.14], [-0.85, 0.58, 0.14]], WATER, [0, -1, 0]).out;
  },
  // Copper: a stone smelting stack, alight at the foot.
  kiln: () => new Solid().footing(-0.4, 0.4, -0.4, 0.4, STONE, 0.08).drum(0, 0, 0.36, 0.2, 0.08, 1.05, 8, STONE, DARK).drum(0, 0, 0.24, 0.24, 0.94, 1.05, 8, ROCK, null).door(0, -0.36, 0.26, 0.08, 0.32, DARK, true).door(0, -0.375, 0.16, 0.08, 0.2, rgb('#ff9a33'), true).out,
  // Iron: two squat clay furnaces, black at the mouth and alight at the foot, and the bars drawn from them, piled crosswise.
  bloom: () => {
    const s = new Solid().footing(-0.64, 0.64, -0.42, 0.42, STONE, 0.06);
    for (const [x, z, k] of [[-0.3, 0.08, 1], [0.24, 0.2, 0.72]] as const) {
      s.drum(x, z, 0.32 * k, 0.29 * k, 0.06, 0.06 + 0.28 * k, 9, CLAY, null).drum(x, z, 0.29 * k, 0.17 * k, 0.06 + 0.28 * k, 0.06 + 0.72 * k, 9, CLAY_LIT, null).drum(x, z, 0.19 * k, 0.19 * k, 0.06 + 0.68 * k, 0.06 + 0.8 * k, 9, SOOT, rgb('#ff8a2a'));
      s.door(x, z - 0.32 * k, 0.28 * k, 0.06, 0.3 * k, SOOT, true).door(x, z - 0.335 * k, 0.18 * k, 0.06, 0.2 * k, rgb('#ff9a33'), true);
    }
    for (let y = 0; y < 4; y++) for (const k of [-1, 0, 1]) {
      const o = k * 0.125, a = 0.06 + y * 0.085, b = a + 0.075;
      if (y % 2) s.box(0.36 + o - 0.05, 0.36 + o + 0.05, a, b, -0.4, -0.02, IRON, IRON_LIT); else s.box(0.14, 0.6, a, b, -0.21 + o - 0.05, -0.21 + o + 0.05, IRON, IRON_LIT);
    }
    return s.out;
  },
};

export interface MinePlace { id: string; x: number; z: number; ore: Ore; major: boolean; /** A town or a capital draws on it. */ held: boolean; style: FactionCode; hex?: string; /** The capital or town in the same hex, if any: the mine goes to its edge. */ beside?: { x: number; z: number; r: number } }
export interface MineLayout { items: Item[]; /** Ground it takes up: x, z, radius. */ takes: [number, number, number][]; /** Whether it has its works, a heap and a shed. */ whole: boolean }

/** Every ore site, in the style of the faction whose region it is in. `places`: capitals and towns where they are drawn. */
export function minesOf(ores: readonly OreSite[], regions: RegionsFile, towns: SettlementsFile['towns'], places: readonly Place[]): MinePlace[] {
  const by = new Map(regions.regions.flatMap(r => r.hexes.map(h => [h, r] as const))), at = new Map(places.map(p => [p.id, p]));
  return ores.map(o => {
    const town = holderOf('ore', o.id, towns), cap = town ? undefined : capitalNear(o.hex, regions.regions), seat = regions.regions.find(r => r.hex === o.hex), here = towns.find(t => t.hex === o.hex), p = seat ? at.get(`capital:${seat.id}`) : here && at.get(`town:${here.id}`);
    return { id: o.id, x: o.xy[0] / 1000, z: o.xy[1] / 1000, ore: o.ore, major: o.size === 'major', hex: o.hex, held: !!(town ?? cap), style: (by.get(o.hex) ?? cap)?.faction ?? 'basin', ...(p && { beside: { x: p.x, z: p.z, r: RADIUS[p.size] } }) };
  });
}

/** Size of a mine's pieces, before the zoom. */
export const mineScale = (m: Pick<MinePlace, 'major' | 'held'>): number => (m.major ? 1.2 : 0.86) * (m.held ? 1 : 0.6);
/** Km from its middle to its edge, close in. */
export const mineRadius = (m: Pick<MinePlace, 'major' | 'held'>): number => (m.major ? 2.4 : 1.8) * mineScale(m);
const dye = (o: Ore): Rgb => rgb(ORE_COLOR[o]);
/** Ores dug in open pits; the others are followed into the rock. */
const PIT: Record<Ore, boolean> = { copper: true, iron: true, tin: true, gold: false, silver: false };

export function mineLayout(m: MinePlace, site: Site, view: View = VIEWS[0]!): MineLayout {
  const rnd = stream(`mine:${m.id}`), items: Item[] = [], tint = dye(m.ore), full = mineScale(m) * view.grow;
  // Face downhill, but never away from the camera, which looks north.
  const fall = Math.atan2(site.groundY(m.x + 1, m.z) - site.groundY(m.x - 1, m.z), Math.max(0.15, site.groundY(m.x, m.z + 1) - site.groundY(m.x, m.z - 1))), turn = Math.max(-0.6, Math.min(0.6, -fall * 0.6));
  const firm = (i: Item): boolean => {
    const f = floorOf(i), mid = f.map(([x, z], k): [number, number] => { const n = f[(k + 1) % 4]!; return [(x + n[0]) / 2, (z + n[1]) / 2]; }), all = [...f, ...mid, [i.x, i.z] as [number, number]], y = all.map(([x, z]) => site.groundY(x, z));
    return all.every(([x, z]) => site.dry(x, z) && !site.taken?.(x, z) && site.road(x, z) > 0.6) && Math.max(...y) - Math.min(...y) < (i.part === 'adit' ? SPUR_KM : FOOT_KM) * i.scale * 0.95 && !items.some(o => clash(i, o));
  };
  /** Stand a piece at a spot in the mine's own measure, or in the nearest free place round it; smaller if it must be. */
  const put = (part: AnyPart, u: number, v: number, dyed = false, far = 2.6): Item | null => {
    const lean = part === 'heap' ? rnd() * 6.28 : turn + (rnd() - 0.5) * 0.2, tone = rnd();
    for (const k of [1, 0.8, 0.62, 0.46]) {
      const s = full * k, x0 = m.x + (u * Math.cos(turn) - v * Math.sin(turn)) * full, z0 = m.z + (u * Math.sin(turn) + v * Math.cos(turn)) * full;
      for (let r = 0; r <= far; r += 0.35) for (let q = 0, n = r ? Math.ceil(r * 12) : 1; q < n; q++) {
        const a = (2 * Math.PI * q) / n - 1.57, i: Item = { part, x: x0 + r * full * Math.cos(a), z: z0 + r * full * Math.sin(a), turn: lean, scale: s, tone, ...(dyed && { tint }) };
        if (firm(i)) { items.push(i); return i; }
      }
    }
    return null;
  };
  // Where a mountain is too steep for a pit, a tunnel goes in whatever the ore.
  const works = (PIT[m.ore] && put('cut', 0, 0.7)) || put('adit', 0, 0.7);
  if (works) items.push({ ...works, part: works.part === 'cut' ? 'seam' : 'vein', tint });
  // First of all and before the pit, because nothing else but its color tells iron from copper.
  if (m.ore === 'iron') put('bloom', 0.05, -1.15);
  const heaps = [put('heap', -1.0, -0.75, true), put('heap', 0.95, -0.85, true)];
  const lift = put(m.major ? 'frame' : 'windlass', 1.5, 0.45);
  const sheds = [put('shed', -1.75, 0.4)];
  if (m.ore === 'gold') put('sluice', 0, -1.35);
  if (m.ore === 'copper') put('kiln', 1.75, -0.35);
  if (m.ore === 'tin') put('windlass', -1.4, -0.2);
  if (m.major) { heaps.push(put('heap', m.ore === 'iron' ? 1.75 : 0.05, m.ore === 'iron' ? -0.3 : -1.5, true), put('heap', -1.95, -0.7, true)); sheds.push(put('shed', 1.95, -1.0)); }
  return { items, takes: items.map(i => [i.x, i.z, Math.max(...ROOM[i.part]) * i.scale * 1.08]), whole: !!works && !!lift && heaps.filter(Boolean).length > 1 && !!sheds[0] };
}

/**
 * Where a mine is drawn: firm dry ground near its point and in its own hex (`inHex`), because the hex
 * card is what names it; beside its town when they share the hex, and not in front of it, else on a slope that faces the camera.
 */
export function findMine(m: MinePlace, site: Site, inHex: (x: number, z: number) => boolean): MinePlace {
  const r = mineRadius(m), all: { score: number; x: number; z: number }[] = [], b = m.beside;
  const spots: [number, number][] = [[0, 0], ...[0.55, 1].flatMap(q => Array.from({ length: 6 }, (_, i): [number, number] => [q * r * Math.cos((i * Math.PI) / 3), q * r * Math.sin((i * Math.PI) / 3)]))];
  for (let j = -15; j <= 15; j++) for (let i = -15; i <= 15; i++) {
    const x = m.x + i * 0.9, z = m.z + j * 0.9, off = Math.hypot(i, j) * 0.9;
    if (!inHex(x, z)) continue;
    let good = 0, lo = Infinity, hi = -Infinity;
    for (const [u, v] of spots) {
      if (site.dry(x + u, z + v) && !site.taken?.(x + u, z + v) && site.road(x + u, z + v) > 0.7) good++;
      if (!inHex(x + u, z + v)) good -= 0.45;
      const y = site.groundY(x + u, z + v); lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    const shade = veiled(site, x, z, r);
    const d = b ? Math.hypot(x - b.x, z - b.z) - b.r - r : 0;
    all.push({ x, z, score: good * 0.8 - (shade > 0.05 ? 0.6 + 4 * shade : 0) - 1.1 * Math.max(0, (hi - lo) / r - 0.35) + Math.min(0.5, (site.groundY(x, z + r) - site.groundY(x, z - r)) * 0.4) - (b ? 0.45 * Math.abs(d - 0.4) + 0.05 * off + 1.1 * Math.max(0, (b.z - z) / Math.hypot(x - b.x, z - b.z) - 0.35) : 0.22 * off) });
  }
  all.sort((p, q) => q.score - p.score);
  const at = (p: { x: number; z: number }) => ({ ...m, x: p.x, z: p.z });
  let best: { m: MinePlace; n: number } | null = null;
  // On a steep mountain few places will do, so look down the list in longer strides.
  for (const p of all.filter((_, i) => i < 12 || (i < 120 && i % 6 === 0))) {
    const c = at(p), ls = VIEWS.map(v => mineLayout(c, site, v)), n = Math.min(...ls.map(l => l.items.length + (l.whole ? 20 : 0)));
    if (!best || n > best.n) best = { m: c, n };
    if (ls.every(l => l.whole)) break;
  }
  return best?.m ?? m;
}
