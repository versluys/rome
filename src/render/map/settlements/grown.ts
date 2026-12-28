// How a capital or town looks once it has grown or built in a campaign (#352): the old quarters stay where they were and the new
// ones come round them, what it is building shows as works on the very spots where it will stand, and what it has built stands
// among its houses or just outside. A place where nothing of that has happened is drawn as ever (layout.ts).
// Everything comes from the place's own id, so nothing moves between visits, and a loaded campaign looks as it did.
// No Babylon here, so tests and scripts can run it.
import type { Building } from '../../../shared/campaign';
import type { FactionCode, SettlementSize } from '../../../shared/hexmap';
import { B, C, ROOM, S, V, type AnyPart, type CraftPart, type WorkPart } from './kit';
import { box, clash, floorOf, layout, overlap, RADIUS, stream, veiled, VIEWS, type Item, type Layout, type Place, type Site, type View } from './layout';
import { FOOT_KM, rgb, type Rgb } from './solid';
import { onLine, ringRising, stoneRing, within } from './stone';

/** The buildings the map can draw. */
export type Craft = Building | 'foundry' | 'forge';
/** What the player sees of a place besides its size. Of a city he cannot see into there is nothing of it but its stone wall. */
export interface CityLife {
  /** It has a wall of stone, which anybody can see. */ readonly walled?: true;
  /** What stands, by level. */ readonly stands?: Readonly<Partial<Record<Craft, 1 | 2>>>;
  /** What is going up, and the turns until it stands. */ readonly work?: { readonly building: Craft; readonly level: 1 | 2; readonly turns: number };
  /** The size it is growing to, and the turns until then. */ readonly grows?: { readonly size: SettlementSize; readonly turns: number };
  /** It has just been sacked: these burn, or some of its houses when it is not known what did. */ readonly burnt?: readonly Craft[];
}
/** One place of the campaign that is not as its file has it, as the map is told of it. */
export interface City extends CityLife { /** `capital:<region>` or `town:<id>` */ readonly id: string; readonly size: SettlementSize; /** Which of its smiths work now: these glow and smoke (#359). */ readonly lit?: readonly ('foundry' | 'forge')[] }

/** The shapes of a building (crafts.ts), the first level's first. */
const PARTS: Readonly<Record<Craft, readonly CraftPart[]>> = { barracks: ['barracks', 'barracks2'], range: ['range'], stables: ['stables', 'stables2'], market: ['stalls', 'stalls2'], granary: ['granary', 'granary2'], shipyard: ['slip'], foundry: ['foundry', 'foundry2'], forge: ['forge', 'forge2'], wall: [] };
/** In the order in which they pick their ground. A shipyard stands at the harbor (harbor.ts). */
const ON_LAND: readonly Craft[] = ['forge', 'foundry', 'barracks', 'market', 'stables', 'granary', 'range'];
/** These need room or make smoke, so they would rather stand outside a wall. */
const OUTSIDE: ReadonlySet<Craft> = new Set(['stables', 'range', 'foundry', 'forge']);
/** That a city makes bronze and arms is to be seen from afar (#359): its smiths choose first, stand at one of its sides where nothing hides them, and are drawn this much larger, by the size of the place. */
const SMITHS: ReadonlySet<Craft> = new Set(['foundry', 'forge']), LARGE: Readonly<Record<SettlementSize, number>> = { 1: 1.05, 2: 1.15, 3: 1.35, 4: 1.5, 5: 1.55 };
/** East and west, a little to the front, in degrees. Rather east, so that it is the same side at every zoom and the wind takes the smoke off the city. */
const SIDES = [-8, -172] as const;
/** The people's wall, for one that is still going up. */
const WALL: Readonly<Record<FactionCode, Rgb>> = { valley: V.wall, southland: S.sand, cascadia: C.plank, basin: B.stone };
const ROOF: Readonly<Record<FactionCode, Rgb>> = { valley: rgb('#b04c32'), southland: rgb('#e3c078'), cascadia: rgb('#6b5236'), basin: rgb('#5b7f95') };
/** How large a building is drawn beside the houses, at each range of zoom. */
const SCALE = 0.94;

