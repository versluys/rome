// Where each building of a settlement stands (issue #232). Everything comes from a repeatable hash of
// the settlement's id, so nothing moves between visits. No Babylon here, so tests can run it.
import type { CampWorks } from './camp';
import type { FactionCode, SettlementSize } from '../../../shared/hexmap';
import { ROOM, type AnyPart, type Part } from './kit';
import type { CityLife } from './grown';
import { FOOT_KM } from './solid';

/** What a layout needs to know about the land, world km. */
export interface Site {
  groundY: (x: number, z: number) => number;
  /** Dry: no sea, lake or river that shows. */
  dry: (x: number, z: number) => boolean;
  /** Distance to the nearest road, km; anything beyond a few km may be Infinity. */
  road: (x: number, z: number) => number;
  /** Ground already taken, such as a harbor's sheds. */
  taken?: (x: number, z: number) => boolean;
  /** Ground that must stay outside a wall: a mine. */
  outside?: (x: number, z: number) => boolean;
}
export interface Place { id: string; x: number; z: number; size: SettlementSize; style: FactionCode; /** A village: drawn only, and always smaller than a town. */ village?: true; /** Its hex. In a campaign it shows only once the player has seen that hex (#287). */ hex?: string; /** Founded in this campaign (works.ts). */ founded?: true; /** The middle of its hex: an army that stands there stands beside it, however far off it is drawn. */ post?: readonly [number, number]; /** Not built yet: the turns until it stands, or that it has been burnt down. */ works?: { readonly turns: number; readonly burnt?: true }; /** Its founder's color, for the flag over the building site. */ color?: string; /** The size it began the campaign with, when it has grown since (grown.ts). */ born?: SettlementSize; /** What goes on in it, and what has been built there in this campaign, as far as he can see (grown.ts). */ city?: CityLife; /** A shipyard's slip at the harbor of this id, not a settlement (harbor.ts). */ slip?: string; /** An army's camp before a walled city, not a settlement (camp.ts). `face`: toward the city. */ camp?: { readonly face: readonly [number, number]; readonly works?: CampWorks } }
/** How a settlement is drawn at one range of zoom: `grow` its buildings' size, `room` its radius, `homes` the share of its homes that show. */
export interface View { grow: number; room: number; homes: number }
/** Close in, middle and far zoom. As the camera pulls out, a settlement shows fewer and larger buildings on somewhat more ground. */
export const VIEWS: readonly View[] = [{ grow: 1, room: 1, homes: 1 }, { grow: 1.55, room: 1.22, homes: 0.62 }, { grow: 2.4, room: 1.6, homes: 0.45 }];
const VILLAGE: View = { grow: 0.6, room: 0.6, homes: 1 };
/** One building. `turn`: radians, east toward north. `to` is set on wall pieces: they run from x, z to there and lean with the ground. */
export interface Item { part: AnyPart; x: number; z: number; turn: number; scale: number; tone: number; to?: [number, number]; /** Color it is dyed in: the ore, on a mine's heaps. */ tint?: readonly [number, number, number] }
export interface Field { x: number; z: number; w: number; d: number; turn: number; crop: number }
export interface Layout { items: Item[]; fields: Field[]; /** Km from the middle that the settlement fills. */ radius: number; /** The wall's line, or empty. */ wall: [number, number][]; /** Trodden ground outside the settlement's own, km: x, z, radius (grown.ts). */ yards?: [number, number, number][] }

/** Km from the middle to the edge (to the wall from size 4), by size. Index 0 is unused. */
export const RADIUS = [0, 1.8, 2.5, 3.5, 4.8, 6.6] as const;
/** Homes, by size. */
export const HOMES = [0, 5, 7, 12, 19, 38] as const;
/** How far trees keep off, km. */
export const clearKm = (p: Place): number => (RADIUS[p.size] + (p.size < 4 ? 1.1 : 0.9)) * (p.village ? VILLAGE.room : 1);