const HOMES: ReadonlySet<AnyPart> = new Set(['hut', 'house', 'house2']);
const GREAT: ReadonlySet<AnyPart> = new Set(['landmark', 'second', 'hall', 'market']);
const RING: ReadonlySet<AnyPart> = new Set(['wall', 'tower', 'gate', 'rampart', 'bastion', 'portal']);

/** Whether a place needs more than `layout` gives. */
export const altered = (p: Place): boolean => !!p.city || (p.born !== undefined && p.born < p.size);

/** The place at its size now, from the size it began with, one size after the other. */
function* town(p: Place, site: Site, view: View): Generator<void, Layout> {
  let l = layout({ ...p, size: p.born ?? p.size }, site, view);
  for (let s = (p.born ?? p.size) + 1; s <= p.size; s++) { yield; l = layout({ ...p, size: s as SettlementSize }, site, view, l.items); }
  return l;
}

/** The part that tells one item from another between two pictures of the same place. */
export const keyOf = (i: Item): string => `${i.part}|${i.x.toFixed(2)}|${i.z.toFixed(2)}|${i.to ? `${i.to[0].toFixed(2)}|${i.to[1].toFixed(2)}` : i.scale.toFixed(2)}`;

/** How far the wall is from the middle toward a point, or 0 without one. */
function wallAt(p: Place, l: Layout): (x: number, z: number) => number {
  if (!l.wall.length) return () => 0;
  const by = l.wall.map(([x, z]) => ({ a: Math.atan2(z - p.z, x - p.x), r: Math.hypot(x - p.x, z - p.z) })).sort((a, b) => a.a - b.a);
  return (x, z) => { const a = Math.atan2(z - p.z, x - p.x); let i = by.findIndex(b => b.a >= a); if (i < 0) i = 0; return (by[i]!.r + by[(i + by.length - 1) % by.length]!.r) / 2; };
}
const degrees = (p: Place, x: number, z: number): number => (Math.atan2(z - p.z, x - p.x) * 180) / Math.PI;
const off = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

interface Choice { s: number; spot: Spot; down: Item[] }
type Spot = Item & { /** Outside the wall, or beyond the houses. */ out: boolean };
/**
 * Where each building of a city stands, whether or not it is there yet, so that one that comes later moves none of the others.
 * It takes the ground of a few houses, or lies just outside, and never in front, where the name of the place is, nor where an army stands beside it.
 */