/** Repeatable 0 to 1 stream from a text. */
export function stream(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export type Box = { x: number; z: number; c: number; s: number; w: number; d: number };
export const box = (part: AnyPart, x: number, z: number, turn: number, scale: number, pad = 0): Box => ({ x, z, c: Math.cos(turn), s: Math.sin(turn), w: ROOM[part][0] * scale + pad, d: ROOM[part][1] * scale + pad });
/** The four corners of an item's floor. */
export function corners(b: Box): [number, number][] { return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => [b.x + i * b.w * b.c - j * b.d * b.s, b.z + i * b.w * b.s + j * b.d * b.c]); }
export const floorOf = (i: Item): [number, number][] => corners(box(i.part, i.x, i.z, i.turn, i.scale));
/** Whether two turned rectangles overlap (separating axes). */
export function overlap(a: Box, b: Box): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ux, uz] of [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]] as const) {
    const reach = (q: Box) => q.w * Math.abs(q.c * ux + q.s * uz) + q.d * Math.abs(-q.s * ux + q.c * uz);
    if (Math.abs(dx * ux + dz * uz) >= reach(a) + reach(b)) return false;
  }
  return true;
}
/** Whether two items stand in each other's way. */
export const clash = (a: Item, b: Item): boolean => overlap(box(a.part, a.x, a.z, a.turn, a.scale), box(b.part, b.x, b.z, b.turn, b.scale));

/** How far the wall stands from the middle at an angle, as a share of the radius: each culture draws its town in its own way. */
function outline(style: FactionCode, a: number, k: number): number {
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  if (style === 'valley') return Math.min(1.14, 0.95 / Math.max(c, s)); // a squared camp with cut corners
  if (style === 'southland') return 1; // a round city
  if (style === 'cascadia') return 0.96 + 0.09 * Math.sin(2 * a + 6.28 * k) + 0.04 * Math.sin(3 * a + 11 * k); // a loose oval
  return 0.97 + 0.07 * Math.sin(3 * a + 6.28 * k) + 0.06 * Math.sin(5 * a + 9 * k); // Greek: the line follows the ground
}

/** Km of ground that a ridge to the south hides from the camera, which looks north and, in the upper half of a close view, down at about 20 degrees; 0 when all is in sight. */
export function hidden(site: Site, x: number, z: number): number {
  const y = site.groundY(x, z);
  let over = 0;
  for (let d = 1; d <= 30; d++) over = Math.max(over, site.groundY(x, z - d) - y - d * Math.tan((20 * Math.PI) / 180));
  return over;
}

/** The same over a round of ground: the average of its middle and its sides, km. */
export const veiled = (site: Site, x: number, z: number, r: number): number => ([[0, 0], [-0.8, 0], [0.8, 0], [0, -0.8], [0, 0.5], [-0.55, -0.55], [0.55, -0.55]] as const).reduce((a, [u, v]) => a + Math.min(2, hidden(site, x + u * r, z + v * r)), 0) / 7;
/**
 * The place itself, or a better one a few km away when water or steep ground fills much of its room
 * (Clearwater's point lies where two rivers meet in a canyon). It stays in its own hex (`inHex`), because
 * the hex card is what tells the player about it. A town behind a ridge comes out to where it can be seen,
 * as Wrightwood does from under Mount San Antonio; a capital stays where the roads meet.
 */