function quarters(p: Place, l: Layout, site: Site, view: View): Map<Craft, Spot> {
  const g = view.grow, R = RADIUS[p.size] * view.room, rnd = stream(`${p.id}:quarters`), wall = wallAt(p, l), found = new Map<Craft, Spot>(), homes = l.items.filter(i => HOMES.has(i.part)), firm = l.items.filter(i => GREAT.has(i.part) || RING.has(i.part));
  const lost = new Set<Item>(), spare = Math.floor(homes.length * 0.4), solid = firm.filter(i => !i.to);
  for (const c of ON_LAND) {
    const part = PARTS[c][0]!, smith = SMITHS.has(c), turn = (rnd() - 0.5) * 0.2, wants = OUTSIDE.has(c) || !l.wall.length, from = rnd() * 6.28;
    let best: Choice | undefined;
    for (const k of smith ? [1, 0.8, 0.62, 0.45] : [1, 0.8, 0.62]) {
      const scale = SCALE * g * k * (smith ? LARGE[p.size] : 1), deep = Math.max(...ROOM[part]) * scale;
      for (let r = R * 0.3; r <= R + deep * (OUTSIDE.has(c) ? 3.6 : 2.3); r += 0.42 * g) for (let q = 0, n = Math.max(8, Math.round((r * 5) / g)); q < n; q++) {
        const a = from + (2 * Math.PI * q) / n, x = p.x + r * Math.cos(a), z = p.z + r * Math.sin(a), deg = degrees(p, x, z), w = wall(x, z);
        const out = w ? r > w : r > R * 0.95;
        // Houses need no gate toward the camera hidden, so nothing stands before the front of a wall or on the name under the place.
        if (out && (off(deg, -90) < 38 || off(deg, -48) < 24)) continue;
        let s = 0.35 * Math.abs(r - (out ? (w || R * 0.8) + deep : (w || R) * 0.62)) / g + (out === wants ? 0 : smith ? 4 : 1.5) + (smith ? 0.035 * Math.max(0, Math.min(...SIDES.map(a => off(deg, a))) - 12) + (Math.abs(deg) > 90 ? 1.1 : 0) : out && w && off(deg, 90) < 40 ? 1.2 : 0) + (k < 1 ? 2.5 : 0);
        if (best && s >= best.s) continue;
        const it: Item = { part, x, z, turn, scale, tone: 0.5 }, f = [...floorOf(it), [x, z] as [number, number]];
        if (w && f.some(([u, v]) => (out ? Math.hypot(u - p.x, v - p.z) < wall(u, v) + 0.35 * g : Math.hypot(u - p.x, v - p.z) > wall(u, v) - 0.3 * g))) continue;
        const b = box(part, x, z, turn, scale, 0.05);
        if (solid.some(o => overlap(b, box(o.part, o.x, o.z, o.turn, o.scale))) || [...found.values()].some(o => overlap(b, box(o.part, o.x, o.z, o.turn, o.scale, 0.08 * g)))) continue;
        const down = homes.filter(h => !lost.has(h) && overlap(b, box(h.part, h.x, h.z, h.turn, h.scale)));
        s += 0.55 * down.length;
        if ((best && s >= best.s) || lost.size + down.length > spare) continue;
        if (site.road(x, z) < 0.55 + ROOM[part][1] * scale * 0.8 || f.some(([u, v]) => !site.dry(u, v) || site.taken?.(u, v) || site.outside?.(u, v) || site.road(u, v) < 0.5)) continue;
        const y = f.map(([u, v]) => site.groundY(u, v)), drop = Math.max(...y) - Math.min(...y);
        if (drop > FOOT_KM * scale * 0.9) continue;
        if (smith) for (const o of found.values()) if (Math.abs(x - o.x) < 2.1 * scale) s += 2.2; // not one behind the other
        s += drop / g + (smith ? 5 * veiled(site, x, z, deep) : 0);
        if (!best || s < best.s) best = { s, spot: { ...it, out }, down };
      }
      if (best && (!smith || (best as Choice).spot.out)) break; // rather a smaller one outside than a large one between the houses
    }
    const got = best as Choice | undefined;
    if (got) { found.set(c, got.spot); for (const h of got.down) lost.add(h); }
  }
  return found;
}

/** Works on the ground of the size that is coming, by the turns that are left: plots, frames, half-built houses and walls. */
function growing(p: Place, now: Layout, next: Layout, turns: number, site: Site, view: View): Item[] {
  const g = view.grow, have = new Set(now.items.map(keyOf)), stage = 4 - Math.max(1, Math.min(4, turns)), rnd = stream(`${p.id}:grows`), items: Item[] = [];
  const free = (i: Item): boolean => !now.items.some(o => !o.to && o.part !== 'plant' && clash(o, i));
  const mid = (i: Item): number => Math.hypot(i.x - p.x, i.z - p.z), fresh = next.items.filter(i => !have.has(keyOf(i)));
  const homes = fresh.filter(i => HOMES.has(i.part) && free(i)).sort((a, b) => mid(a) - mid(b));
  // The nearest are the farthest along. In its last turn half of them have their roofs.
  homes.forEach((h, k) => {
    const f = homes.length > 1 ? k / (homes.length - 1) : 0, done = stage * 0.3 + 0.28 - f * 0.85, part: AnyPart = done > 0.52 ? h.part : done > 0.18 ? 'shell' : done > -0.18 ? 'bones' : 'plot';
    const i = { ...h, part };
    items.push(i);
    if (part === 'shell') items.push({ ...i, part: 'cover', tint: ROOF[p.style] });
  });
  // A new wall is laid from its gates on, and its towers come last.
  for (const w of fresh) if (RING.has(w.part)) {
    const u = w.to ? (w.x + w.to[0]) / 2 : w.x, v = w.to ? (w.z + w.to[1]) / 2 : w.z, south = off(degrees(p, u, v), -90) / 180;
    if (w.to ? south > stage * 0.36 + 0.12 : stage < 3 && !(w.part === 'gate' && stage > 0)) continue;
    if (w.to ? now.items.some(o => !o.to && GREAT.has(o.part) && Math.hypot(o.x - u, o.z - v) < 1.2 * g) : false) continue;
    items.push(w.to ? { ...w, part: 'course', scale: w.scale * (0.8 + 0.25 * stage), tint: WALL[p.style] } : { ...w, part: 'scaffold', turn: 0, scale: w.scale * (w.part === 'gate' ? 0.72 : 0.42) });
  }
  for (const b of fresh) if (GREAT.has(b.part)) { const i: Item = { ...b, part: 'scaffold', scale: b.scale * Math.min(1.25, ROOM[b.part][0] / ROOM.scaffold[0]) }; if (free(i)) items.push(i); }
  return [...items, ...camp(p, [...now.items, ...items], now, site, view, rnd, g < 2 ? ['limekiln', 'lumber', 'hoist', 'lumber', 'limekiln'] : ['limekiln', 'lumber', 'hoist'])];
}