export function settle(p: Place, site: Site, inHex: (x: number, z: number) => boolean = () => true): Place {
  const R = RADIUS[p.size] * (p.village ? VILLAGE.room : 1), n = 4, far = R * 1.3;
  const good = (cx: number, cz: number): number => {
    let ok = 0, all = 0;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      if (i * i + j * j > n * n) continue;
      const x = cx + (i / n) * R, z = cz + (j / n) * R;
      all++;
      if (site.dry(x, z) && Math.abs(site.groundY(x + 0.5, z) - site.groundY(x - 0.5, z)) + Math.abs(site.groundY(x, z + 0.5) - site.groundY(x, z - 0.5)) < 0.55) ok++;
    }
    return ok / all;
  };
  const town = p.id.startsWith('town:'), shade = (x: number, z: number) => (town ? Math.max(0, veiled(site, x, z, R) - 0.05) : 0), behind = shade(p.x, p.z) > 0.2;
  let best = good(p.x, p.z) - (behind ? 0.3 + 3 * shade(p.x, p.z) : 0), at: [number, number] = [p.x, p.z];
  if (best >= 0.8) return p;
  if (behind) {
    // The whole hex, because a high ridge hides much of it.
    for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) {
      const x = p.x + i * 0.75, z = p.z + j * 0.75;
      if (!inHex(x, z)) continue;
      const h = shade(x, z), g = good(x, z) - 0.03 * Math.hypot(i, j) * 0.75 - (h > 0 ? 0.3 + 3 * h : 0) - 0.25 * (Math.abs(site.groundY(x + 0.8, z) - site.groundY(x - 0.8, z)) + Math.abs(site.groundY(x, z + 0.8) - site.groundY(x, z - 0.8))) - (inHex(x + R, z) && inHex(x - R, z) && inHex(x, z - R) ? 0 : 0.1);
      if (g > best) { best = g; at = [x, z]; }
    }
    return { ...p, x: at[0], z: at[1] };
  }
  for (let r = 0.25; r <= 1; r += 0.25) for (let k = 0; k < 16; k++) { const x = p.x + far * r * Math.cos((k * Math.PI) / 8), z = p.z + far * r * Math.sin((k * Math.PI) / 8), g = inHex(x, z) ? good(x, z) - 0.1 * r : -1; if (g > best) { best = g; at = [x, z]; } }
  return { ...p, x: at[0], z: at[1] };
}

/**
 * Work out a settlement for one view. Larger buildings are laid out on the same land in a shrunken
 * measure, so whatever the view, nothing stands in water or on a slope it cannot take.
 * `old`: what stood here when it was smaller. What finds room in the larger one stays where it is.
 */
export function layout(p: Place, site: Site, view: View = VIEWS[0]!, old?: readonly Item[]): Layout {
  const v = p.village ? VILLAGE : view, wanted = Math.max(2, Math.round(HOMES[p.size] * v.homes)), homes = (l: Layout) => l.items.filter(i => i.part === 'hut' || i.part === 'house' || i.part === 'house2').length;
  // On a narrow shore or in a canyon, smaller buildings if the full size leaves too few homes standing.
  let best = fit(p, site, v, wanted, old);
  for (const k of [0.8, 0.64]) {
    if (homes(best) >= wanted * 0.6) break;
    const l = fit(p, site, { ...v, grow: v.grow * k }, wanted, old);
    if (homes(l) > homes(best)) best = l;
  }
  return best;
}

function fit(p: Place, site: Site, v: View, wanted: number, old?: readonly Item[]): Layout {
  const g = v.grow, X = (x: number) => p.x + x * g, Z = (z: number) => p.z + z * g, taken = site.taken;
  const l = plan({ ...p, x: 0, z: 0 }, {
    groundY: (x, z) => site.groundY(X(x), Z(z)) / g, dry: (x, z) => site.dry(X(x), Z(z)), road: (x, z) => site.road(X(x), Z(z)) / g + Math.max(0, g - 1) * 0.3, ...(taken && { taken: (x: number, z: number) => taken(X(x), Z(z)) }), ...(site.outside && { outside: (x: number, z: number) => site.outside!(X(x), Z(z)) }),
  }, (RADIUS[p.size] * v.room) / g, wanted, old?.filter(i => !i.to).map(i => ({ ...i, x: (i.x - p.x) / g, z: (i.z - p.z) / g, scale: i.scale / g })));
  return {
    items: l.items.map(i => ({ ...i, x: X(i.x), z: Z(i.z), scale: i.scale * g, ...(i.to && { to: [X(i.to[0]), Z(i.to[1])] as [number, number] }) })),
    fields: l.fields.map(f => ({ ...f, x: X(f.x), z: Z(f.z), w: f.w * g, d: f.d * g })), radius: l.radius * g, wall: l.wall.map(([x, z]) => [X(x), Z(z)]),
  };
}