/** What stands round a building site: kilns for the lime, timber, a hoist. In the free ground nearest to the edge of the houses. */
function camp(p: Place, there: readonly Item[], l: Layout, site: Site, view: View, rnd: () => number, parts: readonly WorkPart[], near?: { readonly x: number; readonly z: number; readonly r: number }): Item[] {
  const g = view.grow, out: Item[] = [], c = near ?? { x: p.x, z: p.z, r: l.wall.length ? Math.max(...l.wall.map(([x, z]) => Math.hypot(x - p.x, z - p.z))) : RADIUS[p.size] * view.room * 0.8 }, wall = wallAt(p, l);
  for (const part of parts) {
    const from = rnd() * 6.28, turn = part === 'limekiln' ? 0 : (rnd() - 0.5) * 0.6, tone = rnd();
    search: for (let r = c.r + 0.35 * g; r < c.r + 2.6 * g; r += 0.24 * g) for (let q = 0, n = Math.max(6, Math.round((r * 7) / g)); q < n; q++) {
      const a = from + (2 * Math.PI * q) / n, i: Item = { part, x: c.x + r * Math.cos(a), z: c.z + r * Math.sin(a), turn, scale: 1.05 * g, tone }, f = [...floorOf(i), [i.x, i.z] as [number, number]];
      if (!near && (off(degrees(p, i.x, i.z), -90) < 26 || off(degrees(p, i.x, i.z), -48) < 20)) continue;
      if (f.some(([x, z]) => !site.dry(x, z) || site.taken?.(x, z) || Math.abs(Math.hypot(x - p.x, z - p.z) - (wall(x, z) || -9)) < 0.3 * g) || site.road(i.x, i.z) < 0.6 || there.some(o => !o.to && clash(o, i)) || out.some(o => clash(o, i))) continue;
      const y = f.map(([x, z]) => site.groundY(x, z));
      if (Math.max(...y) - Math.min(...y) > FOOT_KM * i.scale * 0.9) continue;
      out.push(i); break search;
    }
  }
  return out;
}