function plan(p: Place, site: Site, R: number, wanted: number, old: readonly Item[] = []): Layout {
  const rnd = stream(p.id), { style, size } = p, k0 = R / RADIUS[size], lean = (rnd() - 0.5) * 0.3, kind = rnd(), items: Item[] = [], taken: Box[] = [], fields: Field[] = [];
  const walled = size >= 4, houseScale = size === 1 ? 1.05 : size >= 4 ? 0.88 : 1;

  // The wall first, so that homes stay inside it.
  const wall: [number, number][] = [], steps = 72, reach: number[] = [];
  if (walled) for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps + (style === 'valley' ? lean : 0);
    let r = R * outline(style, (2 * Math.PI * i) / steps, kind);
    if (site.outside) for (let q = R * 0.35; q < r + 0.5; q += 0.25) if (site.outside(p.x + q * Math.cos(a), p.z + q * Math.sin(a))) { r = Math.max(R * 0.35, q - 0.5); break; }
    const taken = (q: number) => site.taken?.(p.x + q * Math.cos(a), p.z + q * Math.sin(a));
    /** A city that has grown toward its harbor (#352): neither the wall nor a tower on it stands in a shed. */
    const close = (q: number): boolean => old.length > 0 && !!site.taken && [0, 1, 2, 3, 4, 5, 6, 7].some(n => site.taken!(p.x + q * Math.cos(a) + 0.5 * k0 * Math.cos(n * 0.785), p.z + q * Math.sin(a) + 0.5 * k0 * Math.sin(n * 0.785)));
    while (r > R * 0.35 && (close(r) || taken(r) || taken(r - 0.3) || taken(r + 0.3) || !(site.dry(p.x + r * Math.cos(a), p.z + r * Math.sin(a)) && site.dry(p.x + (r + 0.3) * Math.cos(a), p.z + (r + 0.3) * Math.sin(a))))) r -= 0.2;
    reach.push(r);
    wall.push([p.x + r * Math.cos(a), p.z + r * Math.sin(a)]);
  }
  const inside = (x: number, z: number, margin: number): boolean => {
    const d = Math.hypot(x - p.x, z - p.z);
    if (!walled) return d <= R * 1.7;
    const a = Math.atan2(z - p.z, x - p.x) - (style === 'valley' ? lean : 0), i = ((Math.round((a / (2 * Math.PI)) * steps) % steps) + steps) % steps;
    return d + margin <= Math.min(reach[i]!, reach[(i + 1) % steps]!, reach[(i + steps - 1) % steps]!);
  };

  const fits = (part: Part, x: number, z: number, turn: number, scale: number, lanes: boolean, gap: number): boolean => {
    const b = box(part, x, z, turn, scale), pts = [...corners(b), [x, z] as [number, number]];
    let lo = Infinity, hi = -Infinity;
    for (const [px, pz] of pts) {
      if (!site.dry(px, pz) || site.taken?.(px, pz) || !inside(px, pz, 0.35)) return false;
      const y = site.groundY(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (hi - lo > FOOT_KM * scale * 0.85) return false;
    if (lanes && site.road(x, z) < 0.55 + ROOM[part][1] * scale * 0.8) return false;
    const wide = { ...b, w: b.w + gap, d: b.d + gap };
    return !taken.some(t => overlap(wide, t));
  };
  const put = (part: Part, x: number, z: number, turn: number, scale: number) => { items.push({ part, x, z, turn, scale, tone: rnd() }); taken.push(box(part, x, z, turn, scale)); };
  /** Try a spot, then wider and wider rings round it. */
  const seek = (part: Part, dx: number, dz: number, scale: number, lanes: boolean, far: number): boolean => {
    dx *= k0; dz *= k0;
    const x0 = p.x + dx * Math.cos(lean) - dz * Math.sin(lean), z0 = p.z + dx * Math.sin(lean) + dz * Math.cos(lean);
    for (let r = 0; r <= far; r += 0.35) { const n = r ? Math.ceil((2 * Math.PI * r) / 0.5) : 1; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n + 1.57, x = x0 + r * Math.cos(a), z = z0 + r * Math.sin(a); if (fits(part, x, z, lean, scale, lanes, 0.08)) { put(part, x, z, lean, scale); return true; } } }
    return false;
  };

  /** What it had when it was smaller, where the larger one leaves it room. */
  const stays = (parts: readonly AnyPart[], most = Infinity): Item[] => { const l: Item[] = []; for (const i of old) if (l.length < most && parts.includes(i.part) && fits(i.part as Part, i.x, i.z, i.turn, i.scale, i.part === 'hut' || i.part === 'house' || i.part === 'house2', 0)) { items.push(i); taken.push(box(i.part, i.x, i.z, i.turn, i.scale)); l.push(i); } return l; };
  let kept: AnyPart[] = [];
  /** One of these, unless the one from before still stands. */
  const have = (part: Part, dx: number, dz: number, scale: number, lanes: boolean, far: number): void => { const k = kept.indexOf(part); if (k >= 0) kept.splice(k, 1); else seek(part, dx, dz, scale, lanes, far); };

  // The large buildings, tall ones to the north where they hide nothing from the camera.
  const big = size >= 4 ? 1.05 : 0.95;
  // Drawn small and simple from far off: the one building that names the place, and homes.
  if (k0 < 0.72 && size >= 3) { if (size === 5) seek('landmark', 0, 1.5, 1.05, false, 4); else { kept = stays(['hall']).map(i => i.part); have('hall', 0, 1, 0.9, false, 3); } }
  else {
    if (size === 5) seek('landmark', 0, 1.9, 1.25, false, 4);
    if (old.length) kept = stays(['hall', 'market']).map(i => i.part);
    if (size === 5) { have('market', 0, -0.9, 1.05, false, 3); seek('second', style === 'southland' ? -3.4 : 3.5, style === 'basin' ? 2.2 : -0.6, 1.1, true, 4); have('hall', -2.7, 0.9, big, true, 4); have('hall', 2.6, -2.8, big, true, 4); }
    else if (size === 4) { have('hall', 0, 1.5, 1.1, true, 3); have('market', 0, -0.6, 1, false, 3); }
    else if (size === 3) { have('market', 0, -0.3, 0.95, false, 3); have('hall', 0.2, 1.6, big, true, 3); }
    else if (size === 2 && !p.village) have('hall', 0, 0.55, 0.9, true, 3);
  }

  // Homes: each culture's own street pattern, filled from the middle out.
  const spots: { x: number; z: number; turn: number; d: number }[] = [], far = R * 1.6, add = (u: number, v: number, turn: number) => { const x = p.x + u * Math.cos(lean) - v * Math.sin(lean), z = p.z + u * Math.sin(lean) + v * Math.cos(lean); spots.push({ x, z, turn: lean + turn, d: Math.hypot(u, v * 1.1) }); };
  if (style === 'cascadia') {
    for (let r = 1.25; r <= far; r += 1.12) { const n = Math.max(3, Math.floor((2 * Math.PI * r) / 1.55)), o = rnd() * 6.28; for (let i = 0; i < n; i++) { const a = o + (2 * Math.PI * (i + 0.5 * rnd())) / n, q = r + (rnd() - 0.5) * 0.35; add(q * Math.cos(a), q * Math.sin(a), Math.atan(Math.tan(a - Math.PI / 2)) * 0.55); } }
  } else {
    const [sx, sz, j] = style === 'valley' ? [1.42, 1.2, 0.05] : style === 'basin' ? [1.5, 1.28, 0.1] : [1.3, 1.12, 0.3], n = Math.ceil(far / Math.min(sx, sz));
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) {
      const off = style === 'valley' ? 0.5 : (b & 1) * 0.5 + 0.25;
      add((a + off + (rnd() - 0.5) * j * 2) * sx, (b + 0.5 + (rnd() - 0.5) * j * 2) * sz, (rnd() - 0.5) * j * 1.2);
    }
  }
  for (const s of spots) s.d += (rnd() - 0.5) * (walled ? 0.5 : 1.1);
  spots.sort((a, b) => a.d - b.d);
  // Then smaller homes in the leftover gaps, on a fine net, so a walled city fills up and a town in a tight valley finds room.
  const gaps: typeof spots = [], pattern = [...spots]; spots.length = 0;
  for (let v = -far; v <= far; v += 0.45) for (let u = -far; u <= far; u += 0.45) add(u + 0.3 * rnd(), v + 0.3 * rnd(), (rnd() - 0.5) * (style === 'cascadia' ? 0.9 : 0.2));
  gaps.push(...spots.sort((a, b) => a.d - b.d));
  let homes = old.length ? stays(['hut', 'house', 'house2'], wanted).length : 0;
  for (const [gap, list] of [[0.1, pattern], [0.05, pattern], [0.1, gaps]] as const) for (const s of list) {
    if (homes >= wanted) break;
    const part: Part = list === gaps && homes % 4 ? 'hut' : size === 1 || p.village ? (!p.village && homes % 2 === 0 ? 'house' : 'hut') : size === 2 && homes % 3 === 2 ? 'hut' : homes % 5 === 1 || homes % 5 === 3 ? 'house2' : 'house', scale = (list === gaps ? 0.86 : houseScale) * (0.92 + 0.16 * rnd());
    if (!fits(part, s.x, s.z, s.turn, scale, true, gap)) continue;
    put(part, s.x, s.z, s.turn, scale); homes++;
  }

  // Trees and stacked timber in the gaps.
  const plants = Math.round([0, 1, 3, 6, 9, 16][size]! * k0);
  for (let i = 0, k = old.length ? stays(['plant'], plants).length : 0; i < 90 && k < plants; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * R * 0.95, x = p.x + r * Math.cos(a), z = p.z + r * Math.sin(a), sc = 0.8 + 0.4 * rnd(); if (fits('plant', x, z, a, sc, true, 0)) { put('plant', x, z, a, sc); k++; } }

  if (walled) raiseWall(p, style, site, wall, items, rnd);
  else {
    // Ploughed strips outside the houses, more for a larger place.
    const n = [0, 3, 3, 4][size]! - (p.village ? 1 : 0);
    for (let i = 0, k = 0; i < 24 && k < n; i++) {
      const a = rnd() * 6.28, r = R + 0.55 + 0.4 * rnd(), f: Field = { x: p.x + r * Math.cos(a), z: p.z + r * Math.sin(a), w: 0.62 + 0.25 * rnd(), d: 0.42 + 0.15 * rnd(), turn: lean + (rnd() - 0.5) * 0.4, crop: Math.floor(rnd() * 3) };
      const b: Box = { x: f.x, z: f.z, c: Math.cos(f.turn), s: Math.sin(f.turn), w: f.w, d: f.d }, ys = corners(b).map(([x, z]) => site.groundY(x, z));
      if (corners(b).some(([x, z]) => !site.dry(x, z) || site.road(x, z) < 1.1 || site.taken?.(x, z)) || Math.max(...ys) - Math.min(...ys) > 0.35 || taken.some(t => overlap(b, t))) continue;
      fields.push(f); taken.push(b); k++;
    }
  }
  const radius = Math.max(R, ...items.map(i => Math.hypot(i.x - p.x, i.z - p.z) + 0.4));
  return { items, fields, radius, wall };
}

/** Gates where roads come in, towers at even steps between them, wall pieces that lean with the ground. Nothing stands in water. */
export function raiseWall(p: Place, style: FactionCode, site: Site, line: readonly [number, number][], items: Item[], rnd: () => number): void {
  const n = line.length, dry = line.map(([x, z]) => site.dry(x, z)), gates: number[] = [];
  const near = line.map(([x, z]) => site.road(x, z)), order = near.map((d, i) => ({ d, i })).sort((a, b) => a.d - b.d);
  const apart = (i: number, j: number) => Math.min((i - j + n) % n, (j - i + n) % n);
  for (const { d, i } of order) if (d < 0.5 && dry[i] && gates.length < 5 && gates.every(g => apart(g, i) > 7)) gates.push(i);
  const south = Math.round(n * 0.75); // always a gate toward the camera, so a city never shows only a blank wall
  if (dry[south] && gates.every(g => apart(g, south) > 9)) gates.push(south);
  gates.sort((a, b) => a - b);
  const posts: { i: number; gate: boolean }[] = [];
  if (!gates.length) gates.push(south);
  gates.forEach((g, k) => {
    const span = ((gates[(k + 1) % gates.length]! - g + n) % n) || n, km = (span / n) * 2 * Math.PI * Math.hypot(line[g]![0] - p.x, line[g]![1] - p.z), m = Math.max(1, Math.round(km / 2.5));
    posts.push({ i: g, gate: dry[g]! });
    for (let q = 1; q < m; q++) posts.push({ i: Math.round(g + (span * q) / m) % n, gate: false });
  });
  posts.forEach((a, k) => {
    const b = posts[(k + 1) % posts.length]!, [ax, az] = line[a.i]!, [bx, bz] = line[b.i]!, around = Math.atan2(az - p.z, ax - p.x) + Math.PI / 2;
    if (dry[a.i]) items.push({ part: a.gate ? 'gate' : 'tower', x: ax, z: az, turn: style === 'valley' && !a.gate ? around - (around % (Math.PI / 2)) : around, scale: a.gate ? 1.1 : 1.05, tone: rnd() });
    const len = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(len)), ga = a.gate ? 0.6 / len : 0, gb = b.gate ? 0.6 / len : 0;
    if (len < 0.4) return;
    for (let q = 0; q < m; q++) {
      const f0 = ga + ((1 - ga - gb) * q) / m, f1 = ga + ((1 - ga - gb) * (q + 1)) / m, x0 = ax + (bx - ax) * f0, z0 = az + (bz - az) * f0, x1 = ax + (bx - ax) * f1, z1 = az + (bz - az) * f1;
      if (!site.dry(x0, z0) || !site.dry(x1, z1) || !site.dry((x0 + x1) / 2, (z0 + z1) / 2)) continue;
      items.push({ part: 'wall', x: x0, z: z0, to: [x1, z1], turn: Math.atan2(z1 - z0, x1 - x0), scale: 1, tone: 0.5 });
    }
  });
}