/** A place with all that has happened to it. */
export function cityLayout(p: Place, site: Site, view: View = VIEWS[0]!): Layout { const w = citySteps(p, site, view); for (;;) { const s = w.next(); if (s.done) return s.value; } }
/** The same in small steps, so that the map can spread them over frames. */
export function* citySteps(p: Place, site: Site, view: View): Generator<void, Layout> {
  let base = yield* town(p, site, view);
  const life = p.city;
  if (!life) return base;
  const { stands = {}, work, grows, burnt } = life, rnd = stream(`${p.id}:works`), g = view.grow, yards: [number, number, number][] = [];
  const shown = ON_LAND.filter(c => stands[c] || work?.building === c || burnt?.includes(c));
  if (shown.length) yield;
  const raising = work?.building === 'wall', stone = life.walled || raising, open = !base.wall.length;
  // Where a wall is new round the whole city, it takes in the ground of everything that may be built there one day.
  const at = shown.length || (stone && open) ? quarters(p, base, site, view) : new Map<Craft, Spot>();
  const extra: Item[] = [];
  if (stone) {
    yield;
    const ring = stoneRing(p, base, [...base.items, ...at.values()], site, view), pieces = raising && !life.walled ? ringRising(p, ring.items, base.items.filter(i => RING.has(i.part)), work.turns) : ring.items;
    base = { ...base, items: [...within(base.items, ring.items), ...pieces], wall: ring.line, radius: Math.max(base.radius, ...ring.items.map(i => Math.hypot(i.x - p.x, i.z - p.z) + 0.5 * g)), fields: open ? base.fields.filter(f => !onLine(ring.line, f.x, f.z, Math.hypot(f.w, f.d) + 0.4 * g)) : base.fields };
    if (raising) extra.push(...camp(p, base.items, base, site, view, rnd, ['limekiln', 'lumber', 'hoist', 'lumber']));
  }
  let items = base.items, fields = base.fields;
  for (const c of shown) {
    const spot = at.get(c);
    if (!spot) continue; // no room for it anywhere
    const { out, ...it } = spot, floor = box(it.part, it.x, it.z, it.turn, it.scale, 0.02), level = stands[c] ?? 0;
    items = items.filter(i => i.to || RING.has(i.part) || GREAT.has(i.part) || !overlap(floor, box(i.part, i.x, i.z, i.turn, i.scale)));
    fields = fields.filter(f => Math.hypot(f.x - it.x, f.z - it.z) > Math.hypot(f.w, f.d) + Math.max(...ROOM[it.part]) * it.scale * 0.85);
    if (out) yards.push([it.x, it.z, Math.max(...ROOM[it.part]) * it.scale * 1.02]);
    if (burnt?.includes(c) && !level) { for (const k of [-1, 1]) extra.push({ ...it, part: 'char', x: it.x + k * 0.55 * it.scale, turn: it.turn + 0.2 * k }); extra.push({ ...it, part: 'smoke', turn: 0, scale: it.scale * 1.15 }); continue; }
    PARTS[c].slice(0, level).forEach(part => extra.push({ ...it, part }));
    if (work?.building === c) {
      // The first level goes up where it will stand. For the second they set up beside what is there.
      if (!level) extra.push({ ...it, part: work.turns > 2 ? 'plot' : 'scaffold', scale: it.scale * (work.turns > 2 ? 1.75 : 1) });
      extra.push(...camp(p, [...items, ...extra], base, site, view, rnd, level ? ['lumber', 'hoist', 'lumber'] : ['lumber', 'hoist'], { x: it.x, z: it.z, r: Math.min(...ROOM[it.part]) * it.scale + 0.15 * g }));
    }
  }
  if (burnt && !burnt.length) {
    // Some of its houses burn, and not those side by side.
    const homes = items.filter(i => HOMES.has(i.part)), n = Math.min(3, Math.max(1, Math.round(homes.length / 6))), hit = new Set(Array.from({ length: n }, (_, k) => homes[Math.floor(((k + 0.3 + 0.4 * rnd()) * homes.length) / n)]!));
    items = items.map(i => (hit.has(i) ? { ...i, part: 'char' as const } : i));
    [...hit].forEach((i, k) => extra.push({ ...i, part: 'smoke', turn: 0, scale: i.scale * (1.2 - 0.2 * k) }));
  }
  let all = [...items, ...extra];
  if (grows) {
    yield;
    const next = layout({ ...p, size: grows.size }, site, view, base.items), now: Layout = { ...base, items: all };
    yield;
    all = [...all, ...growing(p, now, next, grows.turns, site, view)];
  }
  return { ...base, items: all, fields, ...(yards.length && { yards }) };
}

/** Ground that has to be cleared of trees for a place as it is now, beyond what its file asks for: x, z, radius, km. */
export function clearing(p: Place, l: Layout): [number, number, number][] {
  const out: [number, number, number][] = (l.yards ?? []).map(([x, z, r]) => [x, z, r + 0.5]);
  if ((p.born ?? p.size) < p.size || p.city?.grows) { const r = Math.max(RADIUS[p.size], p.city?.grows ? RADIUS[p.city.grows.size] : 0) + 0.9; out.push([p.x, p.z, r], [p.x, p.z - r, 0.7 * r]); } // and in front, so that none hides it
  return out;
}