/** An item's place as 16 numbers (rows: x axis, y axis, z axis, position). Its floor sits at the highest ground under it, and its footing covers the drop. */
export function matrix(i: Item, groundY: Site['groundY'], out: Float32Array, at: number): void {
  if (i.to) {
    const dx = i.to[0] - i.x, dz = i.to[1] - i.z, len = Math.hypot(dx, dz) || 1, y0 = groundY(i.x, i.z), y1 = groundY(...i.to), mid = groundY(i.x + dx / 2, i.z + dz / 2), up = Math.max(0, mid - (y0 + y1) / 2);
    out.set([dx, y1 - y0, dz, 0, 0, i.scale, 0, 0, (-dz / len) * i.scale, 0, (dx / len) * i.scale, 0, i.x + dx / 2, (y0 + y1) / 2 + (i.part === 'jetty' ? 0 : up / 2), i.z + dz / 2, 1], at);
    return;
  }
  const c = Math.cos(i.turn) * i.scale, s = Math.sin(i.turn) * i.scale;
  out.set([c, 0, s, 0, 0, i.scale, 0, 0, -s, 0, c, 0, i.x, floorY(i, groundY), i.z, 1], at);
}
export const floorY = (i: Item, groundY: Site['groundY']): number => Math.max(groundY(i.x, i.z), ...floorOf(i).map(([x, z]) => groundY(x, z)));
